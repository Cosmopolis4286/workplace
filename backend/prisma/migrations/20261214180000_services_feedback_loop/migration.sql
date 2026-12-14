-- Bucle de feedback en servicios: motivo al cerrar una consulta, aviso al
-- prestador por consultas sin responder y segundo recordatorio de reseña.
ALTER TABLE "service_inquiries" ADD COLUMN "closeReason" TEXT;
ALTER TABLE "service_inquiries" ADD COLUMN "reminderSentAt" TIMESTAMP(3);
ALTER TABLE "service_requests" ADD COLUMN "reviewReminderSentAt" TIMESTAMP(3);
