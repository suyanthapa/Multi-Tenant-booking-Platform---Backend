ALTER TABLE "bookings" ADD COLUMN "bookingReference" TEXT;

UPDATE "bookings"
SET "bookingReference" = 'BK-' || upper(substr(md5(random()::text || "id"), 1, 8))
WHERE "bookingReference" IS NULL;

ALTER TABLE "bookings" ALTER COLUMN "bookingReference" SET NOT NULL;

CREATE UNIQUE INDEX "bookings_booking_reference_key"
ON "bookings"("bookingReference");
