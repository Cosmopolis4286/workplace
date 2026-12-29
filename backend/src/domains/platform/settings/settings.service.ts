import { Inject, Injectable, BadRequestException } from '@nestjs/common';
import { assertBusinessText } from '../../../common/utils/business-text.util';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import { userFindByIdCacheKey } from '../../../common/utils/cache-keys.util';
import {
  PlanLimitsFacade,
  PLAN_LIMITS_FACADE,
} from '../../money/plans/plan-limits.facade';
import { AccountTypeResolver } from '../../../common/account-type/account-type.resolver';
import { CapabilitiesService } from '../../../common/capabilities/capabilities.service';
import { normalizeBusinessHours } from '../../../common/utils/business-hours.util';
import { normalizeSocialLinks } from '../../../common/utils/social-links.util';
import { CommerceSettingsStrategy } from './strategies/commerce-settings.strategy';
import { FreelancerSettingsStrategy } from './strategies/freelancer-settings.strategy';
import { SettingsAccountStrategy } from './strategies/settings-account.strategy.interface';
import {
  UpdateCommerceInfoDto,
  UpdatePaymentSettingsDto,
  UpdateOperationSettingsDto,
  UpdateNotificationSettingsDto,
  UpdateModuleSettingsDto,
  UpdateBusinessNameDto,
  UpdatePriceGuardSettingsDto,
  UpdateLocationDto,
  UpdateFreelancerProfileDto,
} from './dto/update-settings.dto';

