-- Reseñas con foto del trabajo o de la compra.
ALTER TABLE "reviews" ADD COLUMN "photos" TEXT[] DEFAULT ARRAY[]::TEXT[];
