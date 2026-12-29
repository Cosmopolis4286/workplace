-- Alertas de zona de Nexo por parroquia: «avísame de X solo en El Triunfo».
-- Vacío = todo el municipio (como los capitanes). Se guarda como "" y no como
-- NULL para que la unicidad (persona, municipio, parroquia, búsqueda) funcione.
ALTER TABLE "community_alerts" ADD COLUMN "parish" VARCHAR(80) NOT NULL DEFAULT '';

DROP INDEX "community_alerts_userId_municipality_query_key";
CREATE UNIQUE INDEX "community_alerts_userId_municipality_parish_query_key" ON "community_alerts"("userId", "municipality", "parish", "query");
