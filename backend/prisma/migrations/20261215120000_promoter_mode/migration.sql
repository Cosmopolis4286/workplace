-- Modo promotor: personas de confianza que ayudan a comercios locales con
-- consentimiento del dueño y acciones auditadas.
CREATE TYPE "PromoterStatus" AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE "PromoterLinkStatus" AS ENUM ('PENDING', 'ACTIVE', 'REVOKED');
CREATE TYPE "PromoterConsentMethod" AS ENUM ('PHONE_CODE', 'IN_APP');

ALTER TABLE "users" ADD COLUMN "pendingClaim" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "commerces" ADD COLUMN "createdByPromoterId" TEXT;

CREATE TABLE "promoter_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "locality" TEXT NOT NULL,
    "status" "PromoterStatus" NOT NULL DEFAULT 'ACTIVE',
    "appointedById" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "promoter_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "promoter_links" (
    "id" TEXT NOT NULL,
    "promoterId" TEXT NOT NULL,
    "commerceId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "status" "PromoterLinkStatus" NOT NULL DEFAULT 'PENDING',
    "consentMethod" "PromoterConsentMethod",
    "codeHash" TEXT,
    "codeExpiresAt" TIMESTAMP(3),
    "codeAttempts" INTEGER NOT NULL DEFAULT 0,
    "consentedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,
    "revokeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "promoter_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "promoter_profiles_userId_key" ON "promoter_profiles"("userId");
CREATE INDEX "promoter_profiles_status_idx" ON "promoter_profiles"("status");
CREATE INDEX "promoter_links_promoterId_status_idx" ON "promoter_links"("promoterId", "status");
CREATE INDEX "promoter_links_commerceId_status_idx" ON "promoter_links"("commerceId", "status");
CREATE INDEX "promoter_links_ownerId_status_idx" ON "promoter_links"("ownerId", "status");
CREATE INDEX "commerces_createdByPromoterId_idx" ON "commerces"("createdByPromoterId");

ALTER TABLE "promoter_profiles" ADD CONSTRAINT "promoter_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "promoter_links" ADD CONSTRAINT "promoter_links_promoterId_fkey" FOREIGN KEY ("promoterId") REFERENCES "promoter_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "promoter_links" ADD CONSTRAINT "promoter_links_commerceId_fkey" FOREIGN KEY ("commerceId") REFERENCES "commerces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "promoter_links" ADD CONSTRAINT "promoter_links_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "commerces" ADD CONSTRAINT "commerces_createdByPromoterId_fkey" FOREIGN KEY ("createdByPromoterId") REFERENCES "promoter_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
