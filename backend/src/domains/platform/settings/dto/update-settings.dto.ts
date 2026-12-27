import {
  IsEmail,
  IsEnum,
  Matches,
  MinLength,
  ValidateIf,
  IsString,
  IsNumber,
  IsInt,
  IsBoolean,
  IsOptional,
  IsObject,
  IsArray,
  ValidateNested,
  MaxLength,
  Min,
  Max,
  ArrayMaxSize,
  IsIn,
  IsDateString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { NoContactInfo } from '../../../../common/validators/no-contact-info.validator';
import { CommerceSector } from '@prisma/client';
import {
  MAX_ANNOUNCEMENT_LENGTH,
  STORE_BRAND_COLORS,
  STORE_CATALOG_GROUPINGS,
  STORE_CATALOG_LAYOUTS,
} from '../../../../common/utils/store-theme.util';

// Valores libres de escribir ("@tienda", un número, una URL); el servicio los
// normaliza a una URL https de cada red o rechaza el dato (ver social-links.util).
export class SocialLinksDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  instagram?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  facebook?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  whatsapp?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  tiktok?: string;
}

export class UpdateCommerceInfoDto {
  // Mostrar teléfono, correo y WhatsApp en la página pública de la tienda.
  @IsOptional()
  @IsBoolean()
  showPublicContact?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  type?: string;

  // Ramo del negocio: decide en qué grupo aparece la tienda en /search.
  @IsOptional()
  @IsEnum(CommerceSector, { message: 'Elige un ramo de la lista' })
  sector?: CommerceSector;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string;

  // Cadena vacía = borrar el dato.
  @IsOptional()
  @ValidateIf((_, v) => v !== '' && v != null)
  @Matches(/^\+?[\d\s().-]{6,25}$/, { message: 'El teléfono no es válido' })
  phone?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== '' && v != null)
  @IsEmail({}, { message: 'El correo no es válido' })
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  schedule?: string;

  // Estructura validada a mano en normalizeBusinessHours (franjas/zonas).
  @IsOptional()
  @IsObject()
  businessHours?: Record<string, unknown> | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  state?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  municipality?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  parish?: string;

  // Texto libre para la página pública de la tienda (/loja/:slug).
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  // Permite al dueño ocultar la tienda pública sin borrar el slug ni
  // desactivar el comercio en sí (sigue operando en el dashboard/catálogo
  // interno, solo /loja/:slug deja de mostrarla a no-dueños).
  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  // Estructura libre (no se valida cada red por separado) para no acoplar
  // el DTO a qué redes soporta la UI hoy — ver Commerce.socialLinks (Json).
  // @ValidateNested+@Type es obligatorio bajo whitelist:true (main.ts): sin
  // esto, class-validator no desciende al objeto anidado y todas sus
  // propiedades se descartan silenciosamente antes de llegar a Prisma.
  @IsOptional()
  @ValidateNested()
  @Type(() => SocialLinksDto)
  socialLinks?: SocialLinksDto;

  // ─── Personalización de la tienda pública ──────────────────────────────────
  // null quita el valor (vuelve al aspecto por defecto).
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsIn([...STORE_BRAND_COLORS])
  brandColor?: string | null;

  // Aviso corto arriba de la tienda; vacío o null lo quita.
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(MAX_ANNOUNCEMENT_LENGTH)
  announcement?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsDateString()
  announcementEndsAt?: string | null;

  @IsOptional()
  @IsIn([...STORE_CATALOG_LAYOUTS])
  catalogLayout?: string;

  @IsOptional()
  @IsIn([...STORE_CATALOG_GROUPINGS])
  catalogGrouping?: string;
}

// Contenido del perfil público profesional (/pro/:slug) — mismo patrón que
// UpdateCommerceInfoDto.description/socialLinks, campo propio porque
// FreelancerSettings no comparte el resto de columnas de Commerce
// (nombre/dirección/horario no aplican a un profesional independiente).
export class UpdateFreelancerProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => SocialLinksDto)
  socialLinks?: SocialLinksDto;
}

// Compartido por COMMERCE y FREELANCER en el mismo endpoint (PATCH /settings/payment).
// Un tipo unión de dos clases no es viable aquí: con emitDecoratorMetadata,
// TypeScript emite el metatype de un parámetro `A | B` como Object genérico,
// y el ValidationPipe de Nest (whitelist+forbidNonWhitelisted) omite la
// validación por completo cuando no reconoce una clase concreta. Por eso
// todos los campos son opcionales y conviven en un solo DTO: tax/suggestedTip/
// paymentMethods no aplican a FREELANCER, currency aplica a ambos.
export class UpdatePaymentSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(8)
  currency?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  tax?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  suggestedTip?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  paymentMethods?: string[];
}

export class UpdateOperationSettingsDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(600)
  avgPrepTime?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(600)
  avgDeliveryTime?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  deliveryFee?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  freeDeliveryMinimum?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @ValidateNested({ each: true })
  @Type(() => DeliveryZoneDto)
  deliveryZones?: DeliveryZoneDto[];

  @IsOptional()
  @IsBoolean()
  pickupEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  platformDelivery?: boolean;

  // Tarjeta de sellos (fidelidad): cuántos pedidos completados dan el premio.
  @IsOptional()
  @IsBoolean()
  loyaltyEnabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(3)
  @Max(30)
  loyaltyStampsRequired?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  @NoContactInfo()
  loyaltyReward?: string;
}

export class DeliveryZoneDto {
  @IsString()
  @MaxLength(60)
  name: string;

  @IsNumber()
  @Min(0)
  @Max(10000)
  fee: number;
}

// Price Guard (Business Shield, ver WORKPLACE_VISION.md sección 6) — margen
// objetivo/mínimo por defecto para todos los productos del comercio.
export class UpdatePriceGuardSettingsDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  targetMarginPct?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  minMarginPct?: number;
}

// Compartido por COMMERCE y FREELANCER (ver nota en UpdatePaymentSettingsDto
// sobre por qué es un solo DTO con campos opcionales de ambos roles).
export class UpdateNotificationSettingsDto {
  @IsOptional()
  @IsBoolean()
  notifyNewOrders?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyLowStock?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyDailyReports?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyCustomerReviews?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyNewRequests?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyRequestUpdates?: boolean;
}

export class UpdateModuleSettingsDto {
  @IsArray()
  @IsString({ each: true })
  disabledModules: string[];
}

// Nombre público del negocio (COMMERCE) o del profesional (FREELANCER) —
// mismo endpoint para ambos, ver SettingsService.updateBusinessName.
export class UpdateBusinessNameDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  // Ramo del negocio (comida, bodega, ferretería…); lo ignora una cuenta
  // profesional, que no tiene tienda.
  @IsOptional()
  @IsEnum(CommerceSector, { message: 'Elige un ramo de la lista' })
  sector?: CommerceSector;
}

// Ubicación base fijada en el selector de mapa (COMMERCE o FREELANCER) —
// mismo endpoint para ambos, ver SettingsService.updateLocation. Usada por
// MatchingService para el componente de distancia.
export class UpdateLocationDto {
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude: number;
}
