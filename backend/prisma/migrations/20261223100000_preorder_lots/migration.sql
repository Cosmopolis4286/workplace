-- CreateEnum
CREATE TYPE "PreorderLotStatus" AS ENUM ('OPEN', 'CONFIRMED', 'IN_TRANSIT', 'ARRIVED', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PreorderPresentation" AS ENUM ('WHOLE', 'SHELL_ON', 'PEELED', 'FILLET', 'OTHER');

-- CreateEnum
CREATE TYPE "PreorderOrderStatus" AS ENUM ('RESERVED', 'CONFIRMED', 'ADJUSTED', 'RESCHEDULED', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ColdChainStage" AS ENUM ('ORIGIN', 'LOADED', 'TRANSIT', 'ARRIVAL');

-- CreateEnum
CREATE TYPE "PreorderClaimReason" AS ENUM ('TEMPERATURE', 'WEIGHT', 'SPOILED', 'SIZE', 'OTHER');

-- CreateEnum
CREATE TYPE "PreorderClaimStatus" AS ENUM ('OPEN', 'RESOLVED', 'REJECTED');

-- CreateTable
CREATE TABLE "preorder_lots" (
    "id" TEXT NOT NULL,
    "organizerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "origin" TEXT NOT NULL,
    "pickupPoint" TEXT,
    "cutoffAt" TIMESTAMP(3) NOT NULL,
    "deliveryAt" TIMESTAMP(3) NOT NULL,
    "minKg" DECIMAL(12,3) NOT NULL,
    "maxKg" DECIMAL(12,3),
    "depositPct" INTEGER NOT NULL DEFAULT 0,
    "requiresColdChain" BOOLEAN NOT NULL DEFAULT false,
    "maxTempC" DECIMAL(5,1),
    "status" "PreorderLotStatus" NOT NULL DEFAULT 'OPEN',
    "cancelReason" TEXT,
    "departedAt" TIMESTAMP(3),
    "arrivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "preorder_lots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preorder_lot_products" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "presentation" "PreorderPresentation" NOT NULL DEFAULT 'WHOLE',
    "pricePerKg" DECIMAL(20,2) NOT NULL,
    "currencyCode" TEXT NOT NULL DEFAULT 'USD',
    "minOrderKg" DECIMAL(10,3) NOT NULL DEFAULT 1,

    CONSTRAINT "preorder_lot_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preorder_orders" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "status" "PreorderOrderStatus" NOT NULL DEFAULT 'RESERVED',
    "notes" TEXT,
    "depositConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "depositConfirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "preorder_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preorder_order_items" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "requestedKg" DECIMAL(12,3) NOT NULL,
    "finalKg" DECIMAL(12,3),
    "unitPrice" DECIMAL(20,2) NOT NULL,

    CONSTRAINT "preorder_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cold_chain_readings" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "stage" "ColdChainStage" NOT NULL,
    "tempC" DECIMAL(5,1) NOT NULL,
    "outOfRange" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "photoUrl" TEXT,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cold_chain_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preorder_claims" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "reason" "PreorderClaimReason" NOT NULL,
    "description" TEXT NOT NULL,
    "photoUrl" TEXT,
    "status" "PreorderClaimStatus" NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "preorder_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "preorder_lots_status_cutoffAt_idx" ON "preorder_lots"("status", "cutoffAt");

-- CreateIndex
CREATE INDEX "preorder_lots_organizerId_status_idx" ON "preorder_lots"("organizerId", "status");

-- CreateIndex
CREATE INDEX "preorder_lot_products_lotId_idx" ON "preorder_lot_products"("lotId");

-- CreateIndex
CREATE INDEX "preorder_orders_buyerId_status_idx" ON "preorder_orders"("buyerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "preorder_orders_lotId_buyerId_key" ON "preorder_orders"("lotId", "buyerId");

-- CreateIndex
CREATE UNIQUE INDEX "preorder_order_items_orderId_productId_key" ON "preorder_order_items"("orderId", "productId");

-- CreateIndex
CREATE INDEX "cold_chain_readings_lotId_recordedAt_idx" ON "cold_chain_readings"("lotId", "recordedAt");

-- CreateIndex
CREATE INDEX "preorder_claims_orderId_idx" ON "preorder_claims"("orderId");

-- CreateIndex
CREATE INDEX "preorder_claims_status_idx" ON "preorder_claims"("status");

-- AddForeignKey
ALTER TABLE "preorder_lots" ADD CONSTRAINT "preorder_lots_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorder_lot_products" ADD CONSTRAINT "preorder_lot_products_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "preorder_lots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorder_orders" ADD CONSTRAINT "preorder_orders_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "preorder_lots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorder_orders" ADD CONSTRAINT "preorder_orders_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorder_order_items" ADD CONSTRAINT "preorder_order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "preorder_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorder_order_items" ADD CONSTRAINT "preorder_order_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "preorder_lot_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cold_chain_readings" ADD CONSTRAINT "cold_chain_readings_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "preorder_lots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorder_claims" ADD CONSTRAINT "preorder_claims_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "preorder_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preorder_claims" ADD CONSTRAINT "preorder_claims_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

