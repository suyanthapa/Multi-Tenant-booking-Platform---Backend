ALTER TABLE "bookings" ADD COLUMN "category_id" TEXT;

UPDATE "bookings"
SET "category_id" = "resource_id"
WHERE "category_id" IS NULL;

ALTER TABLE "bookings" ALTER COLUMN "category_id" SET NOT NULL;
