-- AlterTable
ALTER TABLE "deliveries" ADD COLUMN     "lateAlertSentAt" TIMESTAMP(3),
ADD COLUMN     "unassignedAlertSentAt" TIMESTAMP(3);

