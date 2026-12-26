import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsInt,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DriverStatus, VehicleType } from '@prisma/client';

export class CreateDriverDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsEnum(VehicleType)
  vehicleType?: VehicleType;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  vehiclePlate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  vehicleModel?: string;

  @IsOptional()
  @IsEnum(DriverStatus)
  status?: DriverStatus;

  // % del envío que cobra el cliente y se queda el repartidor (0–100).
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  feeSharePercent?: number;
}
