-- Arqueo del efectivo en bolívares, aparte del de dólares.
ALTER TABLE "cash_sessions" ADD COLUMN "openingAmountVes" DECIMAL(20,2) NOT NULL DEFAULT 0;
ALTER TABLE "cash_sessions" ADD COLUMN "countedAmountVes" DECIMAL(20,2);
ALTER TABLE "cash_sessions" ADD COLUMN "expectedAmountVes" DECIMAL(20,2);
ALTER TABLE "cash_sessions" ADD COLUMN "differenceVes" DECIMAL(20,2);
