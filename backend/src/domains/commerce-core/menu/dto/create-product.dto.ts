import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsInt,
  IsUrl,
  IsArray,
  IsEnum,
  IsBoolean,
  IsDateString,
  Min,
  Max,
  MaxLength,
  Matches,
} from 'class-validator';

export enum ProductStatusDto {
  AVAILABLE = 'AVAILABLE',
  OUT_OF_STOCK = 'OUT_OF_STOCK',
  LOW_STOCK = 'LOW_STOCK',
  UNAVAILABLE = 'UNAVAILABLE',
}

export class CreateProductDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsNumber()
  @Min(0)
  price: number;

  // Precio anterior (oferta). null lo quita. Debe ser mayor que `price`.
  @IsOptional()
  @IsNumber()
  @Min(0)
  compareAtPrice?: number | null;

  // Fin de la oferta (obligatorio si hay precio anterior). Al vencer, el precio
  // de venta vuelve al precio anterior. null la quita junto con la oferta.
  @IsOptional()
  @IsDateString()
  offerEndsAt?: string | null;

  // Vence el (AAAA-MM-DD): el lote que vence primero. null lo quita.
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha debe ser AAAA-MM-DD' })
  expiresAt?: string | null;

  // Destacado en la tienda pública (máximo 6 por tienda).
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  cost?: number;

  // Hasta 3 decimales: un producto en kg o litros puede tener 12,5 en stock.
  // Los de «unidad» solo admiten enteros (lo valida el servicio).
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(100_000_000)
  stock?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  minStock?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  maxStock?: number;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsOptional()
  @IsEnum(ProductStatusDto)
  status?: ProductStatusDto;

  @IsOptional()
  @IsUrl()
  image?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  preparationTime?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  calories?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  ingredients?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allergens?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsString()
  brand?: string;

  /** Código de barras (EAN/UPC). Vacío o null lo quita; se valida al guardar. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  gtin?: string | null;

  @IsOptional()
  @IsBoolean()
  forSale?: boolean;

  @IsOptional()
  @IsBoolean()
  bnplEligible?: boolean;

  @IsString()
  @IsNotEmpty()
  categoryId: string;
}