/**
 * Orquestador delgado: delega a CommerceSettingsStrategy o
 * FreelancerSettingsStrategy según si el usuario TIENE Commerce. Antes de
 * este Strategy pattern, este servicio tenía 6 métodos con
 * `if (role === 'FREELANCER')` inline repetido en cada uno.
 *
 * `updateCommerceInfo`/`updateOperationSettings`/`updatePriceGuardSettings`
 * no forman parte del Strategy: operan sobre el Commerce del usuario
 * directo vía `commerceStrategy.getCommerce()`. La restricción de acceso
 * vive en CapabilityGuard (@RequireCapability('HAS_COMMERCE') en
 * SettingsController) — un PROFESSIONAL que vende producto también tiene
 * Commerce ("opción 2"), así que el criterio es "tiene Commerce", no el tipo
 * de cuenta. Este service no valida nada de eso él mismo.
 *
 * resolveStrategy() usaba AccountTypeResolver (COMMERCE/FREELANCER
 * colapsado) hasta que se detectó el mismo hueco que ya se había corregido
 * en menu/orders/customers/delivery: un PROFESSIONAL con Commerce ("opción
 * 2", ej. categoría "Comida") resolvía accountType=FREELANCER (sin perfil
 * BUSINESS) y caía en FreelancerSettingsStrategy — su GET /settings nunca
 * incluía CommerceSettings (operaciones/price guard), aunque esos datos
 * existieran en la DB y updateOperationSettings/updatePriceGuardSettings ya
 * escribieran ahí correctamente. Ahora usa HAS_COMMERCE (CapabilitiesService,
 * mismo criterio que ModuleAccessGuard) — "tiene Commerce" en vez de "accountType".
 */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(PLAN_LIMITS_FACADE)
    private readonly planLimitsService: PlanLimitsFacade,
    private readonly accountTypeResolver: AccountTypeResolver,
    private readonly capabilities: CapabilitiesService,
    private readonly commerceStrategy: CommerceSettingsStrategy,
    private readonly freelancerStrategy: FreelancerSettingsStrategy
  ) {}

  private async resolveStrategy(
    userId: string
  ): Promise<SettingsAccountStrategy> {
    const hasCommerce = await this.capabilities.has(userId, 'HAS_COMMERCE');
    return hasCommerce ? this.commerceStrategy : this.freelancerStrategy;
  }

  // ─── GET all settings ───────────────────────────────────────────────────────

  // Un PROFESIONAL híbrido ("opción 2": tiene Commerce Y perfil profesional
  // activo, ej. categoría "Comida") gestiona AMBOS desde la misma pantalla
  // de Configuración — vende del catálogo de precio fijo y también cotiza
  // trabajos a medida. resolveStrategy() solo elige una forma para
  // `settings` (CommerceSettings), así que acá se agrega `freelancerSettings`
  // aparte cuando también tiene HAS_PROFESSIONAL_PROFILE, en vez de obligar
  // al frontend a adivinar qué forma tiene `settings` con un solo booleano.
  async getSettings(userId: string) {
    const capabilities = await this.capabilities.resolve(userId);
    const strategy = capabilities.HAS_COMMERCE
      ? this.commerceStrategy
      : this.freelancerStrategy;
    const result = await strategy.getSettings(userId);

    if (capabilities.HAS_COMMERCE && capabilities.HAS_PROFESSIONAL_PROFILE) {
      const { settings: freelancerSettings } =
        await this.freelancerStrategy.getSettings(userId);
      return { ...result, freelancerSettings };
    }

    return result;
  }

  // ─── Commerce info (solo COMMERCE) ──────────────────────────────────────────

  async updateCommerceInfo(userId: string, dto: UpdateCommerceInfoDto) {
    assertBusinessText(dto.name, dto.announcement);
    const commerce = await this.commerceStrategy.getCommerce(userId);
    // socialLinks llega como instancia de SocialLinksDto (class-transformer);
    // Prisma exige un plain object para un campo Json (InputJsonObject), no
    // una clase con tipado nominal — se serializa explícitamente.
    const {
      socialLinks,
      businessHours,
      announcement,
      announcementEndsAt,
      ...rest
    } = dto;
    const announcementData = normalizeAnnouncement(
      announcement,
      announcementEndsAt
    );
    // Se guardan como URL https canónica de cada red (nunca `javascript:`).
    const links = normalizeSocialLinks(socialLinks);
    const hours = normalizeBusinessHours(businessHours);
    const updated = await this.prisma.commerce.update({
      where: { id: commerce.id },
      data: {
        ...rest,
        ...announcementData,
        ...(links !== undefined && { socialLinks: links }),
        ...(businessHours !== undefined && {
          businessHours: hours
            ? (hours as unknown as Prisma.InputJsonObject)
            : Prisma.DbNull,
        }),
      },
    });
    await this.redis.del(userFindByIdCacheKey(userId));
    return updated;
  }

  // ─── Logo y portada propios de la tienda ────────────────────────────────────

  async setStoreImage(userId: string, kind: string, path: string | null) {
    if (kind !== 'logo' && kind !== 'banner') {
      throw new BadRequestException('Tipo de imagen no válido');
    }
    const commerce = await this.commerceStrategy.getCommerce(userId);
    const updated = await this.prisma.commerce.update({
      where: { id: commerce.id },
      data: kind === 'logo' ? { storeLogo: path } : { storeBanner: path },
      select: { id: true, storeLogo: true, storeBanner: true },
    });
    await this.redis.del(userFindByIdCacheKey(userId));
    return updated;
  }

  // ─── Freelancer profile info (solo FREELANCER) ─────────────────────────────
  // Simétrico a updateCommerceInfo: no forma parte del Strategy compartido
  // porque un COMMERCE puro no tiene FreelancerSettings — la restricción de
  // acceso vive en @RequireCapability('HAS_PROFESSIONAL_PROFILE') en
  // SettingsController, igual criterio que el slug profesional.
  async updateFreelancerProfile(
    userId: string,
    dto: UpdateFreelancerProfileDto
  ) {
    const updated = await this.freelancerStrategy.updateProfileInfo(userId, {
      ...dto,
      ...(dto.socialLinks !== undefined && {
        socialLinks: normalizeSocialLinks(dto.socialLinks),
      }),
    } as UpdateFreelancerProfileDto);
    await this.redis.del(userFindByIdCacheKey(userId));
    return updated;
  }

  // ─── Nombre de negocio/profesional (usado en el onboarding, ambos tipos) ────
  // COMMERCE → Commerce.name (visible en catálogo/perfil público).
  // FREELANCER → FreelancerSettings.professionalName (no tiene Commerce).

  async updateBusinessName(userId: string, dto: UpdateBusinessNameDto) {
    const accountType = await this.accountTypeResolver.resolve(userId);
    if (accountType === 'FREELANCER') {
      return this.freelancerStrategy.updateProfessionalName(userId, dto.name);
    }
    return this.updateCommerceInfo(userId, {
      name: dto.name,
      ...(dto.sector && { sector: dto.sector }),
    });
  }

  // ─── Ubicación base para matching por distancia (ambos tipos) ───────────────

  async updateLocation(userId: string, dto: UpdateLocationDto) {
    const strategy = await this.resolveStrategy(userId);
    return strategy.updateLocation(userId, dto);
  }

  // ─── Store slug (/loja/:slug) — solo COMMERCE ───────────────────────────────

  async checkCommerceSlugAvailability(userId: string, slug: string) {
    return this.commerceStrategy.checkSlugAvailability(
      slug.toLowerCase(),
      userId
    );
  }

  async updateCommerceSlug(userId: string, slug: string) {
    return this.commerceStrategy.updateSlug(userId, slug.toLowerCase());
  }

  // ─── Payment settings ───────────────────────────────────────────────────────

  private async assertValidCurrency(
    currency?: string
  ): Promise<string | undefined> {
    if (!currency) return currency;
    const rate = await this.prisma.exchangeRate.findUnique({
      where: { code: currency.toUpperCase() },
    });
    if (!rate || !rate.isActive) {
      throw new BadRequestException(
        `La moneda "${currency}" no está disponible`
      );
    }
    return currency.toUpperCase();
  }

  async updatePaymentSettings(userId: string, dto: UpdatePaymentSettingsDto) {
    const currency = await this.assertValidCurrency(dto.currency);
    const strategy = await this.resolveStrategy(userId);
    return strategy.updatePaymentSettings(userId, { ...dto, currency });
  }

  // ─── Operation settings (solo COMMERCE: prep/delivery no aplican a servicios) ─

  async updateOperationSettings(
    userId: string,
    dto: UpdateOperationSettingsDto
  ) {
    const commerce = await this.commerceStrategy.getCommerce(userId);
    await this.commerceStrategy.getOrCreateSettings(commerce.id);
    const { deliveryZones, ...rest } = dto;
    // El reparto de la plataforma paga a cada repartidor la tarifa de la zona:
    // sin zonas no hay a dónde ni cuánto, así que no se puede encender.
    if (rest.platformDelivery) {
      const current = deliveryZones
        ? deliveryZones.filter((z) => z.name.trim())
        : (
            await this.prisma.commerceSettings.findUnique({
              where: { commerceId: commerce.id },
              select: { deliveryZones: true },
            })
          )?.deliveryZones;
      if (!Array.isArray(current) || current.length === 0) {
        throw new BadRequestException(
          'Para usar repartidores de WorkPlace define al menos una zona de entrega con su tarifa: es lo que cobra el repartidor'
        );
      }
    }
    // Con la tarjeta de sellos encendida hace falta decir cuál es el premio.
    if (rest.loyaltyEnabled !== undefined || rest.loyaltyReward !== undefined) {
      const current = await this.prisma.commerceSettings.findUnique({
        where: { commerceId: commerce.id },
        select: { loyaltyEnabled: true, loyaltyReward: true },
      });
      const enabled = rest.loyaltyEnabled ?? current?.loyaltyEnabled ?? false;
      const reward = (
        rest.loyaltyReward ??
        current?.loyaltyReward ??
        ''
      ).trim();
      if (enabled && !reward) {
        throw new BadRequestException(
          'Para activar la tarjeta de sellos escribe cuál es el premio'
        );
      }
      if (rest.loyaltyReward !== undefined) rest.loyaltyReward = reward;
    }
    return this.prisma.commerceSettings.update({
      where: { commerceId: commerce.id },
      data: {
        ...rest,
        // Zonas: nombre recortado, costo con 2 decimales, sin nombres repetidos.
        ...(deliveryZones && {
          deliveryZones: deliveryZones
            .map((z) => ({
              name: z.name.trim(),
              fee: Math.round(z.fee * 100) / 100,
            }))
            .filter(
              (z, i, all) =>
                z.name &&
                all.findIndex(
                  (o) => o.name.toLowerCase() === z.name.toLowerCase()
                ) === i
            ),
        }),
      },
    });
  }

  // ─── Price Guard settings (solo COMMERCE) ───────────────────────────────────

  async updatePriceGuardSettings(
    userId: string,
    dto: UpdatePriceGuardSettingsDto
  ) {
    const commerce = await this.commerceStrategy.getCommerce(userId);
    const current = await this.commerceStrategy.getOrCreateSettings(
      commerce.id
    );
    // El margen mínimo no puede superar al objetivo: la alerta de precio
    // dispararía siempre.
    const target = dto.targetMarginPct ?? current.targetMarginPct;
    const min = dto.minMarginPct ?? current.minMarginPct;
    if (min > target) {
      throw new BadRequestException(
        'El margen mínimo no puede ser mayor que el margen objetivo'
      );
    }
    return this.prisma.commerceSettings.update({
      where: { commerceId: commerce.id },
      data: dto,
    });
  }

  // ─── Notification settings ──────────────────────────────────────────────────

  // Mismo hueco que getSettings(): un PROFESIONAL híbrido resuelve a
  // CommerceSettingsStrategy (hasCommerce), que ignora silenciosamente
  // notifyNewRequests/notifyRequestUpdates (solo existen en
  // FreelancerSettings) — sus notificaciones de solicitudes nunca se
  // guardaban. Cada strategy ya destructura solo los campos que le
  // pertenecen del mismo dto compartido, así que llamar a ambas en paralelo
  // para el híbrido es seguro (no hay escritura cruzada de campos).
  async updateNotificationSettings(
    userId: string,
    dto: UpdateNotificationSettingsDto
  ) {
    const capabilities = await this.capabilities.resolve(userId);

    if (capabilities.HAS_COMMERCE && capabilities.HAS_PROFESSIONAL_PROFILE) {
      const [updated] = await Promise.all([
        this.commerceStrategy.updateNotificationSettings(userId, dto),
        this.freelancerStrategy.updateNotificationSettings(userId, dto),
      ]);
      return updated;
    }

    const strategy = capabilities.HAS_COMMERCE
      ? this.commerceStrategy
      : this.freelancerStrategy;
    return strategy.updateNotificationSettings(userId, dto);
  }

  // ─── Module settings (self-service opt-out) ─────────────────────────────────

  /** Modules the user's plan/category include, plus which of those it has hidden. */
  async getModuleSettings(userId: string) {
    const availableModules =
      await this.planLimitsService.getSelectableModules(userId);
    const strategy = await this.resolveStrategy(userId);
    return strategy.getModuleSettings(userId, availableModules);
  }

  async updateModuleSettings(userId: string, dto: UpdateModuleSettingsDto) {
    // Self-service can only hide modules the plan/category already grant —
    // it can never be used to sneak in access to a module outside the plan.
    const selectable =
      await this.planLimitsService.getSelectableModules(userId);
    const invalid = dto.disabledModules.filter((m) => !selectable.includes(m));
    if (invalid.length > 0) {
      throw new BadRequestException(
        `Los siguientes módulos no pertenecen a tu plan: ${invalid.join(', ')}`
      );
    }

    const strategy = await this.resolveStrategy(userId);
    return strategy.updateModuleSettings(userId, dto);
  }
}

/**
 * Aviso de la tienda: texto vacío = quitarlo (y su fecha); la fecha de fin, si
 * se envía, debe ser futura. `undefined` = no se tocó.
 */
export function normalizeAnnouncement(
  announcement: string | null | undefined,
  endsAt: string | null | undefined,
  now = new Date()
): { announcement?: string | null; announcementEndsAt?: Date | null } {
  const out: {
    announcement?: string | null;
    announcementEndsAt?: Date | null;
  } = {};
  if (announcement !== undefined) {
    const text = announcement?.trim() || null;
    out.announcement = text;
    if (!text) out.announcementEndsAt = null;
  }
  if (endsAt !== undefined && out.announcementEndsAt === undefined) {
    if (endsAt === null) {
      out.announcementEndsAt = null;
    } else {
      const date = new Date(endsAt);
      if (Number.isNaN(date.getTime()) || date.getTime() <= now.getTime()) {
        throw new BadRequestException(
          'El fin del aviso debe ser una fecha futura'
        );
      }
      out.announcementEndsAt = date;
    }
  }
  return out;
}
