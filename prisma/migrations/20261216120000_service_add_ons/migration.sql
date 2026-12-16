-- Optional extras on a service (name + price), and the ones a planner picked on a booking
ALTER TABLE "Service" ADD COLUMN "addOns" JSONB;
ALTER TABLE "Booking" ADD COLUMN "addOns" JSONB;
