CREATE TYPE "NotificationStatus" AS ENUM ('PENDING','SENT','FAILED');
CREATE TYPE "WarehouseAction" AS ENUM ('RECEIVED','PICKED','PACKED','RELEASED');
ALTER TABLE "Shipment" ADD COLUMN "dueAt" TIMESTAMP(3);
ALTER TABLE "ProofOfDelivery" ADD COLUMN "contentBase64" TEXT NOT NULL DEFAULT '';
CREATE TABLE "GpsProjection" (
  "shipmentId" TEXT PRIMARY KEY REFERENCES "Shipment"("id") ON DELETE CASCADE,
  "eventId" TEXT NOT NULL UNIQUE REFERENCES "GpsEvent"("id"),
  "latitude" DOUBLE PRECISION NOT NULL CHECK("latitude" BETWEEN -90 AND 90),
  "longitude" DOUBLE PRECISION NOT NULL CHECK("longitude" BETWEEN -180 AND 180),
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "Assignment_one_active_driver" ON "Assignment"("driverId") WHERE "active" = true;
CREATE UNIQUE INDEX "Assignment_one_active_vehicle" ON "Assignment"("vehicleId") WHERE "active" = true;
CREATE TABLE "Warehouse" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true
);
ALTER TABLE "User" ADD COLUMN "warehouseId" TEXT REFERENCES "Warehouse"("id");
ALTER TABLE "Shipment" ADD COLUMN "warehouseId" TEXT REFERENCES "Warehouse"("id");
CREATE TABLE "WarehouseEvent" (
  "id" TEXT PRIMARY KEY,
  "shipmentId" TEXT NOT NULL REFERENCES "Shipment"("id"),
  "warehouseId" TEXT NOT NULL REFERENCES "Warehouse"("id"),
  "actorId" TEXT NOT NULL REFERENCES "User"("id"),
  "action" "WarehouseAction" NOT NULL,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "Notification" (
  "id" TEXT PRIMARY KEY,
  "shipmentId" TEXT REFERENCES "Shipment"("id"),
  "recipient" TEXT NOT NULL,
  "channel" TEXT NOT NULL DEFAULT 'simulated-email',
  "template" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "Notification_status_createdAt_idx" ON "Notification"("status","createdAt");
CREATE TABLE "ProviderArtifact" (
  "id" TEXT PRIMARY KEY,
  "shipmentId" TEXT NOT NULL REFERENCES "Shipment"("id"),
  "provider" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "reference" TEXT NOT NULL UNIQUE,
  "data" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "RoutePlan" (
  "id" TEXT PRIMARY KEY,
  "shipmentId" TEXT NOT NULL REFERENCES "Shipment"("id"),
  "vehicleId" TEXT NOT NULL REFERENCES "Vehicle"("id"),
  "createdById" TEXT NOT NULL REFERENCES "User"("id"),
  "payload" JSONB NOT NULL,
  "distanceKm" DOUBLE PRECISION NOT NULL,
  "estimatedMinutes" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "RoutePlan_shipmentId_createdAt_idx" ON "RoutePlan"("shipmentId","createdAt");
