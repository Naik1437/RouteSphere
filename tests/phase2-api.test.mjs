import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

const base = process.env.ROUTESPHERE_API_URL ?? "http://127.0.0.1:4010";
const password = process.env.ROUTESPHERE_TEST_PASSWORD ?? "RouteSphere-Demo-Only-2026!";
const emails = { dispatcher: "dispatcher@routesphere.test", driver: "driver@routesphere.test", warehouse: "warehouse@routesphere.test", customer: "customer@routesphere.test", customer2: "customer2@routesphere.test", fleet: "fleet@routesphere.test" };
async function request(path, token, method = "GET", body) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = response.status === 204 ? null : await response.json();
  return { status: response.status, data };
}
async function login(email, secret = password) {
  const result = await request("/api/v1/auth/login", null, "POST", { email, password: secret });
  assert.equal(result.status, 200, `login failed for seeded role ${email}`);
  return result.data;
}

test("seeded role logins and customer shipment isolation", async () => {
  const users = {};
  for (const [role, email] of Object.entries(emails)) users[role] = await login(email);
  assert.deepEqual(new Set(Object.values(users).map(x => x.user.role)), new Set(["DISPATCHER", "DRIVER", "WAREHOUSE_OPERATOR", "CUSTOMER", "FLEET_ADMIN"]));
  const dispatcherShipments = await request("/api/v1/shipments", users.dispatcher.accessToken);
  assert.equal(dispatcherShipments.status, 200);
  const customerShipments = await request("/api/v1/shipments", users.customer2.accessToken);
  assert.equal(customerShipments.status, 200);
  assert.ok(customerShipments.data.data.every(s => s.customerId === users.customer2.user.id));
  assert.equal((await request("/api/v1/shipments", users.customer.accessToken, "POST", {})).status, 403);
  const warehouses = await request("/api/v1/warehouses", users.warehouse.accessToken);
  assert.equal(warehouses.status, 200); assert.ok(warehouses.data.data.length);
  const wh = warehouses.data.data[0]; const suffix = Date.now();
  const created = await request("/api/v1/shipments", users.dispatcher.accessToken, "POST", { reference: `WH-${suffix}`, customerId: users.customer.user.id, warehouseId: wh.id, weightKg: 5, stops: [{ latitude: 12.97, longitude: 77.59 }] });
  assert.equal(created.status, 201);
  const visible = await request("/api/v1/shipments", users.warehouse.accessToken);
  assert.ok(visible.data.data.some(s => s.id === created.data.data.id));
  const warehouseEvent = (action, key) => request("/api/v1/warehouse/events", users.warehouse.accessToken, "POST", { shipmentId: created.data.data.id, warehouseId: wh.id, action, idempotencyKey: `${key}-${suffix}` });
  assert.equal((await warehouseEvent("RECEIVED", "received")).status, 201);
  assert.equal((await warehouseEvent("RELEASED", "out-of-order")).status, 409);
  assert.equal((await warehouseEvent("PICKED", "picked")).status, 201);
  assert.equal((await warehouseEvent("PACKED", "packed")).status, 201);
  assert.equal((await warehouseEvent("RELEASED", "released")).status, 201);
  const released = await request(`/api/v1/shipments/${created.data.data.id}`, users.dispatcher.accessToken);
  assert.equal(released.data.data.status, "READY", "warehouse release must make the shipment dispatchable");
  const flowSuffix = Date.now();
  const driver = await request("/api/v1/drivers", users.fleet.accessToken, "POST", { email: `warehouse-flow-${flowSuffix}@routesphere.test`, password: "RouteSphere-Warehouse-Flow-2026!" });
  const vehicle = await request("/api/v1/vehicles", users.fleet.accessToken, "POST", { registration: `WHF-${flowSuffix}`, capacityKg: 100 });
  assert.equal(driver.status, 201); assert.equal(vehicle.status, 201);
  const assigned = await request(`/api/v1/shipments/${created.data.data.id}/assign`, users.dispatcher.accessToken, "POST", { driverId: driver.data.data.id, vehicleId: vehicle.data.data.id, idempotencyKey: `warehouse-flow-${flowSuffix}` });
  assert.equal(assigned.status, 201, "released shipment should be assignable");
  const driverSession = await login(driver.data.data.email, "RouteSphere-Warehouse-Flow-2026!");
  const transit = await request(`/api/v1/shipments/${created.data.data.id}/status`, driverSession.accessToken, "POST", { status: "IN_TRANSIT", idempotencyKey: `warehouse-transit-${flowSuffix}` });
  assert.equal(transit.status, 200);
  if (process.env.ROUTESPHERE_CLOUD_ACCEPTANCE === "1") {
    const route = await request("/api/v1/routes/optimize", users.dispatcher.accessToken, "POST", { shipmentId: created.data.data.id, vehicleId: vehicle.data.data.id, originLat: 12.9716, originLon: 77.5946 });
    assert.equal(route.status, 200, "hosted route optimizer");
    assert.ok(Number.isFinite(route.data.data.route.distance_km));
    const gps = await request("/api/v1/tracking/events", driverSession.accessToken, "POST", { deviceId: `cloud-${suffix}`, eventId: `cloud-gps-${suffix}`, shipmentId: created.data.data.id, latitude: 12.9716, longitude: 77.5946, occurredAt: new Date().toISOString() });
    assert.equal(gps.status, 201, "hosted GPS update");
    const eta = await request(`/api/v1/shipments/${created.data.data.id}/eta`, users.customer.accessToken);
    assert.equal(eta.status, 200, "hosted tracking ETA");
    assert.ok(Number.isFinite(eta.data.data.estimated_minutes));
  }
  const proof = await request(`/api/v1/shipments/${created.data.data.id}/proof`, driverSession.accessToken, "POST", { contentType: "application/pdf", fileName: "synthetic-pod.pdf", dataBase64: Buffer.from("synthetic POD for integration test").toString("base64") });
  assert.equal(proof.status, 201);
  const delivered = await request(`/api/v1/shipments/${created.data.data.id}/status`, driverSession.accessToken, "POST", { status: "DELIVERED", idempotencyKey: `warehouse-delivered-${flowSuffix}` });
  assert.equal(delivered.status, 200);
  assert.equal((await request(`/api/v1/shipments/${created.data.data.id}`, users.dispatcher.accessToken)).data.data.status, "DELIVERED");
  const shipmentId = created.data.data.id;
  assert.equal((await request(`/api/v1/shipments/${shipmentId}`, users.customer.accessToken)).data.data.status, "DELIVERED");
  assert.equal((await request(`/api/v1/shipments/${shipmentId}`, users.customer2.accessToken)).status, 404);
  if (process.env.ROUTESPHERE_CLOUD_ACCEPTANCE === "1") {
    const deadline = Date.now() + 90_000;
    let notification;
    do {
      const list = await request("/api/v1/notifications", users.dispatcher.accessToken);
      assert.equal(list.status, 200);
      notification = list.data.data.find(n => n.shipmentId === shipmentId && n.template === "shipment.delivered");
      if (notification?.status === "SENT") break;
      await new Promise(resolve => setTimeout(resolve, 2500));
    } while (Date.now() < deadline);
    assert.equal(notification?.status, "SENT", "Hosted worker must process the fresh delivery notification");
    assert.ok(notification.sentAt, "Hosted worker must persist the send timestamp");
    console.log(`Cloud lifecycle verified: WH-${suffix}; DELIVERED; route/GPS/ETA; customer isolation; delivery notification SENT at ${notification.sentAt}`);
  }
});

