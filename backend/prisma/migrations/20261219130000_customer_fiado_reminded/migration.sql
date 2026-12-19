-- Recordatorios de fiado: cuándo se le recordó por última vez a cada cliente.
ALTER TABLE "customers" ADD COLUMN "fiadoRemindedAt" TIMESTAMP(3);
