-- El comercio puede dejar de atender a un comprador (pedidos falsos o abusivos).
CREATE TABLE "catalog_buyer_blocks" (
    "id" TEXT NOT NULL,
    "commerceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_buyer_blocks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "catalog_buyer_blocks_commerceId_userId_key" ON "catalog_buyer_blocks"("commerceId", "userId");
CREATE INDEX "catalog_buyer_blocks_userId_idx" ON "catalog_buyer_blocks"("userId");

ALTER TABLE "catalog_buyer_blocks" ADD CONSTRAINT "catalog_buyer_blocks_commerceId_fkey" FOREIGN KEY ("commerceId") REFERENCES "commerces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "catalog_buyer_blocks" ADD CONSTRAINT "catalog_buyer_blocks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
