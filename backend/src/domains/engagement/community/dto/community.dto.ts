import { CommunityPostType } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreatePostDto {
  @IsEnum(CommunityPostType)
  type: CommunityPostType;

  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  title: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  body?: string;

  // Solo se guarda en «Vendo».
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  priceUsd?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  municipality?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  parish?: string;

  @IsOptional()
  @IsBoolean()
  allowWhatsapp?: boolean;

  // URLs devueltas por POST /community/photos (se vuelven a validar en el servicio).
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsString({ each: true })
  @Matches(/^\/uploads\/community\/[A-Za-z0-9][A-Za-z0-9._-]*$/, {
    each: true,
    message: 'Foto no válida',
  })
  photos?: string[];
}

export class CommentDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  body: string;
}

export const REPORT_REASONS = [
  'POLITICS_RELIGION',
  'SCAM',
  'OFFENSIVE',
  'SPAM',
  'OTHER',
] as const;

export class ReportDto {
  @IsOptional()
  @IsUUID()
  postId?: string;

  @IsOptional()
  @IsUUID()
  commentId?: string;

  @IsIn(REPORT_REASONS as unknown as string[])
  reason: (typeof REPORT_REASONS)[number];
}

export class ModerateDto {
  @IsIn(['APPROVE', 'REMOVE'])
  action: 'APPROVE' | 'REMOVE';

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class HelpfulDto {
  @IsBoolean()
  helpful: boolean;
}

export class AddCaptainDto {
  @Transform(trim)
  @IsEmail()
  email: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  municipality: string;

  // Vacío = todo el municipio.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  parish?: string;
}

export class CommunityAlertDto {
  /** Lo que quiere que le avisen: «gas», «plomero», «bicicleta». */
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  query: string;

  /** Zona de la alerta (el municipio que está viendo). */
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  municipality: string;

  /** Parroquia (opcional): vacío o ausente = todo el municipio. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  parish?: string;
}

export class ResolveDto {
  /** Respuestas que le ayudaron: quedan como «me ayudó» y sus autores reciben las gracias. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUUID('all', { each: true })
  thanksCommentIds?: string[];
}

export class InterestDto {
  @IsBoolean()
  on: boolean;
}
