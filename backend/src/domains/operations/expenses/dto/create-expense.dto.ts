import {
  IsString,
  IsNumber,
  IsDateString,
  IsEnum,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import {
  ExpenseType,
  ExpenseStatus,
  ExpensePaymentMethod,
  ExpenseRecurrence,
} from '@prisma/client';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateExpenseDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  description: string;

  // Decimal(20,2): sin tope un monto enorme rompía el INSERT con un 500.
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999999999999)
  amount: number;

  @IsDateString()
  date: string;

  @IsOptional()
  @IsEnum(ExpenseType)
  type?: ExpenseType;

  @IsOptional()
  @IsEnum(ExpenseStatus)
  status?: ExpenseStatus;

  @IsOptional()
  @IsEnum(ExpensePaymentMethod)
  paymentMethod?: ExpensePaymentMethod;

  // Gasto que se repite: al llegar su fecha se crea el siguiente solo.
  @IsOptional()
  @IsEnum(ExpenseRecurrence)
  recurrence?: ExpenseRecurrence;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  supplier?: string;

  // Número de recibo/factura escrito a mano. Las rutas de fotos las fija solo
  // el endpoint de subida: aceptarlas aquí permitiría apuntar al recibo de
  // otro comercio.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  @Matches(/^(?!private-expense-receipts\/|\/uploads\/)/, {
    message: 'receipt no puede ser una ruta de archivo',
  })
  receipt?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;
}
