import {
  IsOptional,
  IsString,
  IsNumberString,
  IsEnum,
  IsIn,
  MaxLength,
} from 'class-validator';
import { ServiceStatus } from '@prisma/client';

export { ServiceStatus };

export enum ServiceSortBy {
  RELEVANCE = 'relevance',
  PRICE_ASC = 'price_asc',
  PRICE_DESC = 'price_desc',
  NAME = 'name',
  NEWEST = 'newest',
  RATING = 'rating',
}

export class QueryServicesDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsNumberString()
  priceMax?: string;

  @IsOptional()
  @IsNumberString()
  priceMin?: string;

  // Modalidad que el cliente necesita: los servicios «Cualquiera» siempre aplican.
  @IsOptional()
  @IsIn(['IN_PERSON', 'REMOTE'])
  modality?: 'IN_PERSON' | 'REMOTE';

  // Calificación mínima del prestador (1–5).
  @IsOptional()
  @IsIn(['1', '2', '3', '4', '4.5'])
  minRating?: string;

  @IsOptional()
  @IsEnum(ServiceStatus)
  status?: ServiceStatus;

  @IsOptional()
  @IsEnum(ServiceSortBy)
  sort?: ServiceSortBy = ServiceSortBy.RELEVANCE;

  @IsOptional()
  @IsNumberString()
  page?: string;

  @IsOptional()
  @IsNumberString()
  limit?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  municipality?: string;

  @IsOptional()
  @IsString()
  parish?: string;
}
