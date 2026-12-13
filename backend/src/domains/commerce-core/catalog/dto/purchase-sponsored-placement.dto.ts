import { IsInt, IsString, IsUUID, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class PurchaseSponsoredPlacementDto {
  @IsString()
  @IsUUID()
  productId!: string;

  /** Duración en días; el servicio valida que sea una de las opciones. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  days!: number;
}
