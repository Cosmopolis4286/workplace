-- AlterTable
ALTER TABLE "drivers" ADD COLUMN     "feeSharePercent" INTEGER NOT NULL DEFAULT 100;

-- AlterTable
ALTER TABLE "driver_settlements" ADD COLUMN     "driverEarnings" DECIMAL(20,2) NOT NULL DEFAULT 0,
ADD COLUMN     "feeSharePercent" INTEGER NOT NULL DEFAULT 100,
ADD COLUMN     "netExpected" DECIMAL(20,2) NOT NULL DEFAULT 0;


-- Rendiciones anteriores: sin ganancia del repartidor, lo esperado neto es el efectivo.
UPDATE "driver_settlements" SET "netExpected" = "cashExpected";
