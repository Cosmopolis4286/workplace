-- Compra Agrupada: acceso por comercio decidido por la administración.
CREATE TYPE "GroupBuyingAccessLevel" AS ENUM ('NONE', 'PARTICIPANT', 'ORGANIZER');

CREATE TABLE "group_buying_access" (
    "id" TEXT NOT NULL,
    "commerceId" TEXT NOT NULL,
    "level" "GroupBuyingAccessLevel" NOT NULL DEFAULT 'NONE',
    "requestedLevel" "GroupBuyingAccessLevel",
    "requestNote" TEXT,
    "requestedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "group_buying_access_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "group_buying_access_commerceId_key" ON "group_buying_access"("commerceId");
CREATE INDEX "group_buying_access_requestedLevel_idx" ON "group_buying_access"("requestedLevel");

ALTER TABLE "group_buying_access" ADD CONSTRAINT "group_buying_access_commerceId_fkey" FOREIGN KEY ("commerceId") REFERENCES "commerces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Para no cortar lo que ya funcionaba: quien ya organizó una campaña queda
-- como ORGANIZER y quien ya se comprometió en una, como PARTICIPANT.
INSERT INTO "group_buying_access" ("id", "commerceId", "level", "decisionReason", "decidedAt", "updatedAt")
SELECT gen_random_uuid()::text, c."id", 'ORGANIZER', 'Acceso previo a la restricción por administración', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "commerces" c
WHERE EXISTS (SELECT 1 FROM "group_buying_campaigns" g WHERE g."organizerId" = c."userId");

INSERT INTO "group_buying_access" ("id", "commerceId", "level", "decisionReason", "decidedAt", "updatedAt")
SELECT gen_random_uuid()::text, c."id", 'PARTICIPANT', 'Acceso previo a la restricción por administración', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "commerces" c
WHERE EXISTS (SELECT 1 FROM "group_buying_pledges" p WHERE p."commerceId" = c."id")
  AND NOT EXISTS (SELECT 1 FROM "group_buying_access" a WHERE a."commerceId" = c."id");
