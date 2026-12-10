-- Order limits on services, and how many units/days a booking is for
ALTER TABLE "Service" ADD COLUMN "minOrder" INTEGER,
ADD COLUMN "maxOrder" INTEGER,
ADD COLUMN "leadTimeDays" INTEGER;

ALTER TABLE "Booking" ADD COLUMN "quantity" INTEGER;
