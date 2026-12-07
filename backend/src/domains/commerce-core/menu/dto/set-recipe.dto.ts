import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class RecipeItemDto {
  @IsUUID()
  ingredientProductId: string;

  // Unidades del insumo (en su unidad de stock) por cada plato vendido.
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  quantity: number;
}

// Reemplaza la receta completa; un array vacío la elimina (el plato vuelve a
// descontar su propio stock).
export class SetRecipeDto {
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => RecipeItemDto)
  items: RecipeItemDto[];
}
