import { Prisma, PrismaClient } from "@prisma/client";
import { Queue, Worker, type Job } from "bullmq";
import Redis from "ioredis";
import "dotenv/config";

const cloud = process.env.ROUTESPHERE_CLOUD === "1";
if (cloud) {
  if (!process.env.DATABASE_URL?.startsWith("postgresql://") || !process.env.REDIS_URL?.startsWith("rediss://")) throw new Error("Cloud worker requires managed PostgreSQL and TLS Redis/Valkey URLs");
}
const connection = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null });
const prisma = new PrismaClient();
const queue = new Queue("routesphere-events", { connection });
type Payload = { assignmentId?: string; eventId?: string; notificationId?: string };

async function detectDelayed() {
  const overdue = await prisma.shipment.findMany({ where: { status: "IN_TRANSIT", dueAt: { lt: new Date() } }, select: { id: true, customerId: true, reference: true, dueAt: true } });
  for (const s of overdue) {
    try {
      const n = await prisma.$transaction(async tx => {
        const changed = await tx.shipment.updateMany({ where: { id: s.id, status: "IN_TRANSIT" }, data: { status: "DELAYED" } });
        if (!changed.count) return null;
        await tx.statusTransition.create({ data: { shipmentId: s.id, fromStatus: "IN_TRANSIT", toStatus: "DELAYED", actorId: "system:delay-monitor", idempotencyKey: `delayed:${s.id}:${s.dueAt?.toISOString()}` } });
        const customer = await tx.user.findUniqueOrThrow({ where: { id: s.customerId }, select: { email: true } });
        return tx.notification.upsert({ where: { idempotencyKey: `delay-notice:${s.id}:${s.dueAt?.toISOString()}` }, update: {}, create: { shipmentId: s.id, recipient: customer.email, template: "shipment.delayed", payload: { reference: s.reference }, idempotencyKey: `delay-notice:${s.id}:${s.dueAt?.toISOString()}` } });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      if (n) await queue.add("notification.send", { notificationId: n.id }, { jobId: `notification-${n.id}-${Date.now()}`, attempts: 5, backoff: { type: "exponential", delay: 1000 } });
    } catch (error) { console.error(JSON.stringify({ level: "error", event: "delay.scan_failed", shipmentId: s.id, message: error instanceof Error ? error.message : "unknown" })); }
  }
  return overdue.length;
}

async function recoverNotifications() {
  const rows = await prisma.notification.findMany({ where: { status: "PENDING", createdAt: { lt: new Date(Date.now() - 30_000) } }, select: { id: true }, take: 100 });
  for (const n of rows) await queue.add("notification.send", { notificationId: n.id }, { jobId: `notification-recovery-${n.id}-${Math.floor(Date.now() / 30_000)}`, attempts: 5, backoff: { type: "exponential", delay: 1000 } });
  return rows.length;
}

async function processJob(job: Job<Payload>) {
  if (job.name === "shipment.delay-scan") return { delayedDetected: await detectDelayed() };
  if (job.name === "notification.recover") return { recovered: await recoverNotifications() };
  if (job.name === "notification.send") {
    const id = job.data.notificationId;
    if (!id) throw new Error("notificationId is required");
    const notification = await prisma.notification.findUnique({ where: { id } });
    if (!notification || notification.status === "SENT") return { skipped: true };
    const failFirst = Number(process.env.MOCK_NOTIFICATION_FAIL_FIRST_N ?? "0");
    const alwaysFail = process.env.MOCK_NOTIFICATION_FAIL === "true";
    if (alwaysFail || job.attemptsMade < failFirst) {
      await prisma.notification.update({ where: { id }, data: { attempts: { increment: 1 }, lastError: "simulated provider outage" } });
      throw new Error("simulated notification provider outage");
    }
    await prisma.notification.update({ where: { id }, data: { status: "SENT", attempts: { increment: 1 }, lastError: null, sentAt: new Date() } });
    console.log(JSON.stringify({ level: "info", event: "notification.simulated_sent", notificationId: id, recipient: notification.recipient, template: notification.template }));
    return { sent: true, id };
  }
  if (job.name === "shipment.assigned") {
    if (!job.data.assignmentId) throw new Error("assignmentId is required");
    console.log(JSON.stringify({ level: "info", event: "assignment.acknowledged", assignmentId: job.data.assignmentId, jobId: job.id }));
    return { acknowledged: true };
  }
  if (job.name === "tracking.received") {
    if (!job.data.eventId) throw new Error("eventId is required");
    console.log(JSON.stringify({ level: "info", event: "tracking.queued", eventId: job.data.eventId, jobId: job.id }));
    return { acknowledged: true };
  }
  throw new Error(`Unsupported job type: ${job.name}`);
}

const worker = new Worker<Payload>("routesphere-events", processJob, {
  connection, concurrency: 4,
  ...(cloud ? { removeOnComplete: { age: 86400, count: 2000 }, removeOnFail: { age: 604800, count: 1000 } } : {}),
});
worker.on("completed", job => console.log(JSON.stringify({ level: "info", event: "job.completed", jobId: job.id, name: job.name })));
worker.on("failed", async (job, error) => {
  console.error(JSON.stringify({ level: "error", event: "job.failed", jobId: job?.id, name: job?.name, attempts: job?.attemptsMade, message: error.message }));
  if (job?.name === "notification.send" && job.data.notificationId && job.attemptsMade >= Number(job.opts.attempts ?? 1)) {
    await prisma.notification.updateMany({ where: { id: job.data.notificationId, status: "PENDING" }, data: { status: "FAILED", lastError: error.message } });
  }
});
worker.on("error", error => console.error(JSON.stringify({ level: "error", event: "worker.error", message: error.message })));

async function startSchedulers() {
  await queue.add("shipment.delay-scan", {}, { repeat: { every: 60_000 }, jobId: "shipment-delay-scan" });
  await queue.add("notification.recover", {}, { repeat: { every: 30_000 }, jobId: "notification-recovery" });
  await recoverNotifications();
  await detectDelayed();
}
void startSchedulers().catch(error => { console.error(JSON.stringify({ level: "error", event: "worker.start_failed", message: error instanceof Error ? error.message : "unknown" })); process.exitCode = 1; });
let closing = false;
async function shutdown(signal: string) { if (closing) return; closing = true; console.log(JSON.stringify({ level: "info", event: "worker.shutdown", signal })); await worker.close(); await queue.close(); await connection.quit(); await prisma.$disconnect(); }
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));
