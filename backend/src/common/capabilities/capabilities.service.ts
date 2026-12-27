import { Injectable } from '@nestjs/common';
import { ProfileStatus, ProfileType, PromoterStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Prerrequisitos operativos: hechos sobre los DATOS del usuario, no política
 * de negocio. La política ("¿este papel puede hacer X?") vive en la matriz de
 * permisos (RolePermission base + ProfilePermission por perfil) y el techo
 * de rubro/plan en ModuleAccessGuard. Esto responde otra pregunta: ¿existe lo
 * que la operación necesita para ejecutarse?
 *
 * - HAS_COMMERCE: el usuario tiene un Commerce (Order/Customer/Delivery/
 *   Product/... tienen FK obligatoria a Commerce). Con la "opción 2"
 *   (2026-09-28) no implica perfil BUSINESS: un PROFESSIONAL que vende
 *   producto también tiene Commerce.
 * - HAS_PROFESSIONAL_PROFILE / HAS_BUSINESS_PROFILE: tiene ese UserProfile
 *   ACTIVE. A diferencia de AccountTypeResolver (que colapsa a UN tipo y hace
 *   ganar a BUSINESS), acá cada perfil se evalúa por separado — un usuario
 *   con BUSINESS + PROFESSIONAL tiene ambas capacidades.
 *
 * - IS_PROMOTER: un admin lo designó promotor y sigue activo (no abre módulos:
 *   solo muestra su panel; la autorización real es el vínculo con cada comercio).
 *
 * - IS_DRIVER: tiene un perfil de repartidor vinculado a su cuenta (Driver.userId,
 *   por invitación de un comercio). Abre su vista «Mis entregas»; la autorización
 *   real de cada acción es ser el repartidor asignado a la entrega.
 *
 * Derivado en caliente, sin tabla propia (ver IDENTITY_ARCHITECTURE_PLAN.md
 * §3): solo se promueve a persistencia si una capacidad necesita estado
 * propio (ej. suspensión temporal).
 */
export const CAPABILITIES = [
  'HAS_COMMERCE',
  'HAS_PROFESSIONAL_PROFILE',
  'HAS_BUSINESS_PROFILE',
  'IS_PROMOTER',
  'IS_DRIVER',
] as const;
export type Capability = (typeof CAPABILITIES)[number];
export type CapabilityMap = Record<Capability, boolean>;

/**
 * Cálculo puro, compartido por CapabilitiesService (guards) y por quien ya
 * tiene los datos cargados (ej. AuthService.getProfile → /auth/me) — así el
 * frontend y los guards nunca pueden divergir en qué significa cada capacidad.
 */
export function capabilitiesFrom(data: {
  hasCommerce: boolean;
  activeProfileTypes: Iterable<ProfileType>;
  isPromoter?: boolean;
  isDriver?: boolean;
}): CapabilityMap {
  const types = new Set(data.activeProfileTypes);
  return {
    HAS_COMMERCE: data.hasCommerce,
    HAS_PROFESSIONAL_PROFILE: types.has(ProfileType.PROFESSIONAL),
    HAS_BUSINESS_PROFILE: types.has(ProfileType.BUSINESS),
    IS_PROMOTER: data.isPromoter ?? false,
    IS_DRIVER: data.isDriver ?? false,
  };
}

@Injectable()
export class CapabilitiesService {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(userId: string): Promise<CapabilityMap> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        commerce: { select: { id: true } },
        promoterProfile: { select: { status: true } },
        driverProfile: { select: { id: true } },
        profiles: {
          where: { status: ProfileStatus.ACTIVE },
          select: { type: true },
        },
      },
    });
    return capabilitiesFrom({
      hasCommerce: !!user?.commerce,
      activeProfileTypes: user?.profiles.map((p) => p.type) ?? [],
      isPromoter: user?.promoterProfile?.status === PromoterStatus.ACTIVE,
      isDriver: !!user?.driverProfile,
    });
  }

  async has(userId: string, capability: Capability): Promise<boolean> {
    return (await this.resolve(userId))[capability];
  }
}
