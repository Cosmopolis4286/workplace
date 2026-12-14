-- Vistas por producto y día (solo contador, nunca quién visitó): alimenta el
-- ranking "más vistos" del panel de Mi tienda.
CREATE TABLE "product_daily_views" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "product_daily_views_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "product_daily_views_productId_day_key" ON "product_daily_views"("productId", "day");
CREATE INDEX "product_daily_views_day_idx" ON "product_daily_views"("day");

ALTER TABLE "product_daily_views" ADD CONSTRAINT "product_daily_views_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
