import {
  IsNotEmpty,
  IsString,
  IsNumber,
  Max,
  IsOptional,
  IsDateString,
  Min,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class CreateReceivableDto {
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
  customerId?: string;

  @IsOptional()
  @IsString()
  orderId?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  // Cliente nuevo de la libreta (sin customerId): se crea con nombre y
  // teléfono para no obligar a ir primero a Clientes.
  @ValidateIf((o) => !o.customerId && o.customerName !== undefined)
  @IsString()
  @MaxLength(120)
  customerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  customerPhone?: string;
}
