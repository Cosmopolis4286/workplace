import {
  IsString,
  IsNumber,
  IsOptional,
  IsBoolean,
  IsInt,
  IsDateString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateSupplierQuoteDto {
  @IsString()
  productId: string;

  @IsNumber({ maxDecimalPlaces: 8 })
  @Min(0)
  @Max(999999999999)
  price: number;

  // Código de ExchangeRate, ej. "USD", "VES". Mismo criterio que Purchase.
  @IsString()
  @MaxLength(10)
  currencyCode: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  leadTimeDays?: number;

  @IsOptional()
  @IsBoolean()
  available?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsDateString()
  quotedAt?: string;
}
