-- AlterTable
ALTER TABLE "preorder_orders" ADD COLUMN     "guestName" TEXT,
ADD COLUMN     "guestPhone" TEXT,
ADD COLUMN     "guestToken" TEXT,
ALTER COLUMN "buyerId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "preorder_orders_guestToken_key" ON "preorder_orders"("guestToken");

-- CreateIndex
CREATE UNIQUE INDEX "preorder_orders_lotId_guestPhone_key" ON "preorder_orders"("lotId", "guestPhone");

