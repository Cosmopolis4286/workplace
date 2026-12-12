-- Precio anterior de un producto (oferta): solo informativo, el cobro usa "price".
ALTER TABLE "products" ADD COLUMN "compareAtPrice" DECIMAL(20,2);
