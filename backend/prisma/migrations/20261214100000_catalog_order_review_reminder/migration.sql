-- Recordatorio único para reseñar la tienda tras un pedido cerrado.
ALTER TABLE "catalog_orders" ADD COLUMN "reviewReminderSentAt" TIMESTAMP(3);
CREATE INDEX "catalog_orders_status_reviewReminderSentAt_idx" ON "catalog_orders"("status", "reviewReminderSentAt");
