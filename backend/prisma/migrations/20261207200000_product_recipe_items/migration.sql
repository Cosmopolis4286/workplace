-- Recetas v1: insumos que consume un plato al venderse. Tabla nueva, sin
-- tocar datos existentes.
CREATE TABLE "product_recipe_items" (
    "id" TEXT NOT NULL,
    "dishProductId" TEXT NOT NULL,
    "ingredientProductId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "product_recipe_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "product_recipe_items_dishProductId_ingredientProductId_key" ON "product_recipe_items"("dishProductId", "ingredientProductId");
CREATE INDEX "product_recipe_items_ingredientProductId_idx" ON "product_recipe_items"("ingredientProductId");

ALTER TABLE "product_recipe_items" ADD CONSTRAINT "product_recipe_items_dishProductId_fkey" FOREIGN KEY ("dishProductId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_recipe_items" ADD CONSTRAINT "product_recipe_items_ingredientProductId_fkey" FOREIGN KEY ("ingredientProductId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
