-- Mutual completion: vendor and planner each confirm the service is done
ALTER TABLE "Booking" ADD COLUMN "vendorCompletedAt" TIMESTAMP(3),
ADD COLUMN "organizerCompletedAt" TIMESTAMP(3);
