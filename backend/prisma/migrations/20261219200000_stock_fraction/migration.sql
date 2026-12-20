-- Parte ya vendida de la unidad que se está consumiendo (ventas por kilo o
-- fracción). El stock sigue siendo entero; el disponible real es stock - stockFraction.
ALTER TABLE "products" ADD COLUMN "stockFraction" DECIMAL(4,3) NOT NULL DEFAULT 0;
