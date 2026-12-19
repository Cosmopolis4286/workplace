-- Ventas de mostrador: registro simple que también se puede enviar con retraso
-- (sin señal). Tabla nueva; no toca datos existentes.
CREATE TYPE "CounterSalePayment" AS ENUM ('CASH', 'PAGO_MOVIL', 'TRANSFER', 'ZELLE', 'OTHER');

CREATE TABLE "counter_sales" (
    "id" TEXT NOT NULL,
    "commerceId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "soldAt" TIMESTAMP(3) NOT NULL,
    "items" JSONB NOT NULL,
    "total" DECIMAL(20,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "paymentMethod" "CounterSalePayment" NOT NULL,
    "note" TEXT,
    "recordedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "counter_sales_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "counter_sales_commerceId_clientId_key" ON "counter_sales"("commerceId", "clientId");
CREATE INDEX "counter_sales_commerceId_soldAt_idx" ON "counter_sales"("commerceId", "soldAt" DESC);

ALTER TABLE "counter_sales" ADD CONSTRAINT "counter_sales_commerceId_fkey" FOREIGN KEY ("commerceId") REFERENCES "commerces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
