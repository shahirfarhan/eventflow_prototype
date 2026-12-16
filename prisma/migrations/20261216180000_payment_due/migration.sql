-- How long before the event the planner must pay (set per service), and the actual pay-by date on each booking
ALTER TABLE "Service" ADD COLUMN "paymentDueDays" INTEGER;
ALTER TABLE "Booking" ADD COLUMN "paymentDueAt" TIMESTAMP(3);
