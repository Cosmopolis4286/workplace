import {
  IsNotEmpty,
  IsString,
  IsNumber,
  Max,
  IsOptional,
  IsDateString,
  Min,
  MaxLength,
} from 'class-validator';

export class CreatePayableDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  description: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  // Una deuda de 0 no tiene sentido (y rompía el cálculo del saldo).
  @Min(0.01)
  @Max(999999999999)
  amount: number;

  @IsString()
  @MaxLength(10)
  currencyCode: string;

  @IsOptional()
  @IsString()
  supplierId?: string;

  @IsOptional()
  @IsString()
  purchaseId?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;
}
