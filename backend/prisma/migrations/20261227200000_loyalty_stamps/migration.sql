-- AlterTable
ALTER TABLE "commerce_settings" ADD COLUMN     "loyaltyEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "loyaltyReward" TEXT,
ADD COLUMN     "loyaltyStampsRequired" INTEGER NOT NULL DEFAULT 10;

-- CreateTable
CREATE TABLE "loyalty_redemptions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "commerceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "reward" TEXT NOT NULL,
    "cycle" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_redemptions_orderId_key" ON "loyalty_redemptions"("orderId");

-- CreateIndex
CREATE INDEX "loyalty_redemptions_userId_commerceId_createdAt_idx" ON "loyalty_redemptions"("userId", "commerceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_redemptions_userId_commerceId_cycle_key" ON "loyalty_redemptions"("userId", "commerceId", "cycle");

-- AddForeignKey
ALTER TABLE "loyalty_redemptions" ADD CONSTRAINT "loyalty_redemptions_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "catalog_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

