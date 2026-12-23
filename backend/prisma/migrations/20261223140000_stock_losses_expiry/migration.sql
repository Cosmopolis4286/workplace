-- CreateEnum
CREATE TYPE "StockLossReason" AS ENUM ('EXPIRED', 'SPOILED', 'DAMAGED', 'OTHER');

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "expiresAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "stock_losses" (
    "id" TEXT NOT NULL,
    "commerceId" TEXT NOT NULL,
    "productId" TEXT,
    "productName" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'unidad',
    "quantity" DECIMAL(12,3) NOT NULL,
    "unitCostUsd" DECIMAL(20,8) NOT NULL,
    "reason" "StockLossReason" NOT NULL,
    "note" TEXT,
    "lostAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_losses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_losses_commerceId_lostAt_idx" ON "stock_losses"("commerceId", "lostAt" DESC);

-- CreateIndex
CREATE INDEX "products_commerceId_expiresAt_idx" ON "products"("commerceId", "expiresAt");

-- AddForeignKey
ALTER TABLE "stock_losses" ADD CONSTRAINT "stock_losses_commerceId_fkey" FOREIGN KEY ("commerceId") REFERENCES "commerces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_losses" ADD CONSTRAINT "stock_losses_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

