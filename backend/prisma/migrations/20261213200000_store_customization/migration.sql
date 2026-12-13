-- Personalización de la tienda pública y productos destacados.
ALTER TABLE "commerces" ADD COLUMN "brandColor" TEXT;
ALTER TABLE "commerces" ADD COLUMN "announcement" TEXT;
ALTER TABLE "commerces" ADD COLUMN "announcementEndsAt" TIMESTAMP(3);
ALTER TABLE "commerces" ADD COLUMN "catalogLayout" TEXT NOT NULL DEFAULT 'grid';
ALTER TABLE "commerces" ADD COLUMN "catalogGrouping" TEXT NOT NULL DEFAULT 'filter';
ALTER TABLE "commerces" ADD COLUMN "storeLogo" TEXT;
ALTER TABLE "commerces" ADD COLUMN "storeBanner" TEXT;
ALTER TABLE "products" ADD COLUMN "isFeatured" BOOLEAN NOT NULL DEFAULT false;
