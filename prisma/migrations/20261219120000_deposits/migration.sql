-- Deposits: set per service, copied onto each booking, and tracked separately from the balance
ALTER TABLE "Service" ADD COLUMN "depositPercent" INTEGER,
ADD COLUMN "depositDueDays" INTEGER;

ALTER TABLE "Booking" ADD COLUMN "depositPercent" INTEGER,
ADD COLUMN "depositAmount" DOUBLE PRECISION,
ADD COLUMN "depositDueDays" INTEGER,
ADD COLUMN "depositDueAt" TIMESTAMP(3),
ADD COLUMN "depositReceiptUrl" TEXT,
ADD COLUMN "depositSubmittedAt" TIMESTAMP(3),
ADD COLUMN "depositPaidAt" TIMESTAMP(3);
