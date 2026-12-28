-- AlterTable
ALTER TABLE "wanted_responses" ADD COLUMN     "providerId" TEXT,
ADD COLUMN     "serviceId" TEXT,
ALTER COLUMN "commerceId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "wanted_responses_providerId_idx" ON "wanted_responses"("providerId");

-- CreateIndex
CREATE INDEX "wanted_responses_serviceId_idx" ON "wanted_responses"("serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "wanted_responses_postId_providerId_key" ON "wanted_responses"("postId", "providerId");

-- AddForeignKey
ALTER TABLE "wanted_responses" ADD CONSTRAINT "wanted_responses_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wanted_responses" ADD CONSTRAINT "wanted_responses_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Toda respuesta es de un comercio o de un prestador (nunca de ninguno).
ALTER TABLE "wanted_responses" ADD CONSTRAINT "wanted_responses_responder_check" CHECK ("commerceId" IS NOT NULL OR "providerId" IS NOT NULL);
