-- A shipment may have at most one active assignment.
-- Cleanup (history preserved, nothing deleted): where a shipment has several active assignments,
-- the first one assigned stays active and later duplicates are deactivated, because they should
-- have been rejected at assignment time.
UPDATE "Assignment" AS later
SET "active" = false
WHERE later."active" = true
  AND EXISTS (
    SELECT 1 FROM "Assignment" AS earlier
    WHERE earlier."shipmentId" = later."shipmentId"
      AND earlier."active" = true
      AND (earlier."assignedAt" < later."assignedAt"
           OR (earlier."assignedAt" = later."assignedAt" AND earlier."id" < later."id"))
  );

CREATE UNIQUE INDEX "Assignment_one_active_shipment" ON "Assignment"("shipmentId") WHERE "active" = true;
