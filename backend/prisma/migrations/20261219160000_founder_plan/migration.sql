-- Plan fundador: overrides de comisión con vencimiento y marca de fundador.
ALTER TABLE "platform_fee_overrides" ADD COLUMN "expiresAt" TIMESTAMP(3);
ALTER TABLE "platform_fee_overrides" ADD COLUMN "isFounder" BOOLEAN NOT NULL DEFAULT false;
