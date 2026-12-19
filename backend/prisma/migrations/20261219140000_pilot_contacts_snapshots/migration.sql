-- Contador anónimo de contactos en la tienda pública (WhatsApp, redes, teléfono)
ALTER TABLE "store_daily_stats" ADD COLUMN "contactClicks" INTEGER NOT NULL DEFAULT 0;

-- Foto semanal del piloto por localidad
CREATE TABLE "pilot_weekly_snapshots" (
    "id" TEXT NOT NULL,
    "weekStart" DATE NOT NULL,
    "locality" TEXT NOT NULL DEFAULT '',
    "published" INTEGER NOT NULL,
    "withCatalog" INTEGER NOT NULL,
    "updatedThisWeek" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pilot_weekly_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pilot_weekly_snapshots_weekStart_locality_key" ON "pilot_weekly_snapshots"("weekStart", "locality");
