import {
  IsString,
  IsOptional,
  IsInt,
  Min,
  Max,
  IsEnum,
  IsEmail,
  IsBoolean,
  IsIn,
  MaxLength,
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CatalogDeliveryType } from '@prisma/client';
import { NoContactInfo } from '../../../../common/validators/no-contact-info.validator';

/**
 * Franjas de retiro: lista cerrada (sin texto libre) para que quien trabaja
 * fuera del pueblo pida ahora y avise cuándo pasa a recoger.
 */
export const CATALOG_PICKUP_WINDOWS = [
  'TODAY_MORNING',
  'TODAY_AFTERNOON',
  'TODAY_EVENING',
  'TOMORROW_MORNING',
  'TOMORROW_AFTERNOON',
] as const;
export type CatalogPickupWindow = (typeof CATALOG_PICKUP_WINDOWS)[number];

export class CreateCatalogOrderItemDto {
  @IsString()
  productId: string;

  @IsInt()
  @Min(1)
  @Max(99)
  quantity: number;
}

export class CreateCatalogOrderDto {
  @IsString()
  commerceId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CreateCatalogOrderItemDto)
  items: CreateCatalogOrderItemDto[];

  @IsEnum(CatalogDeliveryType)
  deliveryType: CatalogDeliveryType;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsString()
  @MaxLength(100)
  buyerName: string;

  @IsString()
  @MaxLength(30)
  buyerPhone: string;

  @IsOptional()
  @IsEmail()
  buyerEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @NoContactInfo()
  notes?: string;

  // Con HOME_DELIVERY: una de CommerceSettings.deliveryZones (obligatoria si el
  // comercio definió zonas). Define el costo de envío.
  @IsOptional()
  @IsString()
  @MaxLength(60)
  deliveryZone?: string;

  // Solo se guarda con deliveryType PICKUP; con otras entregas se ignora.
  @IsOptional()
  @IsIn(CATALOG_PICKUP_WINDOWS)
  pickupWindow?: CatalogPickupWindow;

  // Canjea el premio de la tarjeta de sellos de esta tienda en este pedido.
  @IsOptional()
  @IsBoolean()
  redeemLoyalty?: boolean;
}
