-- Visitas diarias de la tienda pública (solo contadores, sin datos personales).
CREATE TABLE "store_daily_stats" (
    "id" TEXT NOT NULL,
    "commerceId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "storeViews" INTEGER NOT NULL DEFAULT 0,
    "productViews" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "store_daily_stats_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "store_daily_stats_commerceId_day_key" ON "store_daily_stats"("commerceId", "day");

ALTER TABLE "store_daily_stats" ADD CONSTRAINT "store_daily_stats_commerceId_fkey" FOREIGN KEY ("commerceId") REFERENCES "commerces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
