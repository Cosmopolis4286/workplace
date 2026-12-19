-- Pedir ahora y recoger al volver: franja de retiro elegida por el comprador.
ALTER TABLE "catalog_orders" ADD COLUMN "pickupWindow" TEXT;
