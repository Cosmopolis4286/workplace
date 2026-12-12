import { IsOptional, IsUUID } from 'class-validator';

export class RecordStoreViewDto {
  // Si viene, la visita es de la página de ese producto (y no de la tienda).
  @IsOptional()
  @IsUUID()
  productId?: string;
}
