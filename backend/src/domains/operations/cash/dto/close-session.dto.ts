import {
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CloseSessionDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999999999999)
  countedAmount: number;

  // Bolívares contados en el cajón; si se omite, no se arquea el efectivo en Bs.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999999999999)
  countedAmountVes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  closingNotes?: string;
}
