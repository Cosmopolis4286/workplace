import {
  IsBoolean,
  IsInt,
  IsUUID,
  IsString,
  IsNumber,
  Max,
  MaxLength,
  IsOptional,
  IsDateString,
  Min,
} from 'class-validator';

export class CreatePurchaseDto {
  @IsUUID()
  productId: string;

  @IsOptional()
  @IsUUID()
  supplierId?: string;

  // Entero: el stock es entero (con decimales la base rechazaba la compra).
  @IsInt()
  @Min(1)
  @Max(1000000)
  quantity: number;

  @IsNumber({ maxDecimalPlaces: 8 })
  @Min(0)
  @Max(999999999999)
  unitCost: number;

  // Código de ExchangeRate, ej. "USD", "VES". Si es la moneda base (USD) no
  // requiere que exista una fila en ExchangeRate.
  @IsString()
  @MaxLength(10)
  currencyCode: string;

  @IsOptional()
  @IsDateString()
  purchasedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  // Si es true, el costo del producto (Product.cost, en USD) se actualiza al
  // costo unitario de esta compra.
  @IsOptional()
  @IsBoolean()
  updateProductCost?: boolean;
}
