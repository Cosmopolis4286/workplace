-- Contadores diarios del tope de búsqueda sin sesión (sin datos de personas).
CREATE TYPE "SearchGateKind" AS ENUM ('SHOWN', 'CLICKED');

CREATE TABLE "search_gate_daily" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "kind" "SearchGateKind" NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "search_gate_daily_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "search_gate_daily_day_kind_key" ON "search_gate_daily"("day", "kind");
