-- Puesto patrocinado en /search: se paga con créditos de uso o lo incluye el plan.
ALTER TYPE "UsageCreditConcept" ADD VALUE 'SPONSORED_SLOT';

-- CreateEnum
CREATE TYPE "SponsoredPlacementSource" AS ENUM ('CREDITS', 'PLAN');

-- CreateTable
CREATE TABLE "sponsored_placements" (
    "id" TEXT NOT NULL,
    "commerceId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "source" "SponsoredPlacementSource" NOT NULL,
    "credits" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sponsored_placements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sponsored_placements_productId_endsAt_idx" ON "sponsored_placements"("productId", "endsAt");

-- CreateIndex
CREATE INDEX "sponsored_placements_commerceId_endsAt_idx" ON "sponsored_placements"("commerceId", "endsAt");

-- CreateIndex
CREATE INDEX "sponsored_placements_endsAt_idx" ON "sponsored_placements"("endsAt");

-- AddForeignKey
ALTER TABLE "sponsored_placements" ADD CONSTRAINT "sponsored_placements_commerceId_fkey" FOREIGN KEY ("commerceId") REFERENCES "commerces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sponsored_placements" ADD CONSTRAINT "sponsored_placements_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
