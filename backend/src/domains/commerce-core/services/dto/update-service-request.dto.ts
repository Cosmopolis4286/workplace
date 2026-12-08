import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsPositive,
  IsOptional,
  IsString,
  MaxLength,
  Max,
} from 'class-validator';
import { ServiceRequestStatus } from '@prisma/client';
import { NoContactInfo } from '../../../../common/validators/no-contact-info.validator';

export class UpdateServiceRequestDto {
  @IsOptional()
  @IsEnum(ServiceRequestStatus, { message: 'Estado inválido' })
  status?: ServiceRequestStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @NoContactInfo()
  providerNotes?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive({ message: 'El precio debe ser mayor a cero' })
  @Max(1_000_000)
  price?: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  priceUnit?: string;

  @IsOptional()
  @IsDateString()
  estimatedStartAt?: string;

  @IsOptional()
  @IsDateString()
  estimatedCompletionAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  @NoContactInfo()
  statusReason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  @NoContactInfo()
  etaReason?: string;
}
