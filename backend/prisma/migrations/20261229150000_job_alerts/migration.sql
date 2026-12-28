-- Alertas de empleo: «avísame cuando publiquen algo como esto». Una persona guarda
-- hasta 5 búsquedas; al publicarse un empleo que las cumple se le avisa.
CREATE TABLE "job_alerts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "query" VARCHAR(80) NOT NULL,
    "lastNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_alerts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "job_alerts_userId_query_key" ON "job_alerts"("userId", "query");
CREATE INDEX "job_alerts_userId_idx" ON "job_alerts"("userId");

ALTER TABLE "job_alerts" ADD CONSTRAINT "job_alerts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
