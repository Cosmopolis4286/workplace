import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { PromoterStatus } from '@prisma/client';

export class AppointPromoterDto {
  @IsUUID()
  userId!: string;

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
