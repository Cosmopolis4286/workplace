-- AlterTable
ALTER TABLE "deliveries" ADD COLUMN     "settlementId" TEXT;

-- CreateTable
CREATE TABLE "driver_settlements" (
    "id" TEXT NOT NULL,
    "commerceId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "cashExpected" DECIMAL(20,2) NOT NULL,
    "cashReceived" DECIMAL(20,2) NOT NULL,
    "difference" DECIMAL(20,2) NOT NULL,
    "deliveriesCount" INTEGER NOT NULL,
    "note" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "driver_settlements_commerceId_createdAt_idx" ON "driver_settlements"("commerceId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "driver_settlements_driverId_createdAt_idx" ON "driver_settlements"("driverId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "deliveries_commerceId_driverId_status_settlementId_idx" ON "deliveries"("commerceId", "driverId", "status", "settlementId");

-- AddForeignKey
ALTER TABLE "driver_settlements" ADD CONSTRAINT "driver_settlements_commerceId_fkey" FOREIGN KEY ("commerceId") REFERENCES "commerces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_settlements" ADD CONSTRAINT "driver_settlements_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "driver_settlements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

