import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const api = process.env.ROUTESPHERE_API_URL ?? "http://127.0.0.1:4010";
const password = "RouteSphere-Demo-Only-2026!";
const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
const evidence = [];
const docker = (...args) => execFileSync("docker", ["compose", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const request = async (path, token, method = "GET", body) => {
  const response = await fetch(`${api}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, data: response.status === 204 ? null : await response.json() };
};
const login = async (email, secret = password) => {
  const result = await request("/api/v1/auth/login", null, "POST", { email, password: secret });
  if (result.status !== 200) throw new Error(`Login failed for synthetic role ${email}: ${result.status}`);
  return result.data;
};
const record = (name, result) => {
  evidence.push(`### ${name}\n\n\`\`\`json\n${JSON.stringify(result, null, 2)}\n\`\`\``);
  console.log(`${name}: ${JSON.stringify(result)}`);
};
const assignedShipment = async (dispatcher, fleet, customerId, label) => {
  const suffix = `${stamp}-${label}`;
  const driverEmail = `incident-${suffix}@routesphere.test`;
  const driverPassword = `RouteSphere-Incident-${suffix}!`;
  const driver = await request("/api/v1/drivers", fleet.accessToken, "POST", { email: driverEmail, password: driverPassword });
  const vehicle = await request("/api/v1/vehicles", fleet.accessToken, "POST", { registration: `INC-${label}-${stamp}`.slice(0, 24), capacityKg: 500 });
  if (driver.status !== 201 || vehicle.status !== 201) throw new Error(`Synthetic driver/vehicle creation failed: ${driver.status}/${vehicle.status}`);
  const shipment = await request("/api/v1/shipments", dispatcher.accessToken, "POST", { reference: `INC-${label}-${stamp}`, customerId, weightKg: 10, stops: [{ latitude: 12.9716, longitude: 77.5946 }] });
  if (shipment.status !== 201) throw new Error(`Synthetic shipment creation failed: ${shipment.status}`);
  const assignment = await request(`/api/v1/shipments/${shipment.data.data.id}/assign`, dispatcher.accessToken, "POST", { driverId: driver.data.data.id, vehicleId: vehicle.data.data.id, idempotencyKey: `incident-assignment-${suffix}` });
  if (assignment.status !== 201) throw new Error(`Synthetic assignment failed: ${assignment.status}`);
  return { shipmentId: shipment.data.data.id, vehicleId: vehicle.data.data.id, driver: await login(driverEmail, driverPassword), label };
};
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let temporaryWorker = false;

try {
  const [dispatcher, fleet, customer] = await Promise.all([login("dispatcher@routesphere.test"), login("fleet@routesphere.test"), login("customer@routesphere.test")]);
  const gps = await assignedShipment(dispatcher, fleet, customer.user.id, "GPS");
  const now = Date.now();
  const gpsPayload = { deviceId: `incident-device-${stamp}`, eventId: `incident-current-${stamp}`, shipmentId: gps.shipmentId, latitude: 12.9718, longitude: 77.5948, occurredAt: new Date(now).toISOString() };
  const wrong = await request("/api/v1/tracking/events", gps.driver.accessToken, "POST", { ...gpsPayload, eventId: `incident-invalid-${stamp}`, latitude: 91 });
  if (wrong.status !== 400) throw new Error(`Incorrect GPS was not rejected: ${wrong.status}`);
  record("Incorrect GPS rejection (expected 400)", { status: wrong.status, error: wrong.data?.error });
  const current = await request("/api/v1/tracking/events", gps.driver.accessToken, "POST", gpsPayload);
  const late = await request("/api/v1/tracking/events", gps.driver.accessToken, "POST", { ...gpsPayload, eventId: `incident-late-${stamp}`, latitude: 10, occurredAt: new Date(now - 60_000).toISOString() });
  if (current.status !== 201 || current.data?.data?.projected !== true || late.status !== 201 || late.data?.data?.projected !== false) throw new Error("Delayed GPS did not preserve monotonic projection");
  record("Delayed/out-of-order GPS (accepted to history, excluded from projection)", { current: { status: current.status, projected: current.data?.data?.projected }, delayed: { status: late.status, projected: late.data?.data?.projected, duplicate: late.data?.data?.duplicate }, shipmentId: gps.shipmentId });

  const routeCase = await assignedShipment(dispatcher, fleet, customer.user.id, "ROUTE");
  let routeResult;
  try {
    docker("stop", "routes");
    routeResult = await request("/api/v1/routes/optimize", dispatcher.accessToken, "POST", { shipmentId: routeCase.shipmentId, vehicleId: routeCase.vehicleId, originLat: 12.97, originLon: 77.59 });
  } finally {
    docker("start", "routes");
  }
  if (routeResult.status !== 503) throw new Error(`Route outage was not returned as 503: ${routeResult.status}`);
  let routeReady = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    try { routeReady = (await fetch("http://127.0.0.1:8011/health/ready")).ok; } catch {}
    if (routeReady) break;
    await pause(500);
  }
  if (!routeReady) throw new Error("Route service did not recover after restart");
  record("Route service outage and recovery", { outageStatus: routeResult.status, outageCode: routeResult.data?.error?.code, recoveredReady: routeReady });

  docker("stop", "worker");
  let backlog;
  try {
    const backlogCase = await assignedShipment(dispatcher, fleet, customer.user.id, "QUEUE");
    const queued = await request("/api/v1/shipments", dispatcher.accessToken);
    const queueLength = Number(docker("exec", "-T", "redis", "redis-cli", "LLEN", "bull:routesphere-events:wait"));
    backlog = { workerStopped: true, assignmentExists: queued.status === 200 && queued.data.data.some(x => x.id === backlogCase.shipmentId), waitingJobs: queueLength, shipmentId: backlogCase.shipmentId };
    if (!backlog.assignmentExists || queueLength < 1) throw new Error(`Queue backlog not observed: ${JSON.stringify(backlog)}`);
  } finally {
    docker("start", "worker");
  }
  await pause(2500);
  record("Worker pause / queue backlog / recovery", { ...backlog, workerRestarted: true, workerRunning: docker("ps", "--status", "running", "--services").split(/\r?\n/).includes("worker") });

  docker("stop", "worker");
  try {
    docker("run", "-d", "--no-deps", "--name", "routesphere-incident-worker", "--env", "MOCK_NOTIFICATION_FAIL_FIRST_N=3", "worker");
    temporaryWorker = true;
    const outageCase = await assignedShipment(dispatcher, fleet, customer.user.id, "NOTICE");
    let notification;
    for (let attempt = 0; attempt < 30; attempt++) {
      const rows = await request("/api/v1/notifications", dispatcher.accessToken);
      notification = rows.data?.data?.find(x => x.shipmentId === outageCase.shipmentId);
      if (notification?.status === "SENT" || notification?.status === "FAILED") break;
      await pause(1000);
    }
    const failedAttempts = Math.max(0, (notification?.attempts ?? 0) - 1);
    if (notification?.status !== "SENT" || failedAttempts < 3) throw new Error(`Notification retry recovery not proven: ${JSON.stringify({ status: notification?.status, attempts: notification?.attempts, failedAttempts })}`);
    record("Notification provider outage with retry recovery", { configuredFailures: 3, persistedFailedAttemptsBeforeSuccess: failedAttempts, finalStatus: notification.status, totalAttempts: notification.attempts, recovered: true, shipmentId: outageCase.shipmentId });
  } finally {
    if (temporaryWorker) {
      try { docker("stop", "routesphere-incident-worker"); } catch {}
      try { execFileSync("docker", ["rm", "-f", "routesphere-incident-worker"], { stdio: "ignore" }); } catch {}
      temporaryWorker = false;
    }
    docker("start", "worker");
  }
} catch (error) {
  evidence.push(`### Drill error\n\n\`${error instanceof Error ? error.message : String(error)}\``);
  throw error;
} finally {
  try { docker("start", "routes"); } catch {}
  try { docker("start", "worker"); } catch {}
  const output = `# RouteSphere controlled incident simulations\n\nRun at ${new Date().toISOString()} against the local synthetic-data stack. This report contains statuses only; no access tokens or user secrets are recorded.\n\n${evidence.join("\n\n") || "No drills completed."}\n`;
  mkdirSync("docs/evidence", { recursive: true });
  writeFileSync(`docs/evidence/incident-simulations-${stamp}.md`, output, "utf8");
}
