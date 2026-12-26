-- AlterTable
ALTER TABLE "deliveries" ADD COLUMN     "catalogOrderId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "deliveries_catalogOrderId_key" ON "deliveries"("catalogOrderId");

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_catalogOrderId_fkey" FOREIGN KEY ("catalogOrderId") REFERENCES "catalog_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
