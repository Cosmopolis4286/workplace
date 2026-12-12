-- Límite de avisos de ofertas a seguidores: como máximo uno por día y comercio.
ALTER TABLE "commerces" ADD COLUMN "offersNotifiedAt" TIMESTAMP(3);
