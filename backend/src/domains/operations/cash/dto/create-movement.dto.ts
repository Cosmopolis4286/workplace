import {
  IsEnum,
  IsIn,
  IsOptional,
  IsNotEmpty,
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { CashMovementType } from '@prisma/client';

export class CreateMovementDto {
  @IsEnum(CashMovementType)
  type: CashMovementType;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999999999999)
  amount: number;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  reason: string;

  // Moneda del efectivo: USD (por defecto) o VES. Cada una se arquea aparte.
  @IsOptional()
  @IsIn(['USD', 'VES'])
  currency?: 'USD' | 'VES';
}
