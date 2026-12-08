import { IsInt, IsNumber, Min, Max } from 'class-validator';

// Un escalón de precio por volumen total acumulado en la campaña.
export class PriceTierDto {
  @IsInt()
  @Min(1)
  @Max(1000000)
  minQuantity: number;

  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  @Max(1000000)
  unitPrice: number;
}
