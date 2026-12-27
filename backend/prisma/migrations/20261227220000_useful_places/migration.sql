-- CreateEnum
CREATE TYPE "UsefulPlaceCategory" AS ENUM ('PHARMACY', 'HEALTH', 'EMERGENCY', 'GOVERNMENT', 'UTILITY', 'TRANSPORT', 'BANK', 'OTHER');

-- CreateTable
CREATE TABLE "useful_places" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "UsefulPlaceCategory" NOT NULL,
    "phone" TEXT,
    "whatsapp" TEXT,
    "address" TEXT,
    "area" TEXT,
    "hours" TEXT,
    "notes" TEXT,
    "onDutyUntil" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "useful_places_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "useful_places_isActive_category_idx" ON "useful_places"("isActive", "category");

