import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { GroupBuyingAccessLevel } from '@prisma/client';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Solicitud del comercio: solo puede pedir PARTICIPANT u ORGANIZER.
export class RequestAccessDto {
  @IsEnum(GroupBuyingAccessLevel)
  level: GroupBuyingAccessLevel;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}

// Decisión de la administración sobre un comercio (aprobar, cambiar nivel o
// revocar con NONE). El motivo es obligatorio y queda auditado.
export class SetAccessDto {
  @IsEnum(GroupBuyingAccessLevel)
  level: GroupBuyingAccessLevel;

  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason: string;
}

export class SetModuleDto {
  @IsBoolean()
  enabled: boolean;

  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason: string;
}

export class AdminCancelCampaignDto {
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason: string;
}
