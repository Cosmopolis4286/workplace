-- CreateEnum
CREATE TYPE "CommerceSector" AS ENUM ('FOOD', 'GROCERY', 'HARDWARE', 'PHARMACY', 'AGRO', 'HOME_FASHION', 'OTHER');

-- AlterTable
ALTER TABLE "commerces" ADD COLUMN     "sector" "CommerceSector" NOT NULL DEFAULT 'OTHER';

-- CreateIndex
CREATE INDEX "commerces_sector_idx" ON "commerces"("sector");


-- Clasifica los comercios existentes para que /search los agrupe bien desde el
-- primer día. Orden: palabras del tipo o del nombre (lo más específico primero),
-- luego las categorías de sus productos y, por último, si vende más platos
-- preparados que otra cosa. Lo demás con productos queda como «Bodega y abasto» (lo que ya
-- mostraba la búsqueda como «Mercado y despensa») y sin productos, «Otros». El dueño puede corregirlo
-- en Configuración > Mi negocio.
UPDATE "commerces" c
SET "sector" = CASE
  WHEN lower(coalesce(c."type", '') || ' ' || c."name") ~ '(ferreter|construcci|pintur|plomer|herramient|cement|materiales)' THEN 'HARDWARE'::"CommerceSector"
  WHEN lower(coalesce(c."type", '') || ' ' || c."name") ~ '(farmac|botic|salud|droguer|[oó]ptica|cl[ií]nica)' THEN 'PHARMACY'::"CommerceSector"
  WHEN lower(coalesce(c."type", '') || ' ' || c."name") ~ '(agro|pesca|pescad|marisc|granja|finca|cultiv|vivero|campo)' THEN 'AGRO'::"CommerceSector"
  WHEN lower(coalesce(c."type", '') || ' ' || c."name") ~ '(ropa|hogar|mueble|calzado|zapat|boutique|textil|costura|coser|decoraci)' THEN 'HOME_FASHION'::"CommerceSector"
  WHEN lower(coalesce(c."type", '') || ' ' || c."name") ~ '(restaur|comida|panader|pizz|arepa|caf[eé]|dulce|helad|empanad|pastel|hamburg|parrill|pollo|sushi|fritur|bakery)' THEN 'FOOD'::"CommerceSector"
  WHEN EXISTS (
    SELECT 1 FROM "products" p JOIN "categories" k ON k."id" = p."categoryId"
    WHERE p."commerceId" = c."id"
      AND lower(k."name") ~ '(herramient|pintur|plomer|construcc|ferreter|electric|tornill|cemento)'
  ) THEN 'HARDWARE'::"CommerceSector"
  WHEN (
    SELECT count(*) FROM "products" p WHERE p."commerceId" = c."id" AND p."preparationTime" IS NOT NULL
  ) > (
    SELECT count(*) FROM "products" p WHERE p."commerceId" = c."id" AND p."preparationTime" IS NULL
  ) THEN 'FOOD'::"CommerceSector"
  WHEN NOT EXISTS (SELECT 1 FROM "products" p WHERE p."commerceId" = c."id") THEN 'OTHER'::"CommerceSector"
  ELSE 'GROCERY'::"CommerceSector"
END;
