import {
  Equals,
  IsEmail,
  IsEnum,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CommerceSector, PromoterStatus } from '@prisma/client';

export class AppointPromoterDto {
  /** La persona se designa por su correo (más fácil para un admin que un id). */
  @IsEmail({}, { message: 'Correo electrónico inválido' })
  email!: string;

  @IsString()
  @Length(2, 80)
  locality!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class SetPromoterStatusDto {
  @IsEnum(PromoterStatus)
  status!: PromoterStatus;
}

/** Alta de un comercio cuyo dueño aún no tiene cuenta. */
export class CreatePromoterCommerceDto {
  @IsString()
  @Length(2, 80)
  businessName!: string;

  // Ramo del negocio; sin él queda en «Otros» hasta que el dueño lo elija.
  @IsOptional()
  @IsEnum(CommerceSector, { message: 'Elige un ramo de la lista' })
  sector?: CommerceSector;

  @IsString()
  @Length(2, 60)
  ownerFirstName!: string;

  @IsString()
  @Length(1, 60)
  ownerLastName!: string;

  @IsString()
  @Length(7, 20)
  ownerPhone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  municipality?: string;
}

/** Vincular un comercio que ya existe (por su slug público o teléfono del dueño). */
export class RequestPromoterLinkDto {
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]{3,60}$/)
  slug?: string;

  @IsOptional()
  @IsString()
  @Length(7, 20)
  ownerPhone?: string;
}

export class ConfirmPromoterLinkDto {
  @Matches(/^\d{6}$/, { message: 'El código debe tener 6 dígitos' })
  code!: string;
}

export class RevokePromoterLinkDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class ClaimRequestDto {
  @IsString()
  @Length(7, 20)
  phone!: string;
}

export class ClaimCompleteDto {
  @IsString()
  @Length(7, 20)
  phone!: string;

  @Matches(/^\d{6}$/, { message: 'El código debe tener 6 dígitos' })
  code!: string;

  @IsEmail({}, { message: 'Correo electrónico inválido' })
  email!: string;

  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @Matches(/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'La contraseña debe incluir mayúsculas, minúsculas y números',
  })
  password!: string;

  @Equals(true, {
    message:
      'Debes aceptar los Términos y Condiciones y la Política de Privacidad',
  })
  acceptTerms!: boolean;
}

export class AdminActivityQueryDto {
  @IsOptional()
  @IsUUID()
  promoterId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  locality?: string;

  @IsOptional()
  @IsNumberString()
  page?: string;
}
