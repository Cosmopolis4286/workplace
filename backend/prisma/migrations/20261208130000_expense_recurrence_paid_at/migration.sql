-- Gastos: fecha de pago, recurrencia semanal/mensual e índices de consulta.
CREATE TYPE "ExpenseRecurrence" AS ENUM ('NONE', 'WEEKLY', 'MONTHLY');

ALTER TABLE "expenses"
  ADD COLUMN "paidAt" TIMESTAMP(3),
  ADD COLUMN "recurrence" "ExpenseRecurrence" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "recurrenceGenerated" BOOLEAN NOT NULL DEFAULT false;

-- Los ya pagados toman su última actualización como fecha de pago.
UPDATE "expenses" SET "paidAt" = "updatedAt" WHERE "status" = 'PAID';

DROP INDEX IF EXISTS "expenses_commerceId_idx";
CREATE INDEX "expenses_commerceId_date_idx" ON "expenses"("commerceId", "date");
CREATE INDEX "expenses_status_date_idx" ON "expenses"("status", "date");
