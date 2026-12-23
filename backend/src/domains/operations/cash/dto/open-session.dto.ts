import {
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class OpenSessionDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999999999999)
  openingAmount: number;

  // Bolívares en el cajón al abrir (opcional).
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999999999999)
  openingAmountVes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
