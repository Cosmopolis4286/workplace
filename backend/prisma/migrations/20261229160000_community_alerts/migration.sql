-- Alertas de zona de Nexo: «avísame cuando publiquen X en mi municipio». Hasta 5
-- por persona; al publicarse algo en esa zona que las incluye se le avisa.
CREATE TABLE "community_alerts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "municipality" VARCHAR(80) NOT NULL,
    "query" VARCHAR(80) NOT NULL,
    "lastNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "community_alerts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "community_alerts_userId_municipality_query_key" ON "community_alerts"("userId", "municipality", "query");
CREATE INDEX "community_alerts_municipality_idx" ON "community_alerts"("municipality");

ALTER TABLE "community_alerts" ADD CONSTRAINT "community_alerts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
