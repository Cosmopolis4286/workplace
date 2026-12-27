import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import {
  CommerceSector,
  Prisma,
  Role,
  Sex,
  ProfileType,
  ProfessionalSubtype,
  ProfileStatus,
  ReportEntityType,
  AccountSuspensionReason,
  SubscriptionStatus,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { UpdateProfileDto } from '../auth/dto/update-profile.dto';
import { ChangePasswordDto } from '../auth/dto/change-password.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateOwnProfileDto } from './dto/update-own-profile.dto';
import { MailService } from '../../engagement/mail/mail.service';
import { suspensionReasonLabel } from './dto/account-status.dto';
import { CommerceProfileCompletionStrategy } from './strategies/commerce-profile-completion.strategy';
import { FreelancerProfileCompletionStrategy } from './strategies/freelancer-profile-completion.strategy';
import { userFindByIdCacheKey } from '../../../common/utils/cache-keys.util';
import { RoleResolverService } from '../../../common/account-type/role-resolver.service';
import { AccountTypeResolver } from '../../../common/account-type/account-type.resolver';
import { CURRENT_TERMS_VERSION } from '../../../common/constants/terms';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';

// Versión de los términos: vive en common para que otros dominios la usen sin
// depender de este servicio.
export { CURRENT_TERMS_VERSION };

// Días de espera obligatorios entre dos cambios de username — compartida
// entre updateProfile() y checkUsernameAvailability() para que ambos
// apliquen siempre la misma política sin poder divergir.
export const USERNAME_COOLDOWN_DAYS = 30;

// findById se llama desde JwtStrategy.validate() en cada request autenticado.
// El cache evita cargar relaciones de perfil en cada petición; el estado de
// seguridad (isActive/authVersion/JTI) se consulta siempre directamente en BD.
// TTL corto porque además de la invalidación explícita en cada write (ver userFindByIdCacheKey en
// common/utils/cache-keys.util.ts), hay un caso de fan-out
// (UserCategory.update/delete) donde el TTL es el único límite de staleness
// aceptado a propósito en vez de invalidar N usuarios.
export const FIND_BY_ID_CACHE_TTL = 120;

/** Resultado de suspender/reactivar una cuenta (UsersService.setAccountStatus). */
export interface AccountStatusChange {
  id: string;
  isActive: boolean;
  /** false si la cuenta ya estaba en el estado pedido: no se tocó nada. */
  changed: boolean;
  previous: {
    suspensionReason: AccountSuspensionReason | null;
    suspensionNote: string | null;
  };
  email: string;
  firstName: string;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private mail: MailService,
    private i18n: I18nService,
    private commerceProfileCompletion: CommerceProfileCompletionStrategy,
    private freelancerProfileCompletion: FreelancerProfileCompletionStrategy,
    private accountTypeResolver: AccountTypeResolver,
    private commerceResolver: CommerceResolverService,
    private roleResolver: RoleResolverService
  ) {}

  // Invalida el caché de findById para un usuario. Llamar después de
  // cualquier write que toque User, su Commerce (commerce), UserCategory
  // (category) o ProfileSettings — ver auditoría de escalabilidad para el
  // mapeo completo de puntos de invalidación.
  private async invalidateFindByIdCache(userId: string): Promise<void> {
    await this.redis.del(userFindByIdCacheKey(userId));
  }

  async create(data: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone?: string;
    birthDate?: string | Date;
    sex?: Sex;
    commerceName?: string;
    commerceSector?: CommerceSector;
    role?: Role;
    // Role.PROFESIONAL ya no distingue "tiene Commerce" de "es freelancer/
    // service provider" — el caller debe indicarlo explícitamente. Si se
    // omite pero viene commerceName, se infiere BUSINESS (comportamiento
    // histórico); si no, PROFESSIONAL/FREELANCER por defecto.
    businessProfileType?: ProfileType;
    professionalSubtype?: ProfessionalSubtype;
    categoryId?: string;
    subcategoryId?: string;
    acceptTerms?: boolean;
  }) {
    // Early exit para el caso común; la unicidad real la garantiza el
    // constraint @unique en email (ver catch de P2002 abajo), cerrando la
    // ventana de carrera entre este check y el create.
    const existing = await this.prisma.user.findUnique({
      where: { email: data.email },
    });
    if (existing) throw new ConflictException(this.i18n.t('users.email_taken'));

    const hashedPassword = await bcrypt.hash(data.password, 12);
    const role = data.role ?? Role.NORMAL;
    const createCommerce = role === Role.PROFESIONAL || role === Role.ADMIN;
    // UserProfile es la fuente de verdad del tipo de negocio (ver
    // RoleResolverService) — ADMIN queda fuera a propósito, no es un perfil
    // de negocio aunque también reciba un Commerce por conveniencia arriba.
    const businessProfileType =
      role !== Role.PROFESIONAL
        ? null
        : (data.businessProfileType ??
          (data.commerceName
            ? ProfileType.BUSINESS
            : ProfileType.PROFESSIONAL));

    const now = new Date();
    let user;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email: data.email,
            password: hashedPassword,
            firstName: data.firstName,
            lastName: data.lastName,
            phone: data.phone,
            birthDate: data.birthDate ? new Date(data.birthDate) : undefined,
            sex: data.sex,
            role,
            // El registro no pide ubicación; Venezuela es el mercado por defecto
            // de la plataforma y el usuario puede ajustarlo después en /perfil.
            country: 'Venezuela',
            ...(data.categoryId && { categoryId: data.categoryId }),
            ...(data.subcategoryId && { subcategoryId: data.subcategoryId }),
            wallet: { create: { currency: 'USD' } },
            ...(createCommerce && data.commerceName
              ? {
                  commerce: {
                    create: {
                      name: data.commerceName,
                      ...(data.commerceSector && {
                        sector: data.commerceSector,
                      }),
                    },
                  },
                }
              : {}),
            ...(data.acceptTerms
              ? {
                  termsAcceptedAt: now,
                  termsVersion: CURRENT_TERMS_VERSION,
                  privacyAcceptedAt: now,
                }
              : {}),
          },
          include: { commerce: true, category: true, subcategory: true },
        });

        // Todo usuario puede comprar: el perfil Cliente nace activo y no se
        // puede desactivar (ver ProfileActivationsService).
        await tx.userProfile.create({
          data: {
            userId: created.id,
            type: ProfileType.CUSTOMER,
            status: ProfileStatus.ACTIVE,
          },
        });

        if (businessProfileType) {
          await tx.userProfile.create({
            data: {
              userId: created.id,
              type: businessProfileType,
              subtype:
                businessProfileType === ProfileType.PROFESSIONAL
                  ? (data.professionalSubtype ?? ProfessionalSubtype.FREELANCER)
                  : null,
              categoryId: data.categoryId,
              subcategoryId: data.subcategoryId,
              status: ProfileStatus.ACTIVE,
            },
          });

          // Un PROFESSIONAL creado directo por admin en una categoría que
          // vende producto también necesita su Commerce (shouldProvisionCommerce).
          if (
            !created.commerce &&
            (await this.commerceResolver.ensureForUser(tx, created.id))
          ) {
            return tx.user.findUniqueOrThrow({
              where: { id: created.id },
              include: { commerce: true, category: true, subcategory: true },
            });
          }
        }

        return created;
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(this.i18n.t('users.email_taken'));
      }
      throw e;
    }

    const { password, twoFactorSecret, authVersion, ...result } = user;
    return result;
  }

  // ─── Admin user management ───────────────────────────────────────────────────

  async createUser(dto: CreateUserDto) {
    return this.create({
      email: dto.email,
      password: dto.password,
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
      role: dto.role,
      businessProfileType: dto.businessProfileType,
      professionalSubtype: dto.professionalSubtype,
      commerceName: dto.commerceName,
      categoryId: dto.categoryId,
      subcategoryId: dto.subcategoryId,
    });
  }

  /**
   * Construye el `where` de Prisma compartido por findAllUsers y por
   * PermissionsService.listUsers, para no mantener dos veces la lógica de
   * scoping por rol/categoría/búsqueda.
   */
  buildUsersWhere(options: {
    roleFilter?: Role;
    allowedRoles?: Role[];
    categoryId?: string;
    subcategoryId?: string;
    search?: string;
    excludeUserId?: string;
    isActive?: boolean;
    // Desglose fino que Role ya no captura (ver comentario en getUsersStats)
    // — filtra por el UserProfile ACTIVE del usuario, no por Role.
    profileKind?: 'BUSINESS' | 'FREELANCER' | 'SERVICE_PROVIDER';
  }): Record<string, unknown> {
    const {
      roleFilter,
      allowedRoles,
      categoryId,
      subcategoryId,
      search,
      excludeUserId,
      isActive,
      profileKind,
    } = options;
    const where: Record<string, unknown> = {};
    if (allowedRoles) {
      // Si se pide un rol fuera del conjunto permitido, no debe devolver
      // nada (en vez de ignorar silenciosamente la restricción de scoping).
      where.role = {
        in: roleFilter
          ? allowedRoles.includes(roleFilter)
            ? [roleFilter]
            : []
          : allowedRoles,
      };
    } else if (roleFilter) {
      where.role = roleFilter;
    }
    if (categoryId) where.categoryId = categoryId;
    if (subcategoryId) where.subcategoryId = subcategoryId;
    if (isActive !== undefined) where.isActive = isActive;
    if (excludeUserId) where.id = { not: excludeUserId };
    if (profileKind) {
      where.profiles = {
        some:
          profileKind === 'BUSINESS'
            ? { type: 'BUSINESS', status: 'ACTIVE' }
            : { type: 'PROFESSIONAL', subtype: profileKind, status: 'ACTIVE' },
      };
    }
    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
        { username: { contains: search, mode: 'insensitive' } },
      ];
    }
    return where;
  }

  /**
   * Tiendas (Commerce) con su dueño, visibilidad pública y plan vigente, para
   * que el admin vea de un vistazo qué hay publicado. Solo lectura.
   */
  async findAdminStores(options: {
    search?: string;
    visibility?: 'PUBLIC' | 'HIDDEN';
    page: number;
    limit: number;
  }) {
    const page = Math.max(1, options.page || 1);
    const limit = Math.min(100, Math.max(1, options.limit || 20));
    const search = options.search?.trim();
    const where: Prisma.CommerceWhereInput = {
      ...(options.visibility && { isPublic: options.visibility === 'PUBLIC' }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { slug: { contains: search, mode: 'insensitive' } },
          { user: { email: { contains: search, mode: 'insensitive' } } },
          { user: { firstName: { contains: search, mode: 'insensitive' } } },
          { user: { lastName: { contains: search, mode: 'insensitive' } } },
        ],
      }),
    };

    const [items, total, publicCount, hiddenCount] = await Promise.all([
      this.prisma.commerce.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          slug: true,
          isPublic: true,
          city: true,
          state: true,
          avgRating: true,
          reviewsCount: true,
          createdAt: true,
          _count: { select: { products: true } },
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              username: true,
              email: true,
              isActive: true,
              kycStatus: true,
              subscriptions: {
                where: { status: SubscriptionStatus.ACTIVE },
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: { plan: { select: { name: true } } },
              },
            },
          },
        },
      }),
      this.prisma.commerce.count({ where }),
      this.prisma.commerce.count({ where: { isPublic: true } }),
      this.prisma.commerce.count({ where: { isPublic: false } }),
    ]);

    return {
      items: items.map(({ user, _count, ...c }) => {
        const { subscriptions, ...owner } = user;
        return {
          ...c,
          productsCount: _count.products,
          owner,
          planName: subscriptions[0]?.plan.name ?? null,
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      stats: { public: publicCount, hidden: hiddenCount },
    };
  }

  async findAllUsers(options: {
    roleFilter?: Role;
    allowedRoles?: Role[];
    categoryId?: string;
    subcategoryId?: string;
    search?: string;
    profileKind?: 'BUSINESS' | 'FREELANCER' | 'SERVICE_PROVIDER';
    isActive?: boolean;
    page: number;
    limit: number;
  }) {
    const { page, limit } = options;
    const skip = (page - 1) * limit;
    const where = this.buildUsersWhere(options);

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          avatar: true,
          role: true,
          isActive: true,
          suspensionReason: true,
          suspensionNote: true,
          createdAt: true,
          commerce: { select: { id: true, name: true } },
          category: { select: { id: true, name: true, icon: true } },
          subcategory: { select: { id: true, name: true } },
          // Role.PROFESIONAL ya no distingue Comercio/Freelancer/Prestador
          // de servicio — esa distinción vive acá (ver
          // AccountTypeResolver). Solo el perfil ACTIVE de negocio importa
          // para la UI de administración de usuarios.
          profiles: {
            where: {
              status: ProfileStatus.ACTIVE,
              type: { in: [ProfileType.BUSINESS, ProfileType.PROFESSIONAL] },
            },
            select: { type: true, subtype: true },
            take: 1,
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return { data: users, total, page, limit };
  }

  /**
   * Agregados sobre TODO el conjunto filtrado (no solo la página actual),
   * usado por el header de /usuarios. Sin esto, contar sobre `data` de
   * findAllUsers solo refleja los 20 registros de la página visible.
   */
  async getUsersStats(options: {
    roleFilter?: Role;
    allowedRoles?: Role[];
    categoryId?: string;
    subcategoryId?: string;
    search?: string;
    profileKind?: 'BUSINESS' | 'FREELANCER' | 'SERVICE_PROVIDER';
    isActive?: boolean;
  }) {
    const where = this.buildUsersWhere(options);
    // "commerce"/"freelancer" ya no son valores de Role (colapsados en
    // PROFESIONAL) — el desglose fino ahora se cuenta vía UserProfile
    // ACTIVE, que es donde vive esa distinción real.
    const withActiveProfile = (
      type: 'BUSINESS' | 'PROFESSIONAL',
      subtype?: ProfessionalSubtype
    ) => ({
      AND: [
        where,
        {
          profiles: {
            some: {
              type,
              status: 'ACTIVE' as const,
              ...(subtype && { subtype }),
            },
          },
        },
      ],
    });
    const [total, commerce, freelancer, serviceProvider, active] =
      await Promise.all([
        this.prisma.user.count({ where }),
        this.prisma.user.count({ where: withActiveProfile('BUSINESS') }),
        this.prisma.user.count({
          where: withActiveProfile(
            'PROFESSIONAL',
            ProfessionalSubtype.FREELANCER
          ),
        }),
        this.prisma.user.count({
          where: withActiveProfile(
            'PROFESSIONAL',
            ProfessionalSubtype.SERVICE_PROVIDER
          ),
        }),
        this.prisma.user.count({ where: { AND: [where, { isActive: true }] } }),
      ]);
    return { total, commerce, freelancer, serviceProvider, active };
  }

  async updateUser(id: string, dto: UpdateUserDto) {
    // Early exit para el caso común (evita un round-trip de update fallido);
    // la unicidad real la garantiza el constraint @unique en email, cuyo
    // P2002 el AllExceptionsFilter global convierte en 409 — así se cierra
    // la ventana de carrera entre este check y el update de abajo.
    if (dto.email) {
      const existing = await this.prisma.user.findUnique({
        where: { email: dto.email },
      });
      if (existing && existing.id !== id) {
        throw new ConflictException(this.i18n.t('users.email_in_use'));
      }
    }

    let user;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const currentUser = await tx.user.findUnique({
          where: { id },
          select: { phone: true, email: true },
        });
        // Un correo nuevo no está verificado: conservar emailVerified=true
        // dejaba una dirección sin comprobar con la insignia de verificada.
        const emailChanged =
          dto.email !== undefined &&
          dto.email.toLowerCase() !== (currentUser?.email ?? '').toLowerCase();
        const phoneChanged =
          dto.phone !== undefined &&
          (dto.phone || null) !== (currentUser?.phone ?? null);
        const updated = await tx.user.update({
          where: { id },
          data: {
            ...(dto.firstName !== undefined && { firstName: dto.firstName }),
            ...(dto.lastName !== undefined && { lastName: dto.lastName }),
            ...(dto.email !== undefined && { email: dto.email }),
            ...(emailChanged && { emailVerified: false }),
            ...(dto.phone !== undefined && { phone: dto.phone || null }),
            ...(phoneChanged && { phoneVerifiedAt: null }),
            ...(dto.role !== undefined && { role: dto.role }),
            ...(dto.categoryId !== undefined && {
              categoryId: dto.categoryId || null,
            }),
            ...(dto.subcategoryId !== undefined && {
              subcategoryId: dto.subcategoryId || null,
            }),
          },
          include: { commerce: true, category: true, subcategory: true },
        });

        // El rol se DERIVA de los perfiles (RoleResolverService), nunca se
        // guarda suelto: antes el admin podía dejar un PROFESIONAL sin perfil
        // de negocio (menú a medias, sin permisos de perfil) o un perfil de
        // negocio activo con rol NORMAL. Elegir PROFESIONAL sin indicar el
        // tipo asegura un perfil (como en create); elegir NORMAL lo desactiva.
        // businessProfileType: undefined = no tocar el UserProfile actual;
        // null explícito = quitar el perfil de negocio (desactivarlo, no
        // borrarlo — conserva el historial); un ProfileType = crear/actualizar.
        let profileType = dto.businessProfileType;
        if (profileType === undefined && dto.role === Role.PROFESIONAL) {
          const active = await tx.userProfile.findFirst({
            where: {
              userId: updated.id,
              status: ProfileStatus.ACTIVE,
              type: { in: [ProfileType.BUSINESS, ProfileType.PROFESSIONAL] },
            },
            select: { id: true },
          });
          if (!active) profileType = ProfileType.PROFESSIONAL;
        }
        if (profileType === undefined && dto.role === Role.NORMAL) {
          profileType = null;
        }
        if (profileType !== undefined) {
          await this.applyBusinessProfileType(
            tx,
            updated.id,
            profileType,
            dto.professionalSubtype
          );
        }
        const derivedRole = await this.roleResolver.syncRoleForUser(
          updated.id,
          tx
        );

        // Cambio de perfil o de categoría puede volver obligatorio el Commerce.
        if (
          (!updated.commerce &&
            (profileType !== undefined || dto.categoryId !== undefined) &&
            (await this.commerceResolver.ensureForUser(tx, updated.id))) ||
          derivedRole !== updated.role
        ) {
          return tx.user.findUniqueOrThrow({
            where: { id: updated.id },
            include: { commerce: true, category: true, subcategory: true },
          });
        }

        return updated;
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(this.i18n.t('users.email_in_use'));
      }
      throw e;
    }

    const { password, twoFactorSecret, authVersion, ...result } = user;
    await this.invalidateFindByIdCache(id);
    return result;
  }

  // Crea, actualiza o desactiva el UserProfile de tipo BUSINESS/PROFESSIONAL
  // de un usuario ya existente — mismo efecto que el bloque de creación en
  // `create()`, pero operando sobre un usuario que puede ya tener uno
  // (a diferencia de create, que siempre parte de cero).
  private async applyBusinessProfileType(
    tx: Prisma.TransactionClient,
    userId: string,
    businessProfileType: ProfileType | null,
    professionalSubtype?: ProfessionalSubtype
  ) {
    const existing = await tx.userProfile.findFirst({
      where: {
        userId,
        type: { in: [ProfileType.BUSINESS, ProfileType.PROFESSIONAL] },
      },
    });

    if (businessProfileType === null) {
      // Se conserva la fila (historial de reviewedBy/categoría) pero se
      // desactiva — igual semántica que ProfileActivationsService, que
      // nunca borra un UserProfile, solo cambia su status.
      if (existing) {
        await tx.userProfile.update({
          where: { id: existing.id },
          data: { status: ProfileStatus.SUSPENDED },
        });
      }
      return;
    }

    const subtype =
      businessProfileType === ProfileType.PROFESSIONAL
        ? (professionalSubtype ?? ProfessionalSubtype.FREELANCER)
        : null;

    if (existing) {
      await tx.userProfile.update({
        where: { id: existing.id },
        data: {
          type: businessProfileType,
          subtype,
          status: ProfileStatus.ACTIVE,
        },
      });
    } else {
      await tx.userProfile.create({
        data: {
          userId,
          type: businessProfileType,
          subtype,
          status: ProfileStatus.ACTIVE,
        },
      });
    }
  }

  /**
   * Rubro y subrubro que la persona se asigna a sí misma. El resultado final
   * tiene que ser coherente: el rubro debe existir y el subrubro pertenecer a
   * ese rubro. Antes un id inventado daba un error 500 de clave foránea y se
   * podía guardar un subrubro de otro rubro (que además fija los módulos que
   * se habilitan). Si cambia el rubro sin indicar subrubro, el anterior se
   * quita en vez de quedar huérfano.
   */
  private async resolveOwnCategory(id: string, dto: UpdateOwnProfileDto) {
    const current = await this.prisma.user.findUnique({
      where: { id },
      select: { categoryId: true, subcategoryId: true },
    });
    if (!current) throw new NotFoundException('Usuario no encontrado');

    const categoryId =
      dto.categoryId !== undefined
        ? dto.categoryId || null
        : current.categoryId;
    let subcategoryId =
      dto.subcategoryId !== undefined
        ? dto.subcategoryId || null
        : current.subcategoryId;
    if (
      dto.categoryId !== undefined &&
      dto.subcategoryId === undefined &&
      categoryId !== current.categoryId
    ) {
      subcategoryId = null;
    }

    if (categoryId) {
      const category = await this.prisma.userCategory.findUnique({
        where: { id: categoryId },
        select: { id: true },
      });
      if (!category) throw new BadRequestException('El rubro no existe');
    }
    if (subcategoryId) {
      const sub = await this.prisma.userSubcategory.findUnique({
        where: { id: subcategoryId },
        select: { categoryId: true },
      });
      if (!sub || !categoryId || sub.categoryId !== categoryId) {
        throw new BadRequestException(
          'El subrubro no pertenece al rubro elegido'
        );
      }
    }
    return { categoryId, subcategoryId };
  }

  async updateOwnProfile(id: string, dto: UpdateOwnProfileDto) {
    const touched =
      dto.categoryId !== undefined || dto.subcategoryId !== undefined;
    const resolved = touched ? await this.resolveOwnCategory(id, dto) : null;
    const user = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: resolved
          ? {
              categoryId: resolved.categoryId,
              subcategoryId: resolved.subcategoryId,
            }
          : {},
        include: { commerce: true, category: true, subcategory: true },
      });
      // Un profesional que se pasa a una categoría que vende producto recibe
      // su Commerce (misma regla que al aprobar el perfil).
      if (
        !updated.commerce &&
        dto.categoryId &&
        (await this.commerceResolver.ensureForUser(tx, id))
      ) {
        return tx.user.findUniqueOrThrow({
          where: { id },
          include: { commerce: true, category: true, subcategory: true },
        });
      }
      return updated;
    });

    const { password, twoFactorSecret, authVersion, ...result } = user;
    await this.invalidateFindByIdCache(id);
    return result;
  }

  /**
   * Suspende o reactiva una cuenta. Es explícito (no un interruptor): pedir
   * dos veces lo mismo no revierte nada. Al suspender se guarda el motivo,
   * la nota, la fecha y quién lo hizo, y se revocan las sesiones; al
   * reactivar se limpian (el historial queda en la auditoría).
   */
  async setAccountStatus(
    id: string,
    params: {
      active: boolean;
      actorId: string;
      /** Obligatorio al suspender. */
      reason?: AccountSuspensionReason;
      note?: string;
    }
  ): Promise<AccountStatusChange> {
    if (!params.active && !params.reason) {
      throw new BadRequestException('Indica el motivo de la suspensión');
    }
    const statusData: Prisma.UserUpdateManyMutationInput = params.active
      ? {
          isActive: true,
          suspensionReason: null,
          suspensionNote: null,
          suspendedAt: null,
          suspendedById: null,
        }
      : {
          isActive: false,
          suspensionReason: params.reason,
          suspensionNote: params.note?.trim() || null,
          suspendedAt: new Date(),
          suspendedById: params.actorId,
        };
    let updated: AccountStatusChange;
    try {
      updated = await this.prisma.$transaction(
        async (tx) => {
          const user = await tx.user.findUnique({
            where: { id },
            select: {
              id: true,
              role: true,
              isActive: true,
              email: true,
              firstName: true,
              suspensionReason: true,
              suspensionNote: true,
            },
          });
          if (!user) {
            throw new NotFoundException(this.i18n.t('users.not_found'));
          }
          const previous = {
            suspensionReason: user.suspensionReason,
            suspensionNote: user.suspensionNote,
          };
          const base = { id, email: user.email, firstName: user.firstName };

          if (user.isActive === params.active) {
            return {
              ...base,
              isActive: user.isActive,
              changed: false,
              previous,
            };
          }

          // Nunca dejar el sistema sin un SUPERADMIN activo. La transacción
          // serializable evita que dos suspensiones concurrentes pasen ambas
          // el conteo usando el mismo snapshot.
          if (!params.active && user.role === Role.SUPERADMIN) {
            const activeSuperadmins = await tx.user.count({
              where: { role: Role.SUPERADMIN, isActive: true },
            });
            if (activeSuperadmins <= 1) {
              throw new ConflictException(
                'No se puede suspender al último SUPERADMIN activo'
              );
            }
          }

          const changed = await tx.user.updateMany({
            where: { id, isActive: user.isActive },
            data: statusData,
          });
          if (changed.count !== 1) {
            throw new ConflictException(
              'La cuenta cambió mientras se procesaba la operación. Actualiza e inténtalo de nuevo.'
            );
          }

          if (!params.active) {
            // Desactivar el usuario también revoca refresh tokens; invalidar
            // solo el caché JWT no basta para impedir renovar una sesión.
            await tx.refreshToken.updateMany({
              where: { userId: id, revokedAt: null },
              data: { revokedAt: new Date() },
            });
          }

          return { ...base, isActive: params.active, changed: true, previous };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'La cuenta cambió durante la operación. Actualiza e inténtalo de nuevo.'
        );
      }
      throw error;
    }

    if (!updated.changed) return updated;

    // Aviso al usuario. Solo el motivo: la nota es interna.
    this.mail
      .sendAccountStatusUpdate(
        updated.email,
        updated.firstName,
        updated.isActive,
        updated.isActive ? null : suspensionReasonLabel(params.reason)
      )
      .catch(() => undefined);

    // JwtStrategy consulta findById en cada request. Invalidamos caché y
    // sesiones Redis tras el commit para cortar el acceso cuanto antes.
    await this.invalidateFindByIdCache(id);
    if (!updated.isActive) {
      try {
        await this.redis.deleteByPattern(`session:${id}:*`);
      } catch (error) {
        this.logger.warn(
          `No se pudieron limpiar las sesiones Redis de ${id}: ${(error as Error).message}`
        );
      }
    }
    return updated;
  }

  // ─── Categories CRUD ─────────────────────────────────────────────────────────

  async findAllCategories() {
    return this.prisma.userCategory.findMany({
      orderBy: { name: 'asc' },
      include: {
        subcategories: { orderBy: { name: 'asc' } },
        _count: { select: { users: true } },
      },
    });
  }

  async createCategory(data: {
    name: string;
    icon?: string;
    allowedModules?: string[];
  }) {
    const existing = await this.prisma.userCategory.findUnique({
      where: { name: data.name },
    });
    if (existing)
      throw new ConflictException(this.i18n.t('users.category.name_taken'));
    return this.prisma.userCategory.create({
      data: {
        name: data.name,
        icon: data.icon,
        allowedModules: data.allowedModules ?? [],
      },
      include: { subcategories: true, _count: { select: { users: true } } },
    });
  }

  async updateCategory(
    id: string,
    data: { name?: string; icon?: string; allowedModules?: string[] }
  ) {
    if (data.name) {
      const existing = await this.prisma.userCategory.findFirst({
        where: { name: data.name, NOT: { id } },
      });
      if (existing)
        throw new ConflictException(this.i18n.t('users.category.name_taken'));
    }
    const updated = await this.prisma.userCategory.update({
      where: { id },
      data,
      include: {
        subcategories: { orderBy: { name: 'asc' } },
        _count: { select: { users: true } },
      },
    });
    // Fan-out: findById cachea la categoría completa (nombre/icon/módulos),
    // así que TODOS los usuarios de esta categoría quedan con caché stale,
    // no solo uno. No hay forma de resolver esto por un único userId.
    await this.invalidateFindByIdCacheForCategory(id);
    return updated;
  }

  async deleteCategory(id: string) {
    const count = await this.prisma.user.count({ where: { categoryId: id } });
    if (count > 0)
      throw new BadRequestException(
        this.i18n.t('users.category.in_use', { args: { count } })
      );
    // Sin fan-out necesario: el guard de arriba garantiza 0 usuarios
    // referenciando esta categoría al llegar acá.
    await this.prisma.userCategory.delete({ where: { id } });
    return { message: this.i18n.t('users.category.deleted') };
  }

  private async invalidateFindByIdCacheForCategory(
    categoryId: string
  ): Promise<void> {
    const affectedUsers = await this.prisma.user.findMany({
      where: { categoryId },
      select: { id: true },
    });
    await Promise.all(
      affectedUsers.map((u) => this.invalidateFindByIdCache(u.id))
    );
  }

  // ─── Subcategories CRUD ───────────────────────────────────────────────────────

  async findSubcategoriesByCategory(categoryId: string) {
    return this.prisma.userSubcategory.findMany({
      where: { categoryId },
      orderBy: { name: 'asc' },
    });
  }

  async findAllSubcategories() {
    return this.prisma.userSubcategory.findMany({
      orderBy: { name: 'asc' },
    });
  }

  async createSubcategory(
    categoryId: string,
    data: {
      name: string;
      icon?: string;
      description?: string;
      allowedModules?: string[];
    }
  ) {
    const cat = await this.prisma.userCategory.findUnique({
      where: { id: categoryId },
    });
    if (!cat)
      throw new NotFoundException(this.i18n.t('users.category.not_found'));
    const existing = await this.prisma.userSubcategory.findUnique({
      where: { name_categoryId: { name: data.name, categoryId } },
    });
    if (existing)
      throw new ConflictException(this.i18n.t('users.subcategory.name_taken'));
    return this.prisma.userSubcategory.create({
      data: {
        name: data.name,
        icon: data.icon,
        description: data.description,
        allowedModules: data.allowedModules ?? [],
        categoryId,
      },
    });
  }

  async updateSubcategory(
    id: string,
    data: {
      name?: string;
      icon?: string;
      description?: string;
      allowedModules?: string[];
    }
  ) {
    const sub = await this.prisma.userSubcategory.findUnique({ where: { id } });
    if (!sub)
      throw new NotFoundException(this.i18n.t('users.subcategory.not_found'));
    if (data.name) {
      const existing = await this.prisma.userSubcategory.findFirst({
        where: { name: data.name, categoryId: sub.categoryId, NOT: { id } },
      });
      if (existing)
        throw new ConflictException(
          this.i18n.t('users.subcategory.name_taken')
        );
    }
    if (!data.allowedModules) {
      return this.prisma.userSubcategory.update({ where: { id }, data });
    }
    // Cambiar el techo de módulos afecta a todos los usuarios de la
    // subcategoría: si ahora vende producto, el PROFESSIONAL necesita su
    // Commerce (misma regla que al aprobar el perfil).
    const affected = await this.prisma.user.findMany({
      where: { subcategoryId: id },
      select: { id: true },
    });
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.userSubcategory.update({ where: { id }, data });
      for (const u of affected) {
        await this.commerceResolver.ensureForUser(tx, u.id);
      }
      return result;
    });
    await Promise.all(affected.map((u) => this.invalidateFindByIdCache(u.id)));
    return updated;
  }

  async deleteSubcategory(id: string) {
    const count = await this.prisma.user.count({
      where: { subcategoryId: id },
    });
    if (count > 0)
      throw new BadRequestException(
        this.i18n.t('users.subcategory.in_use', { args: { count } })
      );
    await this.prisma.userSubcategory.delete({ where: { id } });
    return { message: this.i18n.t('users.subcategory.deleted') };
  }

  async findByEmail(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { commerce: true, category: true, subcategory: true },
    });
    if (!user) return null;
    const { twoFactorSecret, ...result } = user;
    return result;
  }

  async findById(id: string) {
    const cached = await this.redis.get(userFindByIdCacheKey(id));
    if (cached) return JSON.parse(cached);

    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { commerce: true, category: true, profileSettings: true },
    });
    if (!user) throw new NotFoundException(this.i18n.t('users.not_found'));
    const { password, twoFactorSecret, authVersion, ...result } = user;

    await this.redis.setex(
      userFindByIdCacheKey(id),
      FIND_BY_ID_CACHE_TTL,
      JSON.stringify(result)
    );
    return result;
  }

  /**
   * Vista administrativa agregada. No reutiliza el cache de findById porque
   * la ficha incluye KYC y auditoría, que deben reflejar el estado actual.
   * Los números de documento se enmascaran: las imágenes y datos completos
   * siguen disponibles únicamente en el flujo de revisión KYC autorizado.
   */
  async getAdminOverview(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        username: true,
        firstName: true,
        lastName: true,
        phone: true,
        role: true,
        userType: true,
        isActive: true,
        suspensionReason: true,
        suspensionNote: true,
        suspendedAt: true,
        emailVerified: true,
        kycStatus: true,
        createdAt: true,
        updatedAt: true,
        country: true,
        state: true,
        city: true,
        municipality: true,
        parish: true,
        twoFactorEnabled: true,
        category: { select: { id: true, name: true } },
        subcategory: { select: { id: true, name: true } },
        phoneVerifiedAt: true,
        avatar: true,
        commerce: {
          select: {
            id: true,
            name: true,
            isPublic: true,
            slug: true,
            city: true,
            state: true,
            avgRating: true,
            reviewsCount: true,
            createdAt: true,
          },
        },
        profiles: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            type: true,
            subtype: true,
            status: true,
            rejectionReason: true,
            reviewedAt: true,
            createdAt: true,
            category: { select: { id: true, name: true } },
            subcategory: { select: { id: true, name: true } },
          },
        },
        identityVerifications: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            id: true,
            documentType: true,
            documentNumber: true,
            status: true,
            rejectionReason: true,
            reviewedBy: true,
            reviewedAt: true,
            createdAt: true,
          },
        },
      },
    });

    if (!user) throw new NotFoundException(this.i18n.t('users.not_found'));

    const activity = await this.prisma.auditLog.findMany({
      where: {
        module: { in: ['users', 'kyc', 'account', 'auth'] },
        OR: [
          { userId: id },
          { entityId: id },
          { details: { path: ['targetUserId'], equals: id } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: {
        id: true,
        userId: true,
        userEmail: true,
        userRole: true,
        action: true,
        module: true,
        summary: true,
        statusCode: true,
        createdAt: true,
      },
    });

    const [signals, store, plan] = await Promise.all([
      this.getAdminSignals(id, user.commerce?.id ?? null),
      this.getAdminStoreSummary(user.commerce?.id ?? null),
      this.getAdminPlan(id),
    ]);

    return {
      signals,
      store,
      plan,
      user: {
        ...user,
        identityVerifications: user.identityVerifications.map((item) => ({
          ...item,
          documentNumber:
            item.documentNumber.length > 4
              ? `${'*'.repeat(Math.max(4, item.documentNumber.length - 4))}${item.documentNumber.slice(-4)}`
              : '****',
        })),
      },
      activity,
    };
  }

  /**
   * Resumen de la tienda del usuario para la ficha (solo conteos): cuánto
   * catálogo tiene y cuánta actividad como vendedor. null si no tiene tienda.
   */
  private async getAdminStoreSummary(commerceId: string | null) {
    if (!commerceId) return null;
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [productsCount, ordersTotal, orders30d] = await Promise.all([
      this.prisma.product.count({ where: { commerceId } }),
      this.prisma.order.count({ where: { commerceId } }),
      this.prisma.order.count({
        where: { commerceId, createdAt: { gte: since } },
      }),
    ]);
    return { productsCount, ordersTotal, orders30d };
  }

  /** Plan vigente del usuario (y el programado, si lo hay). */
  private async getAdminPlan(userId: string) {
    const subs = await this.prisma.subscription.findMany({
      where: {
        userId,
        status: {
          in: [
            SubscriptionStatus.ACTIVE,
            SubscriptionStatus.TRIAL,
            SubscriptionStatus.SCHEDULED,
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 3,
      select: {
        status: true,
        startAt: true,
        endAt: true,
        plan: { select: { name: true } },
      },
    });
    const current = subs.find((x) => x.status !== SubscriptionStatus.SCHEDULED);
    const scheduled = subs.find(
      (x) => x.status === SubscriptionStatus.SCHEDULED
    );
    return {
      current: current
        ? {
            name: current.plan.name,
            status: current.status,
            endAt: current.endAt,
          }
        : null,
      scheduled: scheduled
        ? { name: scheduled.plan.name, startAt: scheduled.startAt }
        : null,
    };
  }

  /**
   * Señales operativas de una cuenta para la ficha de administración: qué
   * hace en la plataforma y qué pendientes la rodean. Solo conteos (sin montos
   * ni datos de terceros). Los reportes recibidos cubren lo publicado por el
   * usuario (sus servicios, su comercio y los productos de este).
   */
  private async getAdminSignals(userId: string, commerceId: string | null) {
    const OPEN = ['PENDING', 'IN_REVIEW'] as const;
    const [serviceIds, productIds] = await Promise.all([
      this.prisma.service.findMany({
        where: { userId },
        select: { id: true },
        take: 500,
      }),
      commerceId
        ? this.prisma.product.findMany({
            where: { commerceId },
            select: { id: true },
            take: 500,
          })
        : Promise.resolve([] as { id: string }[]),
    ]);
    const targets: { entityType: ReportEntityType; entityId: string }[] = [
      ...serviceIds.map((x) => ({
        entityType: 'SERVICE' as const,
        entityId: x.id,
      })),
      ...productIds.map((x) => ({
        entityType: 'PRODUCT' as const,
        entityId: x.id,
      })),
      ...(commerceId
        ? [{ entityType: 'COMMERCE' as const, entityId: commerceId }]
        : []),
    ];
    const againstWhere = targets.length ? { OR: targets } : null;

    const [
      servicesActive,
      requestsAsProvider,
      requestsPending,
      requestsAsRequester,
      ordersAsBuyer,
      reportsFiled,
      reportsAgainstOpen,
      reportsAgainstTotal,
      disputesOpen,
      statementsOverdue,
    ] = await Promise.all([
      this.prisma.service.count({ where: { userId, status: 'ACTIVE' } }),
      this.prisma.serviceRequest.count({ where: { providerId: userId } }),
      this.prisma.serviceRequest.count({
        where: { providerId: userId, status: 'PENDING' },
      }),
      this.prisma.serviceRequest.count({ where: { requesterId: userId } }),
      this.prisma.catalogOrder.count({ where: { requesterId: userId } }),
      this.prisma.report.count({ where: { reporterId: userId } }),
      againstWhere
        ? this.prisma.report.count({
            where: { ...againstWhere, status: { in: [...OPEN] } },
          })
        : Promise.resolve(0),
      againstWhere
        ? this.prisma.report.count({ where: againstWhere })
        : Promise.resolve(0),
      this.prisma.escrowDispute.count({
        where: {
          status: 'OPEN',
          escrow: { OR: [{ payerId: userId }, { payeeId: userId }] },
        },
      }),
      this.prisma.sellerStatement.count({
        where: {
          sellerUserId: userId,
          status: { in: ['OVERDUE', 'SUSPENDED'] },
        },
      }),
    ]);

    return {
      servicesActive,
      requestsAsProvider,
      requestsPending,
      requestsAsRequester,
      ordersAsBuyer,
      reportsFiled,
      reportsAgainstOpen,
      reportsAgainstTotal,
      disputesOpen,
      statementsOverdue,
    };
  }

  /**
   * Variante de findById que incluye twoFactorSecret (cifrado) y
   * twoFactorEnabled para el flujo de verificación 2FA. Uso interno
   * exclusivo — nunca devolver el resultado de este método al cliente.
   */
  async findByIdWithTwoFactor(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        role: true,
        twoFactorEnabled: true,
        twoFactorSecret: true,
      },
    });
  }

  async validatePassword(
    plainPassword: string,
    hashedPassword: string
  ): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  async updateProfile(id: string, dto: UpdateProfileDto) {
    // El nombre legal no lo cambia el propio usuario: respalda la verificación
    // de identidad (KYC), los recibos y la confianza entre compradores y
    // vendedores. Un error al registrarse lo corrige soporte (el panel de
    // administración sí edita usuarios). Enviar el mismo valor que ya tiene no
    // es un cambio: el formulario del perfil reenvía todos sus campos.
    if (dto.firstName !== undefined || dto.lastName !== undefined) {
      const current = await this.prisma.user.findUnique({
        where: { id },
        select: { firstName: true, lastName: true },
      });
      const changes = (next: string | undefined, now: string | undefined) =>
        next !== undefined && next.trim() !== (now ?? '').trim();
      if (
        changes(dto.firstName, current?.firstName) ||
        changes(dto.lastName, current?.lastName)
      ) {
        throw new BadRequestException(this.i18n.t('users.name_locked'));
      }
    }

    let previousEmail: string | undefined;
    let phoneChanged = false;
    if (dto.phone !== undefined) {
      const currentUser = await this.prisma.user.findUnique({
        where: { id },
        select: { phone: true },
      });
      phoneChanged = (dto.phone || null) !== (currentUser?.phone ?? null);
    }
    if (dto.email) {
      const existing = await this.prisma.user.findUnique({
        where: { email: dto.email },
      });
      if (existing && existing.id !== id) {
        throw new ConflictException(this.i18n.t('users.email_in_use'));
      }

      const currentUser = await this.prisma.user.findUnique({ where: { id } });
      if (currentUser && currentUser.email !== dto.email) {
        previousEmail = currentUser.email;
      }
    }

    let usernameChanged = false;

    if (dto.username !== undefined) {
      const currentUser = await this.prisma.user.findUnique({ where: { id } });
      const newUsername = dto.username || null;

      // Only apply restrictions when the username is actually changing
      if (newUsername !== currentUser.username) {
        if (newUsername) {
          const taken = await this.prisma.user.findUnique({
            where: { username: newUsername },
          });
          if (taken && taken.id !== id) {
            throw new ConflictException(this.i18n.t('users.username_taken'));
          }

          if (currentUser.usernameUpdatedAt) {
            const daysSince =
              (Date.now() - currentUser.usernameUpdatedAt.getTime()) /
              (1000 * 60 * 60 * 24);
            if (daysSince < USERNAME_COOLDOWN_DAYS) {
              const daysLeft = Math.ceil(USERNAME_COOLDOWN_DAYS - daysSince);
              throw new BadRequestException(
                this.i18n.t('users.username_cooldown', {
                  args: {
                    cooldown: USERNAME_COOLDOWN_DAYS,
                    daysLeft,
                    count: daysLeft,
                  },
                })
              );
            }
          }
        }
        usernameChanged = true;
      }
    }

    let user;
    try {
      user = await this.prisma.user.update({
        where: { id },
        data: {
          ...(dto.firstName && { firstName: dto.firstName }),
          ...(dto.lastName && { lastName: dto.lastName }),
          ...(dto.email && { email: dto.email }),
          ...(dto.phone !== undefined && { phone: dto.phone || null }),
          ...(phoneChanged && { phoneVerifiedAt: null }),
          ...(dto.username !== undefined && { username: dto.username || null }),
          ...(usernameChanged && { usernameUpdatedAt: new Date() }),
          ...((dto as any).categoryId !== undefined && {
            categoryId: (dto as any).categoryId || null,
          }),
          ...(dto.country !== undefined && { country: dto.country || null }),
          ...(dto.state !== undefined && { state: dto.state || null }),
          ...(dto.city !== undefined && { city: dto.city || null }),
          ...(dto.municipality !== undefined && {
            municipality: dto.municipality || null,
          }),
          ...(dto.parish !== undefined && { parish: dto.parish || null }),
          ...(dto.latitude !== undefined && { latitude: dto.latitude ?? null }),
          ...(dto.longitude !== undefined && {
            longitude: dto.longitude ?? null,
          }),
        },
        include: { commerce: true, profileSettings: true },
      });
    } catch (err) {
      // Cierra la misma ventana de carrera que create() ya documenta: dos
      // requests cambiando a el mismo email/username en paralelo pueden
      // ambas pasar el pre-check de arriba; el constraint @unique es la
      // garantía real.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const target =
          (err.meta?.target as string[] | undefined)?.join(',') ?? '';
        if (target.includes('email'))
          throw new ConflictException(this.i18n.t('users.email_in_use'));
        if (target.includes('username'))
          throw new ConflictException(this.i18n.t('users.username_taken'));
      }
      throw err;
    }

    if (previousEmail) {
      this.mail
        .sendSecurityAlert(previousEmail, user.firstName, 'email_changed')
        .catch((err) => {
          this.logger.warn(
            `Failed to send email-changed security alert: ${err.message}`
          );
        });
    }

    const { password, twoFactorSecret, ...result } = user;
    await this.invalidateFindByIdCache(id);
    return result;
  }

  async checkUsernameAvailability(
    username: string,
    currentUserId: string
  ): Promise<{
    available: boolean;
    canChange: boolean;
    daysLeft: number;
    nextChangeAt: string | null;
  }> {
    const [existing, currentUser] = await Promise.all([
      this.prisma.user.findUnique({ where: { username } }),
      this.prisma.user.findUnique({ where: { id: currentUserId } }),
    ]);

    const available = !existing || existing.id === currentUserId;

    let canChange = true;
    let daysLeft = 0;
    let nextChangeAt: string | null = null;

    if (currentUser?.usernameUpdatedAt && username !== currentUser.username) {
      const daysSince =
        (Date.now() - currentUser.usernameUpdatedAt.getTime()) /
        (1000 * 60 * 60 * 24);
      if (daysSince < USERNAME_COOLDOWN_DAYS) {
        canChange = false;
        daysLeft = Math.ceil(USERNAME_COOLDOWN_DAYS - daysSince);
        const next = new Date(
          currentUser.usernameUpdatedAt.getTime() +
            USERNAME_COOLDOWN_DAYS * 24 * 60 * 60 * 1000
        );
        nextChangeAt = next.toISOString();
      }
    }

    return { available, canChange, daysLeft, nextChangeAt };
  }

  async updateAvatar(id: string, avatarUrl: string) {
    const user = await this.prisma.user.update({
      where: { id },
      data: { avatar: avatarUrl },
      include: { commerce: true },
    });
    const { password, twoFactorSecret, ...result } = user;
    await this.invalidateFindByIdCache(id);
    return result;
  }

  async changePassword(id: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException(this.i18n.t('users.not_found'));

    const valid = await bcrypt.compare(dto.currentPassword, user.password);
    if (!valid)
      throw new UnauthorizedException(
        this.i18n.t('users.current_password_incorrect')
      );

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        this.i18n.t('users.new_password_must_differ')
      );
    }

    const hashedPassword = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          password: hashedPassword,
          authVersion: { increment: 1 },
        },
      });

      // Revocar refresh tokens en la misma transacción que incrementa
      // authVersion, para que el cambio de contraseña sea atómico.
      await tx.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    await this.redis.del(userFindByIdCacheKey(id)).catch((error) => {
      this.logger.warn(
        'Could not clear cached user data after password change',
        error
      );
    });

    this.mail
      .sendSecurityAlert(user.email, user.firstName, 'password_changed')
      .catch((err) => {
        this.logger.warn(
          `Failed to send password-changed security alert: ${err.message}`
        );
      });

    return { message: this.i18n.t('users.password_updated') };
  }

  async getProfileCompletion(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        commerce: true,
      },
    });

    if (!user) {
      throw new NotFoundException(this.i18n.t('users.not_found'));
    }

    // Obtener información de categoría y subcategoría
    const category = user.categoryId
      ? await this.prisma.userCategory.findUnique({
          where: { id: user.categoryId },
        })
      : null;
    const subcategory = user.subcategoryId
      ? await this.prisma.userSubcategory.findUnique({
          where: { id: user.subcategoryId },
        })
      : null;

    // Verificar campos básicos del perfil
    const hasBasicInfo = !!(user.firstName && user.lastName && user.phone);

    // Verificar categoría y subcategoría
    const hasCategory = !!(user.categoryId && category);
    const hasSubcategory = !!(user.subcategoryId && subcategory);

    // Verificaciones específicas por rol/categoría. NORMAL no tiene
    // requisito de negocio adicional, ambos flags quedan en false.
    let hasBusinessSetup = false;
    let hasServicesSetup = false;

    // Role.COMMERCE/FREELANCER se fusionaron en Role.PROFESIONAL — la
    // distinción "es comercio vs es freelancer" ya no vive en role, vive en
    // UserProfile (ver AccountTypeResolver). isBusiness usa `!!user.commerce`
    // en vez del resolver porque acá lo que importa es si YA existe el
    // Commerce físico para chequear su completitud, no solo el perfil
    // BUSINESS aprobado (que puede estar activo un instante antes de que el
    // usuario cree su Commerce).
    const isBusiness = !!user.commerce;
    const accountType = await this.accountTypeResolver.resolve(userId);
    const isFreelancerProfile =
      !isBusiness && this.accountTypeResolver.isFreelancer(accountType);

    const profileContext = { hasBasicInfo, hasCategory, category };
    if (isBusiness) {
      hasBusinessSetup = (
        await this.commerceProfileCompletion.check(user, profileContext)
      ).isSetupComplete;
    } else if (isFreelancerProfile) {
      hasServicesSetup = (
        await this.freelancerProfileCompletion.check(user, profileContext)
      ).isSetupComplete;
    }

    // Calcular porcentaje de completitud
    const requiredFields = [
      hasBasicInfo,
      hasCategory,
      user.role === 'NORMAL' ? true : hasSubcategory, // NORMAL no requiere subcategoría
    ];

    if (isBusiness) {
      requiredFields.push(hasBusinessSetup);
    } else if (isFreelancerProfile) {
      requiredFields.push(hasServicesSetup);
    }

    const completedFields = requiredFields.filter(Boolean).length;
    const totalFields = requiredFields.length;
    const completionPercentage = Math.round(
      (completedFields / totalFields) * 100
    );

    const isComplete = completionPercentage === 100;

    return {
      isComplete,
      completionPercentage,
      missingFields: requiredFields
        .map((has, index) => {
          const fieldNames = [
            this.i18n.t('users.profile_completion.basic_info'),
            this.i18n.t('users.profile_completion.category'),
            this.i18n.t('users.profile_completion.subcategory'),
            this.i18n.t('users.profile_completion.business_setup'),
            this.i18n.t('users.profile_completion.services_setup'),
          ];
          return has ? null : fieldNames[index];
        })
        .filter(Boolean),
      hasBasicInfo,
      hasCategory,
      hasSubcategory,
      hasBusinessSetup,
      hasServicesSetup,
      role: user.role,
      category: category?.name,
    };
  }
}
