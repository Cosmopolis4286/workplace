import {
  IsString,
  IsOptional,
  IsNumber,
  IsDateString,
  IsEmail,
  IsEnum,
  IsArray,
  ArrayMaxSize,
  ValidateNested,
  Matches,
  MinLength,
  MaxLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CreateServiceRequestItemDto } from './create-service-request-item.dto';
import { isTodayOrFutureInCaracas } from '../../../../common/utils/caracas-date.util';
import { NoContactInfo } from '../../../../common/validators/no-contact-info.validator';

@ValidatorConstraint({ name: 'isFutureDate' })
export class IsFutureDateConstraint implements ValidatorConstraintInterface {
  validate(value: string) {
    if (!value) return false;
    // "Hoy" según el calendario de Caracas, no el del servidor (UTC): de
    // 8 p. m. a medianoche en Venezuela ya es "mañana" para el servidor.
    return isTodayOrFutureInCaracas(value);
  }
  defaultMessage() {
    return 'La fecha preferida no puede ser en el pasado';
  }
}

export enum ServiceRequestModality {
  IN_PERSON = 'IN_PERSON',
  REMOTE = 'REMOTE',
  ANY = 'ANY',
}

export class CreateServiceRequestDto {
  @IsString()
  @MaxLength(150)
  serviceId: string;

  @IsString()
  @MaxLength(150)
  serviceName: string;

  @IsString()
  @MaxLength(150)
  providerId: string;

  @IsString()
  @MaxLength(150)
  providerName: string;

  @IsEnum(ServiceRequestModality)
  @IsOptional()
  modality?: ServiceRequestModality;

  @IsDateString()
  @Validate(IsFutureDateConstraint)
  preferredDate: string;

  @IsString()
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'La hora preferida debe tener formato HH:mm',
  })
  preferredTime?: string;

  @IsString()
  @IsOptional()
  @MinLength(5, { message: 'La dirección debe tener al menos 5 caracteres' })
  @MaxLength(200, { message: 'La dirección no puede superar 200 caracteres' })
  address?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100, { message: 'La ciudad no puede superar 100 caracteres' })
  city?: string;

  @IsString()
  @MinLength(3, { message: 'El nombre debe tener al menos 3 caracteres' })
  @MaxLength(100, { message: 'El nombre no puede superar 100 caracteres' })
  clientName: string;

  @IsString()
  @Matches(/^[+]?[\d\s()-]{7,20}$/, { message: 'Ingresa un teléfono válido' })
  clientPhone: string;

  @IsEmail({}, { message: 'Ingresa un correo válido' })
  @IsOptional()
  @MaxLength(150)
  clientEmail?: string;

  @IsString()
  @IsOptional()
  @MaxLength(600, { message: 'La descripción no puede superar 600 caracteres' })
  @NoContactInfo()
  description?: string;

  @IsNumber()
  @IsOptional()
  price?: number;

  @IsString()
  @IsOptional()
  @MaxLength(50)
  priceUnit?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CreateServiceRequestItemDto)
  items?: CreateServiceRequestItemDto[];
}
