import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { CommerceSector } from '@prisma/client';

export enum CatalogSortBy {
  RELEVANCE = 'relevance',
  PRICE_ASC = 'price_asc',
  PRICE_DESC = 'price_desc',
  NAME = 'name',
  RATING_DESC = 'rating_desc',
  BEST_SELLER = 'best_seller',
  NEWEST = 'newest',
  /** Orden elegido por el dueño en su menú (categoría y luego posición). */
  MANUAL = 'manual',
  /** Menor tiempo estimado (preparación + entrega). */
  FASTEST = 'fastest',
  /** Tienda más cercana al comprador (necesita su ubicación guardada). */
  NEAREST = 'nearest',
}

/** Tipo de compra: comida preparada (con tiempo de preparación) o mercado/despensa. */
export enum CatalogKind {
  PREPARED = 'prepared',
  GROCERY = 'grocery',
}

export class QueryCatalogDto {
  @IsOptional()
  @IsEnum(CatalogKind)
  kind?: CatalogKind;

  // Ramo del comercio (comida, bodega, ferretería…): agrupa las tiendas en /search.
  @IsOptional()
  @IsEnum(CommerceSector)
  sector?: CommerceSector;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  categoryName?: string;

  @IsOptional()
  @IsString()
  commerceId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  priceMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  priceMax?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(40)
  limit?: number = 20;

  @IsOptional()
  @IsEnum(CatalogSortBy)
  sort?: CatalogSortBy = CatalogSortBy.RELEVANCE;

  /** Solo productos de tiendas abiertas ahora (con horario estructurado). */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  openNow?: boolean;

  /** Solo los productos que el dueño destacó en su tienda. */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  featured?: boolean;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  city?: string;

  /** Municipio venezolano; permite acotar resultados antes de ampliar al estado. */
  @IsOptional()
  @IsString()
  municipality?: string;

  /** Parroquia; filtro más preciso para el directorio económico local. */
  @IsOptional()
  @IsString()
  parish?: string;
}
