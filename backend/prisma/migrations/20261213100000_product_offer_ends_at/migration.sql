-- Fin de la oferta: al vencer, el precio vuelve al precio anterior.
ALTER TABLE "products" ADD COLUMN "offerEndsAt" TIMESTAMP(3);
CREATE INDEX "products_offerEndsAt_idx" ON "products"("offerEndsAt");
