import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CounterSalePayment } from '@prisma/client';

export class CounterSaleItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  /** Producto del catálogo: si viene, la venta descuenta su inventario. */
  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(99999)
  quantity!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999999999)
  unitPrice!: number;
}

export class CreateCounterSaleDto {
  /** UUID generado en el dispositivo: reenviar la misma venta no la duplica. */
  @IsUUID()
  clientId!: string;

  /** Cuándo se hizo la venta (puede ser anterior si se anotó sin señal). */
  @IsOptional()
  @IsDateString()
  soldAt?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CounterSaleItemDto)
  items!: CounterSaleItemDto[];

  @IsEnum(CounterSalePayment)
  paymentMethod!: CounterSalePayment;

  @IsOptional()
  @IsIn(['USD', 'VES'])
  currency?: 'USD' | 'VES';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class ListCounterSalesDto {
  /** Día (YYYY-MM-DD, hora de Caracas). Por defecto, hoy. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Fecha inválida (AAAA-MM-DD)' })
  day?: string;
}
