-- El índice único (name, isGlobal) también aplicaba a las categorías propias
-- de cada comercio (isGlobal = false): si un comercio tenía "Bebidas", ningún
-- otro podía crear la suya. La unicidad por comercio ya la da
-- (name, commerceId); aquí solo se mantiene "un nombre por categoría global".
DROP INDEX IF EXISTS "categories_name_isGlobal_key";
CREATE UNIQUE INDEX "categories_global_name_key" ON "categories"("name") WHERE "isGlobal" = true;
