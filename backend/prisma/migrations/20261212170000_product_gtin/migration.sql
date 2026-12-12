-- Código de barras del producto (GTIN/EAN/UPC): compara el mismo producto entre tiendas.
ALTER TABLE "products" ADD COLUMN "gtin" TEXT;
CREATE INDEX "products_gtin_idx" ON "products"("gtin");
