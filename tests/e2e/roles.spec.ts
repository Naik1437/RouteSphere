import { test, expect, request as createRequest, type APIRequestContext, type Page } from "@playwright/test";

const apiBase = process.env.ROUTESPHERE_API_URL ?? "http://127.0.0.1:4010";
const demoPassword = "RouteSphere-Demo-Only-2026!";
const runId = Date.now().toString();
const fixture = {
  customerId: "",
  warehouseId: "",
  driverToken: "",
  driver: { id: "", email: `pw-driver-${runId}@routesphere.test`, password: `RouteSphere-Pw-${runId}!` },
  dispatchDriver: { id: "", email: `pw-dispatch-${runId}@routesphere.test`, password: `RouteSphere-Pw-D-${runId}!` },
  vehicleId: "",
  dispatchVehicleId: "",
  driverShipment: `PW-DRIVER-${runId}`,
  dispatchShipment: `PW-DISPATCH-${runId}`,
  warehouseShipment: `PW-WAREHOUSE-${runId}`,
};
let api: APIRequestContext;

async function apiRequest(path: string, token?: string, method = "GET", data?: unknown) {
  const response = await api.fetch(`${apiBase}${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, data });
  const body = response.status() === 204 ? null : await response.json().catch(() => null);
  expect(response.ok(), `${method} ${path}: ${response.status()} ${JSON.stringify(body)}`).toBeTruthy();
  return body;
}

async function login(email: string, password = demoPassword) {
  const body = await apiRequest("/api/v1/auth/login", undefined, "POST", { email, password });
  return body as { accessToken: string; user: { id: string; role: string } };
}

async function createFleetEntities(fleetToken: string, label: string) {
  const driver = await apiRequest("/api/v1/drivers", fleetToken, "POST", { email: `pw-${label}-${runId}@routesphere.test`, password: `RouteSphere-Pw-${label}-${runId}!` });
  const vehicle = await apiRequest("/api/v1/vehicles", fleetToken, "POST", { registration: `PW-${label}-${runId}`.slice(0, 24), capacityKg: 500 });
  return { driver: driver.data, vehicle: vehicle.data };
}

async function createShipment(dispatcherToken: string, reference: string, warehouseId?: string) {
  const body = await apiRequest("/api/v1/shipments", dispatcherToken, "POST", { reference, customerId: fixture.customerId, ...(warehouseId ? { warehouseId } : {}), weightKg: 10, stops: [{ latitude: 12.9716, longitude: 77.5946 }] });
  return body.data as { id: string };
}

async function signIn(page: Page, email: string, password = demoPassword, roleButton?: string) {
  await page.goto("/");
  if (roleButton) await page.getByRole("button", { name: roleButton, exact: true }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(/shipments$/i).first()).toBeVisible();
}

test.beforeAll(async () => {
  api = await createRequest.newContext();
  const [dispatcher, fleet, customer, warehouse] = await Promise.all([
    login("dispatcher@routesphere.test"), login("fleet@routesphere.test"), login("customer@routesphere.test"), login("warehouse@routesphere.test"),
  ]);
  fixture.customerId = customer.user.id;
  const warehouses = await apiRequest("/api/v1/warehouses", warehouse.accessToken);
  fixture.warehouseId = warehouses.data[0].id;
  const [driverFleet, dispatcherFleet] = await Promise.all([createFleetEntities(fleet.accessToken, "driver"), createFleetEntities(fleet.accessToken, "dispatch")]);
  fixture.driver.id = driverFleet.driver.id;
  fixture.dispatchDriver.id = dispatcherFleet.driver.id;
  fixture.vehicleId = driverFleet.vehicle.id;
  fixture.dispatchVehicleId = dispatcherFleet.vehicle.id;
  const [driverShipment, dispatchShipment] = await Promise.all([
    createShipment(dispatcher.accessToken, fixture.driverShipment, fixture.warehouseId),
    createShipment(dispatcher.accessToken, fixture.dispatchShipment),
  ]);
  const assignment = await apiRequest(`/api/v1/shipments/${driverShipment.id}/assign`, dispatcher.accessToken, "POST", { driverId: fixture.driver.id, vehicleId: fixture.vehicleId, idempotencyKey: `pw-assignment-${runId}` });
  expect(assignment.data.id).toBeTruthy();
  const driver = await login(`pw-driver-${runId}@routesphere.test`, `RouteSphere-Pw-driver-${runId}!`);
  fixture.driverToken = driver.accessToken;
  await apiRequest("/api/v1/tracking/events", driver.accessToken, "POST", { deviceId: `pw-${runId}`, eventId: `pw-gps-${runId}`, shipmentId: driverShipment.id, latitude: 12.972, longitude: 77.595, occurredAt: new Date().toISOString() });
  await createShipment(dispatcher.accessToken, fixture.warehouseShipment, fixture.warehouseId);
  expect(dispatchShipment.id).toBeTruthy();
});

test.afterAll(async () => { await api?.dispose(); });

test("dispatcher sees SVG route map and assigns a shipment", async ({ page }) => {
  await signIn(page, "dispatcher@routesphere.test", demoPassword, "Dispatch");
  await expect(page.getByRole("img", { name: "Map showing current fleet positions and selected shipment stops" })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(fixture.dispatchShipment) }).click();
  await page.getByRole("combobox").nth(0).selectOption(fixture.dispatchDriver.id);
  await page.getByRole("combobox").nth(1).selectOption(fixture.dispatchVehicleId);
  await page.getByRole("button", { name: "Assign shipment" }).click();
  await expect(page.getByText("Saved successfully.")).toBeVisible();
});

test("driver posts a GPS update for an assigned shipment", async ({ page }) => {
  await signIn(page, fixture.driver.email, `RouteSphere-Pw-driver-${runId}!`);
  await page.getByRole("button", { name: "Send GPS update" }).click();
  await expect(page.getByText("Saved successfully.")).toBeVisible();
});

test("warehouse records the next receiving action", async ({ page }) => {
  await signIn(page, "warehouse@routesphere.test", demoPassword, "Warehouse");
  await page.getByRole("button", { name: new RegExp(fixture.warehouseShipment) }).click();
  await page.getByRole("button", { name: "RECEIVED", exact: true }).click();
  await expect(page.getByText("Saved successfully.")).toBeVisible();
});

test("customer views the latest shipment location", async ({ page }) => {
  await signIn(page, "customer@routesphere.test", demoPassword, "Customer");
  await page.getByRole("button", { name: new RegExp(fixture.driverShipment) }).click();
  await page.getByRole("button", { name: "View latest shipment location" }).click();
  await expect(page.getByText("Saved successfully.")).toBeVisible();
});

test("fleet administrator adds a vehicle", async ({ page }) => {
  await signIn(page, "fleet@routesphere.test", demoPassword, "Fleet administration");
  await page.getByPlaceholder("RS-VEH-002").fill(`PW-NEW-${runId}`.slice(0, 24));
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await expect(page.getByText("Saved successfully.")).toBeVisible();
});
