import { UsefulPlaceCategory, UsefulPlaceReportReason } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

// Teléfonos: dígitos, +, espacios, guiones y paréntesis (es lo que se marca).
const PHONE = /^[+\d\s()-]{6,25}$/;
const PHONE_MESSAGE = 'Escribe un teléfono válido, por ejemplo 0287-1234567';

export class CreateUsefulPlaceDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEnum(UsefulPlaceCategory)
  category!: UsefulPlaceCategory;

  @IsOptional()
  @IsString()
  @Matches(PHONE, { message: PHONE_MESSAGE })
  phone?: string | null;

  @IsOptional()
  @IsString()
  @Matches(PHONE, { message: PHONE_MESSAGE })
  whatsapp?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  area?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  hours?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  // Farmacia de turno hasta esta fecha; null la quita del turno.
  @IsOptional()
  @IsDateString()
  onDutyUntil?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;
}

export class UpdateUsefulPlaceDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsEnum(UsefulPlaceCategory)
  category?: UsefulPlaceCategory;

  @IsOptional()
  @IsString()
  @Matches(PHONE, { message: PHONE_MESSAGE })
  phone?: string | null;

  @IsOptional()
  @IsString()
  @Matches(PHONE, { message: PHONE_MESSAGE })
  whatsapp?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  area?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  hours?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  @IsOptional()
  @IsDateString()
  onDutyUntil?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;
}

export class QueryDirectoryDto {
  @IsOptional()
  @IsEnum(UsefulPlaceCategory)
  category?: UsefulPlaceCategory;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  // «1»/«true»: solo lo que está de turno ahora.
  @IsOptional()
  @IsString()
  onDuty?: string;
}

export class ReportUsefulPlaceDto {
  @IsEnum(UsefulPlaceReportReason)
  reason!: UsefulPlaceReportReason;

  // Detalle opcional para el equipo («ahora es 0287-…», «cerró en noviembre»).
  @IsOptional()
  @IsString()
  @MaxLength(200)
  comment?: string;
}

/** Máximo de filas por importación (el directorio entero admite 300). */
export const MAX_IMPORT_ROWS = 200;

export class ImportPlacesDto {
  // Cada fila se valida por separado en el servicio: una fila mala no tumba
  // las demás, y se le dice al equipo cuál falló y por qué.
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_IMPORT_ROWS)
  rows!: unknown[];
}
