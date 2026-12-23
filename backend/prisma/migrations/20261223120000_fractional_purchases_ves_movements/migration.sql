-- Compras con cantidades decimales (kg, litros) y movimientos de caja en bolívares.
ALTER TABLE "purchases" ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(12,3);
ALTER TABLE "cash_movements" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'USD';
