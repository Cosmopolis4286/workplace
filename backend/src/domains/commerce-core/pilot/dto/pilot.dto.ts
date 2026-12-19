import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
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
