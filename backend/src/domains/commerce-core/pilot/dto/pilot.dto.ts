import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class SearchGateEventDto {
  @IsIn(['SHOWN', 'CLICKED'])
  kind: 'SHOWN' | 'CLICKED';
}

export class PilotQueryDto {
  /** Localidad (ciudad, municipio o parroquia). Vacío = todas. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  locality?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  weeks?: number;
}

export class UpdatePilotTargetsDto {
  /** Solicitudes por semana que se consideran éxito. null = sin meta. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  requestsPerWeek?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  respondedPct?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  updatedPct?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  contactPct?: number | null;
}
