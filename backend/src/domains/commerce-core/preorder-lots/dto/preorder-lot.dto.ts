import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  MinLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  ColdChainStage,
  PreorderClaimReason,
  PreorderPresentation,
} from '@prisma/client';

export class LotProductDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsEnum(PreorderPresentation)
  presentation?: PreorderPresentation;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000)
  pricePerKg: number;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  currencyCode?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.1)
  @Max(10_000)
  minOrderKg?: number;
}

export class CreateLotDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  origin: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  pickupPoint?: string;

  @IsDateString()
  cutoffAt: string;

  @IsDateString()
  deliveryAt: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(1)
  @Max(1_000_000)
  minKg: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(1)
  @Max(1_000_000)
  maxKg?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  depositPct?: number;

  @IsOptional()
  @IsBoolean()
  requiresColdChain?: boolean;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(-40)
  @Max(30)
  maxTempC?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LotProductDto)
  products: LotProductDto[];
}

export class OrderItemDto {
  @IsUUID()
  productId: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.1)
  @Max(100_000)
  kg: number;
}

export class ReserveDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class GuestReserveDto extends ReserveDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @IsString()
  @MinLength(7)
  @MaxLength(25)
  phone: string;
}

export class AdjustOrderDto {
  // Kilos finales por producto; lo que no se menciona queda como se reservó.
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];
}

export class CancelLotDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  reason: string;
}

export class DepositDto {
  @IsBoolean()
  confirmed: boolean;
}

export class ReadingDto {
  @IsEnum(ColdChainStage)
  stage: ColdChainStage;

  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(-60)
  @Max(60)
  tempC: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  photoUrl?: string;
}

export class CreateClaimDto {
  @IsEnum(PreorderClaimReason)
  reason: PreorderClaimReason;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  photoUrl?: string;
}

export class ResolveClaimDto {
  @IsBoolean()
  accepted: boolean;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  resolution: string;
}
