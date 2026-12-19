-- Avisos de disponibilidad: «llegaron cilindros de gas», «hay pollo».
CREATE TABLE "stock_notices" (
    "id" TEXT NOT NULL,
    "commerceId" TEXT NOT NULL,
    "text" VARCHAR(140) NOT NULL,
    "notified" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_notices_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "stock_notices_commerceId_createdAt_idx" ON "stock_notices"("commerceId", "createdAt");

ALTER TABLE "stock_notices" ADD CONSTRAINT "stock_notices_commerceId_fkey" FOREIGN KEY ("commerceId") REFERENCES "commerces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