test("atomic assignment allows at most one concurrent use of driver and vehicle", async () => {
  const [dispatcher, customer, fleet] = await Promise.all([login(emails.dispatcher), login(emails.customer), login(emails.fleet)]);
  const suffix = Date.now();
  const driver = await request("/api/v1/drivers", fleet.accessToken, "POST", { email: `race-${suffix}@routesphere.test`, password: "RouteSphere-Race-Driver-2026!" });
  const vehicle = await request("/api/v1/vehicles", fleet.accessToken, "POST", { registration: `TEST-${suffix}`, capacityKg: 200 });
  assert.equal(driver.status, 201);
  assert.equal(vehicle.status, 201);
  const makeShipment = async suffix => request("/api/v1/shipments", dispatcher.accessToken, "POST", { reference: `TEST-${Date.now()}-${suffix}`, customerId: customer.user.id, weightKg: 20, stops: [{ latitude: 12.97, longitude: 77.59 }] });
  const [a, b] = await Promise.all([makeShipment("a"), makeShipment("b")]);
  assert.equal(a.status, 201); assert.equal(b.status, 201);
  const assign = (s, suffix) => request(`/api/v1/shipments/${s.data.data.id}/assign`, dispatcher.accessToken, "POST", { driverId: driver.data.data.id, vehicleId: vehicle.data.data.id, idempotencyKey: `test-${Date.now()}-${suffix}` });
  const results = await Promise.all([assign(a, "a"), assign(b, "b")]);
  assert.equal(results.filter(r => r.status === 201).length, 1, JSON.stringify(results));
  assert.equal(results.filter(r => r.status === 409).length, 1, JSON.stringify(results));
  const notifications = await request("/api/v1/notifications", dispatcher.accessToken);
  assert.equal(notifications.status, 200);
  const created = notifications.data.data.find(n => n.shipmentId === (results[0].status === 201 ? a.data.data.id : b.data.data.id));
  assert.ok(created);
  assert.equal((await request(`/api/v1/notifications/${created.id}/retry`, dispatcher.accessToken, "POST", {})).status, 202);
  let delivery;
  for (let attempt = 0; attempt < 20; attempt++) {
    delivery = (await request("/api/v1/notifications", dispatcher.accessToken)).data.data.find(n => n.id === created.id);
    if (delivery?.status === "SENT") break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.equal(delivery?.status, "SENT");
});

test("GPS rejects bad coordinates, handles duplicate and late events, and protects history", async () => {
  const [dispatcher, customer, fleet] = await Promise.all([login(emails.dispatcher), login(emails.customer), login(emails.fleet)]);
  const suffix = Date.now();
  const driver = await request("/api/v1/drivers", fleet.accessToken, "POST", { email: `gps-${suffix}@routesphere.test`, password: "RouteSphere-Test-Driver-2026!" });
  const vehicle = await request("/api/v1/vehicles", fleet.accessToken, "POST", { registration: `GPS-${suffix}`, capacityKg: 100 });
  const shipment = await request("/api/v1/shipments", dispatcher.accessToken, "POST", { reference: `GPS-${suffix}`, customerId: customer.user.id, weightKg: 10, stops: [{ latitude: 12.97, longitude: 77.59 }] });
  assert.equal(driver.status, 201); assert.equal(vehicle.status, 201); assert.equal(shipment.status, 201);
  const assignment = await request(`/api/v1/shipments/${shipment.data.data.id}/assign`, dispatcher.accessToken, "POST", { driverId: driver.data.data.id, vehicleId: vehicle.data.data.id, idempotencyKey: `gps-assignment-${suffix}` });
  assert.equal(assignment.status, 201);
  const driverToken = (await login(driver.data.data.email, "RouteSphere-Test-Driver-2026!")).accessToken;
  const bad = await request("/api/v1/tracking/events", driverToken, "POST", { deviceId: "test-device", eventId: "bad", shipmentId: shipment.data.data.id, latitude: 91, longitude: 0, occurredAt: new Date().toISOString() });
  assert.equal(bad.status, 400);
  const t = Date.now();
  const payload = { deviceId: `test-device-${t}`, eventId: `evt-${t}`, shipmentId: shipment.data.data.id, latitude: 12.971, longitude: 77.594, occurredAt: new Date(t).toISOString() };
  const first = await request("/api/v1/tracking/events", driverToken, "POST", payload);
  const duplicate = await request("/api/v1/tracking/events", driverToken, "POST", payload);
  assert.equal(first.status, 201); assert.equal(duplicate.status, 200); assert.equal(duplicate.data.data.duplicate, true);
  const late = await request("/api/v1/tracking/events", driverToken, "POST", { ...payload, eventId: `${payload.eventId}-late`, latitude: 10, occurredAt: new Date(t - 60_000).toISOString() });
  assert.equal(late.status, 201); assert.equal(late.data.data.projected, false);
  assert.equal((await request(`/api/v1/shipments/${shipment.data.data.id}/location/history`, customer.accessToken)).status, 403);
  const latest = await request(`/api/v1/shipments/${shipment.data.data.id}/location`, customer.accessToken);
  assert.equal(latest.status, 200); assert.equal(latest.data.data.latitude, payload.latitude);
  assert.equal((await request(`/api/v1/shipments/${shipment.data.data.id}/eta`, customer.accessToken)).status, 200);
  assert.equal((await request(`/api/v1/shipments/${shipment.data.data.id}/status`, driverToken, "POST", { status: "DELIVERED", idempotencyKey: `delivery-${t}` })).status, 409);
  const proof = await request(`/api/v1/shipments/${shipment.data.data.id}/proof`, driverToken, "POST", { contentType: "application/pdf", fileName: "proof.pdf", dataBase64: Buffer.from("synthetic-proof").toString("base64") });
  assert.equal(proof.status, 201);
  assert.equal((await request(`/api/v1/shipments/${shipment.data.data.id}/status`, driverToken, "POST", { status: "IN_TRANSIT", idempotencyKey: `transit-${t}` })).status, 200);
  assert.equal((await request(`/api/v1/shipments/${shipment.data.data.id}/status`, driverToken, "POST", { status: "DELIVERED", idempotencyKey: `delivery-${t}` })).status, 200);
});

test("webhooks authenticate exact bytes, reject stale requests and prevent event replay", async () => {
  const secret = process.env.WEBHOOK_HMAC_SECRET ?? "RouteSphere-webhook-test-secret-only";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const eventId = `webhook-${Date.now()}`;
  const raw = JSON.stringify({ event: "shipment.updated", synthetic: true });
  const sign = (body, ts, id = eventId) => `sha256=${createHmac("sha256", secret).update(`${ts}.route-simulator.${id}.`).update(body).digest("hex")}`;
  const send = (body, ts = timestamp, signature = sign(body, ts), id = eventId) => fetch(`${base}/api/v1/webhooks/route-simulator`, { method: "POST", headers: { "content-type": "application/json", "x-routesphere-event-id": id, "x-routesphere-timestamp": ts, "x-routesphere-signature": signature }, body });
  assert.equal((await send(raw, timestamp, `sha256=${"0".repeat(64)}`, `${eventId}-bad`)).status, 401);
  const expired = String(Number(timestamp) - 301);
  assert.equal((await send(raw, expired, sign(raw, expired), `${eventId}-expired`)).status, 401);
  assert.equal((await send(raw, timestamp, sign(raw, timestamp), `${eventId}-relabelled`)).status, 401);
  assert.equal((await send(raw)).status, 202);
  assert.equal((await send(raw)).status, 409);
});

test("serves interactive Swagger UI and the parsed OpenAPI contract", async () => {
  const ui = await fetch(`${base}/docs/`);
  assert.equal(ui.status, 200);
  assert.match(await ui.text(), /Swagger UI/);
  for (const asset of ["swagger-ui-bundle.js", "swagger-ui-standalone-preset.js", "swagger-ui-init.js", "swagger-ui.css"]) {
    const resource = await fetch(`${base}/docs/${asset}`);
    assert.equal(resource.status, 200, asset);
    assert.match(resource.headers.get("content-type") ?? "", asset.endsWith(".css") ? /css/ : /javascript/, asset);
    assert.doesNotMatch((await resource.text()).slice(0, 500), /<!doctype html|<html/i, asset);
  }
  const contract = await fetch(`${base}/openapi.json`);
  assert.equal(contract.status, 200);
  const spec = await contract.json();
  assert.equal(spec.openapi, "3.1.0");
  assert.ok(spec.paths["/api/v1/webhooks/{provider}"]);
});

test("missing and duplicate resources map to 404/409 with a correlated request id", async () => {
  const fleet = (await login(emails.fleet)).accessToken;
  const missing = await request("/api/v1/vehicles/does-not-exist", fleet, "PATCH", { active: false });
  assert.equal(missing.status, 404); assert.equal(missing.data.error.code, "NOT_FOUND"); assert.ok(missing.data.error.requestId);
  assert.equal((await request("/api/v1/maintenance/does-not-exist/complete", fleet, "PATCH")).status, 404);
  const code = `T${Date.now().toString(36)}`.slice(0, 20);
  assert.equal((await request("/api/v1/warehouses", fleet, "POST", { code, name: "Synthetic duplicate check" })).status, 201);
  const dup = await request("/api/v1/warehouses", fleet, "POST", { code, name: "Synthetic duplicate check" });
  assert.equal(dup.status, 409); assert.equal(dup.data.error.code, "ALREADY_EXISTS");
  const echoed = await fetch(`${base}/health/live`, { headers: { "x-request-id": "audit-trace-12345" } });
  assert.equal(echoed.headers.get("x-request-id"), "audit-trace-12345");
  const generated = await fetch(`${base}/health/live`, { headers: { "x-request-id": "bad id with spaces" } });
  assert.match(generated.headers.get("x-request-id") ?? "", /^[0-9a-f-]{36}$/);
});

test("a shipment cannot hold more than one active assignment (repeated and concurrent)", async () => {
  const [dispatcher, customer, fleet] = await Promise.all([login(emails.dispatcher), login(emails.customer), login(emails.fleet)]);
  const suffix = Date.now();
  const resources = await Promise.all([1, 2, 3, 4].map(async n => ({
    driver: (await request("/api/v1/drivers", fleet.accessToken, "POST", { email: `dup-${suffix}-${n}@routesphere.test`, password: "RouteSphere-Dup-Driver-2026!" })).data.data.id,
    vehicle: (await request("/api/v1/vehicles", fleet.accessToken, "POST", { registration: `DUP-${suffix}-${n}`.slice(0, 24), capacityKg: 200 })).data.data.id,
  })));
  const makeShipment = async tag => (await request("/api/v1/shipments", dispatcher.accessToken, "POST", { reference: `DUP-${suffix}-${tag}`, customerId: customer.user.id, weightKg: 20, stops: [{ latitude: 12.97, longitude: 77.59 }] })).data.data.id;
  const assign = (shipmentId, r, tag) => request(`/api/v1/shipments/${shipmentId}/assign`, dispatcher.accessToken, "POST", { driverId: r.driver, vehicleId: r.vehicle, idempotencyKey: `dup-${suffix}-${tag}` });
  // Repeated: a second assignment with a different free driver and vehicle is rejected.
  const repeated = await makeShipment("repeat");
  assert.equal((await assign(repeated, resources[0], "r1")).status, 201);
  const second = await assign(repeated, resources[1], "r2");
  assert.equal(second.status, 409); assert.equal(second.data.error.code, "SHIPMENT_ALREADY_ASSIGNED");
  // Same idempotency key replays the original assignment instead of creating a second one.
  assert.equal((await assign(repeated, resources[0], "r1")).status, 201);
  // Concurrent: two different free driver/vehicle pairs race for one shipment; exactly one wins.
  const raced = await makeShipment("race");
  const results = await Promise.all([assign(raced, resources[2], "c1"), assign(raced, resources[3], "c2")]);
  assert.equal(results.filter(r => r.status === 201).length, 1, JSON.stringify(results.map(r => r.status)));
  assert.equal(results.filter(r => r.status === 409).length, 1, JSON.stringify(results.map(r => [r.status, r.data?.error?.code])));
  const active = (await request("/api/v1/assignments", dispatcher.accessToken)).data.data.filter(a => a.shipmentId === raced || a.shipmentId === repeated);
  assert.equal(active.filter(a => a.shipmentId === raced).length, 1);
  assert.equal(active.filter(a => a.shipmentId === repeated).length, 1);
});

test("status transitions enforce warehouse scope, release, crew prerequisites and crew release on cancel", async () => {
  const [dispatcher, customer, fleet, warehouse] = await Promise.all([login(emails.dispatcher), login(emails.customer), login(emails.fleet), login(emails.warehouse)]);
  const warehouseId = JSON.parse(Buffer.from(warehouse.accessToken.split(".")[1], "base64url").toString()).warehouseId;
  const suffix = Date.now();
  const create = async (tag, extra = {}) => (await request("/api/v1/shipments", dispatcher.accessToken, "POST", { reference: `ST-${suffix}-${tag}`, customerId: customer.user.id, weightKg: 10, stops: [{ latitude: 12.97, longitude: 77.59 }], ...extra })).data.data.id;
  const status = (token, id, s, tag) => request(`/api/v1/shipments/${id}/status`, token, "POST", { status: s, idempotencyKey: `st-${suffix}-${tag}` });
  // R02: warehouse staff cannot set READY through the generic route; dispatch cannot skip warehouse handling.
  const held = await create("held", { warehouseId });
  assert.equal((await status(warehouse.accessToken, held, "READY", "w1")).status, 403);
  const skipped = await status(dispatcher.accessToken, held, "READY", "d1");
  assert.equal(skipped.status, 409); assert.equal(skipped.data.error.code, "WAREHOUSE_HANDLING_INCOMPLETE");
  // R03: no transit without a crew.
  const direct = await create("direct");
  assert.equal((await status(dispatcher.accessToken, direct, "READY", "d2")).status, 200);
  const noCrew = await status(dispatcher.accessToken, direct, "IN_TRANSIT", "d3");
  assert.equal(noCrew.status, 409); assert.equal(noCrew.data.error.code, "ASSIGNMENT_REQUIRED");
  // R03: cancelling releases the crew so the driver and vehicle can be assigned again.
  const driver = (await request("/api/v1/drivers", fleet.accessToken, "POST", { email: `st-${suffix}@routesphere.test`, password: "RouteSphere-Status-Driver-2026!" })).data.data.id;
  const vehicle = (await request("/api/v1/vehicles", fleet.accessToken, "POST", { registration: `ST-${suffix}`.slice(0, 24), capacityKg: 200 })).data.data.id;
  const crewed = await create("crewed");
  assert.equal((await request(`/api/v1/shipments/${crewed}/assign`, dispatcher.accessToken, "POST", { driverId: driver, vehicleId: vehicle, idempotencyKey: `st-${suffix}-a1` })).status, 201);
  assert.equal((await status(dispatcher.accessToken, crewed, "CANCELLED", "d4")).status, 200);
  const active = (await request("/api/v1/assignments", dispatcher.accessToken)).data.data;
  assert.equal(active.some(a => a.shipmentId === crewed), false);
  const next = await create("next");
  assert.equal((await request(`/api/v1/shipments/${next}/assign`, dispatcher.accessToken, "POST", { driverId: driver, vehicleId: vehicle, idempotencyKey: `st-${suffix}-a2` })).status, 201);
});
