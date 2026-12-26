-- AlterTable
ALTER TABLE "commerce_settings" ADD COLUMN     "platformDelivery" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "catalog_orders" ADD COLUMN     "deliveryRideId" TEXT;

