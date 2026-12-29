-- CreateEnum
CREATE TYPE "UsefulPlaceReportReason" AS ENUM ('WRONG_PHONE', 'CLOSED', 'WRONG_ADDRESS', 'WRONG_HOURS', 'OTHER');

-- AlterTable
ALTER TABLE "useful_places" ADD COLUMN     "lastVerifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "useful_place_reports" (
    "id" TEXT NOT NULL,
    "placeId" TEXT NOT NULL,
    "reason" "UsefulPlaceReportReason" NOT NULL,
    "comment" TEXT,
    "reporterKey" TEXT NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "useful_place_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "useful_place_reports_placeId_resolvedAt_idx" ON "useful_place_reports"("placeId", "resolvedAt");

-- CreateIndex
CREATE INDEX "useful_place_reports_resolvedAt_idx" ON "useful_place_reports"("resolvedAt");

-- AddForeignKey
ALTER TABLE "useful_place_reports" ADD CONSTRAINT "useful_place_reports_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "useful_places"("id") ON DELETE CASCADE ON UPDATE CASCADE;

