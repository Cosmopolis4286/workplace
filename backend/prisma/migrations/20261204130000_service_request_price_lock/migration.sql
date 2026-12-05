-- AlterTable
ALTER TABLE "service_requests" ADD COLUMN     "priceQuotedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "service_request_price_history" (
    "id" TEXT NOT NULL,
    "serviceRequestId" TEXT NOT NULL,
    "previousPrice" DECIMAL(20,2),
    "newPrice" DECIMAL(20,2) NOT NULL,
    "changedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_request_price_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "service_request_price_history_serviceRequestId_createdAt_idx" ON "service_request_price_history"("serviceRequestId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "service_request_price_history" ADD CONSTRAINT "service_request_price_history_serviceRequestId_fkey" FOREIGN KEY ("serviceRequestId") REFERENCES "service_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Las solicitudes que ya estaban aceptadas o más avanzadas tienen el precio
-- acordado: se marcan para que desde ya solo cambie por una propuesta.
UPDATE "service_requests"
SET "priceQuotedAt" = COALESCE("statusUpdatedAt", "createdAt")
WHERE "price" IS NOT NULL
  AND "status" NOT IN ('PENDING', 'SEEN', 'REJECTED', 'CANCELLED');
