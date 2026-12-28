import {
  Inject,
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { assertBusinessText } from '../../../common/utils/business-text.util';
import {
  NotificationType,
  Prisma,
  ProfileStatus,
  ProfileType,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  Job,
  JobType,
  JobModality,
  JobStatus,
  JobApplication,
  JobApplicationStatus,
} from '@prisma/client';
import {
  normalizeTags,
  tagSearchCondition,
} from '../../../common/utils/tags.util';
import { searchTokens } from '../../../common/utils/search-tokens.util';
import {
  PlanLimitsFacade,
  PLAN_LIMITS_FACADE,
} from '../../money/plans/plan-limits.facade';
import {
  JOB_ALERT_MAX_LENGTH,
  JOB_ALERT_MIN_LENGTH,
  JOB_ALERTS_PER_USER,
  normalizeAlertQuery,
  usersToNotify,
} from './job-alerts.util';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import { CategoryScopeService } from '../../../common/category-scope/category-scope.service';
import {
  CreateApplicationDto,
  CreateJobCategoryDto,
  CreateJobDto,
  UpdateJobDto,
} from './dto/job.dto';

export interface JobWithEmployer extends Job {
  employer: {
    id: string;
    firstName: string;
    lastName: string;
    username: string | null;
    avatar: string | null;
    country: string | null;
    state: string | null;
    city: string | null;
    category: { name: string } | null;
    subcategory: { name: string } | null;
  };
  category: {
    id: string;
    name: string;
    color: string;
    icon: string | null;
  } | null;
  _count?: {
    applications: number;
  };
}

export type JobLocationTier =
  'parish' | 'city' | 'municipality' | 'state' | 'country';

export interface JobFilters {
  search?: string;
  categoryId?: string;
  type?: JobType;
  modality?: JobModality;
  employerId?: string;
  status?: JobStatus;
  country?: string;
  state?: string;
  city?: string;
  municipality?: string;
  parish?: string;
}

export interface JobQuery extends JobFilters {
  page?: number;
  limit?: number;
  sort?: 'relevance' | 'newest' | 'salary_asc' | 'salary_desc';
}

// Solo estos campos entran a la base desde el cuerpo de la petición. Aunque
// el DTO ya filtra, nunca se copia el objeto entero: `employerId`, `commerceId`,
// `id` o `createdAt` no pueden venir del cliente.
type JobFields = Partial<
  Pick<
    Prisma.JobUncheckedCreateInput,
    | 'title'
    | 'description'
    | 'requirements'
    | 'benefits'
    | 'salaryMin'
    | 'salaryMax'
    | 'salaryCurrency'
    | 'location'
    | 'type'
    | 'modality'
    | 'experienceLevel'
    | 'tags'
    | 'categoryId'
    | 'expiresAt'
  >
>;

function pickJobFields(dto: Partial<CreateJobDto>): JobFields {
  const data: JobFields = {};
  if (dto.title !== undefined) data.title = dto.title;
  if (dto.description !== undefined) data.description = dto.description;
  if (dto.requirements !== undefined) data.requirements = dto.requirements;
  if (dto.benefits !== undefined) data.benefits = dto.benefits;
  if (dto.salaryMin !== undefined) data.salaryMin = dto.salaryMin;
  if (dto.salaryMax !== undefined) data.salaryMax = dto.salaryMax;
  if (dto.salaryCurrency !== undefined) {
    data.salaryCurrency = dto.salaryCurrency;
  }
  if (dto.location !== undefined) data.location = dto.location;
  if (dto.type !== undefined) data.type = dto.type;
  if (dto.modality !== undefined) data.modality = dto.modality;
  if (dto.experienceLevel !== undefined) {
    data.experienceLevel = dto.experienceLevel;
  }
  if (dto.tags !== undefined) data.tags = normalizeTags(dto.tags) ?? [];
  if (dto.categoryId !== undefined) data.categoryId = dto.categoryId;
  if (dto.expiresAt !== undefined) data.expiresAt = new Date(dto.expiresAt);
  return data;
}

@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PLAN_LIMITS_FACADE) private readonly planLimits: PlanLimitsFacade,
    private readonly notifications: NotificationsService,
    private readonly categoryScope: CategoryScopeService
  ) {}

  // ─── Categories ─────────────────────────────────────────────────────────────

  // Sin usuario (búsqueda pública de empleos) o SUPERADMIN/ADMIN: todas las
  // categorías, sin filtrar — un candidato debe poder ver ofertas de
  // cualquier rubro. Con usuario y `scoped=true` (selector del formulario
  // "Nueva Vacante"), se filtra a las categorías cuyo userCategoryIds
  // incluye el rubro de quien publica (o no tiene scope configurado) — un
  // proveedor de Transporte no debería poder publicar una vacante bajo
  // "Contabilidad".
  async getCategories(user?: { id: string; role: string }, scoped = false) {
    const categories = await this.prisma.jobCategory.findMany({
      include: {
        _count: {
          select: { jobs: { where: { status: 'ACTIVE' } } },
        },
      },
      orderBy: { name: 'asc' },
    });

    const filtered =
      scoped && user && user.role !== 'SUPERADMIN' && user.role !== 'ADMIN'
        ? this.categoryScope.filterByCategory(
            categories,
            await this.categoryScope.getUserCategoryId(user.id)
          )
        : categories;

    return filtered.map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color,
      icon: c.icon,
      description: c.description,
      jobCount: c._count.jobs,
    }));
  }

  // ─── Categories (Admin CRUD) ──────────────────────────────────────────────────

  // Sin scope de rubro — el admin necesita ver/editar toda categoría,
  // incluidas las que aún no tienen ningún empleo activo.
  async getAdminCategories() {
    return this.prisma.jobCategory.findMany({ orderBy: { name: 'asc' } });
  }

  async createCategory(dto: CreateJobCategoryDto) {
    return this.prisma.jobCategory.create({ data: dto });
  }

  async updateCategory(id: string, dto: Partial<CreateJobCategoryDto>) {
    return this.prisma.jobCategory.update({ where: { id }, data: dto });
  }

  async deleteCategory(id: string) {
    await this.prisma.jobCategory.delete({ where: { id } });
  }

  // ─── Tags (Public) ──────────────────────────────────────────────────────────

  // Top tags reales (por frecuencia de uso) entre empleos activos, opcionalmente
  // filtrados por substring `q` para autocompletado. Solo se trae la columna
  // `tags` (liviana) y el conteo se hace en memoria — evita tener que mantener
  // una tabla maestra de tags separada solo para esta sugerencia.
  async getPopularTags(
    q?: string,
    limit = 20
  ): Promise<{ tag: string; count: number }[]> {
    const jobs = await this.prisma.job.findMany({
      where: { status: 'ACTIVE' },
      select: { tags: true },
    });
    const counts = new Map<string, number>();
    for (const job of jobs) {
      for (const tag of job.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    const query = q?.trim().toLowerCase();
    return Array.from(counts.entries())
      .filter(([tag]) => !query || tag.includes(query))
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([tag, count]) => ({ tag, count }));
  }

  // ─── Jobs CRUD ──────────────────────────────────────────────────────────────

  async createJob(userId: string, dto: CreateJobDto): Promise<Job> {
    assertBusinessText(dto.title, dto.description);
    this.assertSalaryRange(dto.salaryMin, dto.salaryMax);
    await this.planLimits.assertJobLimit(userId);
    const job = await this.prisma.job.create({
      data: {
        title: dto.title,
        description: dto.description,
        ...pickJobFields(dto),
        employerId: userId,
      },
    });
    // Avisar a quienes guardaron una alerta es un extra: nunca debe frenar ni romper la publicación.
    if (job.status === 'ACTIVE') this.notifyJobAlerts(job).catch(() => {});
    return job;
  }

  // ─── Alertas de empleo («avísame cuando haya») ──────────────────────────────

  async listAlerts(userId: string) {
    const data = await this.prisma.jobAlert.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, query: true, createdAt: true },
    });
    return { data, max: JOB_ALERTS_PER_USER };
  }

  /** Idempotente: guardar dos veces la misma búsqueda devuelve la que ya existe. */
  async createAlert(userId: string, rawQuery: string) {
    const query = normalizeAlertQuery(rawQuery);
    if (
      query.length < JOB_ALERT_MIN_LENGTH ||
      query.length > JOB_ALERT_MAX_LENGTH
    )
      throw new BadRequestException(
        `Escribe entre ${JOB_ALERT_MIN_LENGTH} y ${JOB_ALERT_MAX_LENGTH} caracteres.`
      );
    const existing = await this.prisma.jobAlert.findUnique({
      where: { userId_query: { userId, query } },
      select: { id: true, query: true, createdAt: true },
    });
    if (existing) return { data: existing };
    const count = await this.prisma.jobAlert.count({ where: { userId } });
    if (count >= JOB_ALERTS_PER_USER)
      throw new ConflictException(
        `Ya tienes ${JOB_ALERTS_PER_USER} alertas. Quita una para guardar otra.`
      );
    const data = await this.prisma.jobAlert.create({
      data: { userId, query },
      select: { id: true, query: true, createdAt: true },
    });
    return { data };
  }

  async deleteAlert(userId: string, id: string) {
    const { count } = await this.prisma.jobAlert.deleteMany({
      where: { id, userId },
    });
    if (!count) throw new NotFoundException('Alerta no encontrada');
  }

  /** Avisa a quienes guardaron una búsqueda que este empleo cumple (una vez por persona). */
  private async notifyJobAlerts(job: Job) {
    const alerts = await this.prisma.jobAlert.findMany({
      where: { userId: { not: job.employerId } },
      take: 2000,
      select: { id: true, userId: true, query: true },
    });
    const targets = usersToNotify(alerts, {
      title: job.title,
      description: job.description,
      tags: job.tags,
      location: job.location,
    });
    if (!targets.length) return;
    await Promise.allSettled(
      targets.map((t) =>
        this.notifications.createForUser(t.userId, {
          type: NotificationType.ACTIVITY,
          title: 'Nuevo empleo que te puede interesar',
          message: `${job.title} — coincide con tu alerta «${t.query}»`,
          link: `/s?tab=empleos&q=${encodeURIComponent(t.query)}`,
          metadata: { jobId: job.id, jobAlertId: t.alertId },
        })
      )
    );
    await this.prisma.jobAlert.updateMany({
      where: { id: { in: targets.map((t) => t.alertId) } },
      data: { lastNotifiedAt: new Date() },
    });
  }

  private assertSalaryRange(min?: number, max?: number) {
    if (min !== undefined && max !== undefined && max < min) {
      throw new BadRequestException(
        'El sueldo máximo no puede ser menor que el mínimo'
      );
    }
  }

  async updateJob(
    jobId: string,
    userId: string,
    dto: UpdateJobDto
  ): Promise<Job> {
    assertBusinessText(dto.title, dto.description);
    const job = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('Empleo no encontrado');
    if (job.employerId !== userId)
      throw new ForbiddenException('No tienes permiso para editar este empleo');

    this.assertSalaryRange(
      dto.salaryMin ?? (job.salaryMin ? Number(job.salaryMin) : undefined),
      dto.salaryMax ?? (job.salaryMax ? Number(job.salaryMax) : undefined)
    );
    return this.prisma.job.update({
      where: { id: jobId },
      data: {
        ...pickJobFields(dto),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
    });
  }

  async deleteJob(jobId: string, userId: string): Promise<void> {
    const job = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('Empleo no encontrado');
    if (job.employerId !== userId)
      throw new ForbiddenException(
        'No tienes permiso para eliminar este empleo'
      );

    await this.prisma.job.delete({ where: { id: jobId } });
  }

  // ─── Job Catalog (Public) ───────────────────────────────────────────────────

  private readonly catalogJobInclude = {
    employer: {
      select: {
        id: true,
        firstName: true,
        lastName: true,
        username: true,
        avatar: true,
        country: true,
        state: true,
        city: true,
        category: { select: { name: true } },
        subcategory: { select: { name: true } },
      },
    },
    category: {
      select: {
        id: true,
        name: true,
        color: true,
        icon: true,
      },
    },
    _count: { select: { applications: true } },
  } as const;

  async getCatalogJobs(query: JobQuery): Promise<{
    data: JobWithEmployer[];
    total: number;
    totalPages: number;
    locationTier?: JobLocationTier | null;
  }> {
    const {
      search,
      categoryId,
      type,
      modality,
      sort = 'relevance',
      country,
      state,
      city,
      municipality,
      parish,
    } = query;
    const page = Number(query.page) || 1;
    const limit = Math.min(48, Math.max(1, Number(query.limit) || 16));

    // Público: solo ofertas activas de cuentas activas. El `status` que llegue
    // en la consulta se ignora (antes cualquiera listaba pausados y cerrados).
    const where: any = { status: 'ACTIVE', employer: { isActive: true } };

    // Cada palabra debe aparecer en algún campo, en cualquier orden:
    // "cajero caracas" encuentra "Cajero" ubicado en "Caracas".
    const tokens = search ? searchTokens(search.slice(0, 100)) : [];
    if (tokens.length) {
      where.AND = tokens.map((token) => ({
        OR: [
          { title: { contains: token, mode: 'insensitive' } },
          { description: { contains: token, mode: 'insensitive' } },
          { tags: tagSearchCondition(token) },
          { location: { contains: token, mode: 'insensitive' } },
        ],
      }));
    }

    if (categoryId) where.categoryId = categoryId;
    if (type) where.type = type;
    if (modality) where.modality = modality;

    const orderBy: any = {};
    switch (sort) {
      case 'newest':
        orderBy.createdAt = 'desc';
        break;
      case 'salary_asc':
        orderBy.salaryMin = 'asc';
        break;
      case 'salary_desc':
        orderBy.salaryMax = 'desc';
        break;
      default:
        orderBy.createdAt = 'desc';
    }

    if (parish || city || municipality || state || country) {
      return this.getCatalogJobsNearMe(
        where,
        { country, state, city, municipality, parish },
        page,
        limit,
        orderBy
      );
    }

    const [jobs, total] = await Promise.all([
      this.prisma.job.findMany({
        where,
        include: this.catalogJobInclude,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.job.count({ where }),
    ]);

    return {
      data: jobs as JobWithEmployer[],
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Filtra empleos por ubicación del empleador con fallback en cascada:
   * parroquia → ciudad → municipio → estado → país (solo los niveles pedidos).
   */
  private async getCatalogJobsNearMe(
    baseWhere: any,
    location: {
      country?: string;
      state?: string;
      city?: string;
      municipality?: string;
      parish?: string;
    },
    page: number,
    limit: number,
    orderBy: any
  ): Promise<{
    data: JobWithEmployer[];
    total: number;
    totalPages: number;
    locationTier: JobLocationTier | null;
  }> {
    const { country, state, city, municipality, parish } = location;
    const skip = (page - 1) * limit;

    const tiers: { tier: JobLocationTier; employer: any }[] = [];
    if (parish)
      tiers.push({
        tier: 'parish',
        employer: { parish: { equals: parish, mode: 'insensitive' } },
      });
    if (city)
      tiers.push({
        tier: 'city',
        employer: { city: { equals: city, mode: 'insensitive' } },
      });
    if (municipality)
      tiers.push({
        tier: 'municipality',
        employer: {
          municipality: { equals: municipality, mode: 'insensitive' },
        },
      });
    if (state)
      tiers.push({
        tier: 'state',
        employer: { state: { equals: state, mode: 'insensitive' } },
      });
    if (country)
      tiers.push({
        tier: 'country',
        employer: { country: { equals: country, mode: 'insensitive' } },
      });

    for (const { tier, employer } of tiers) {
      const where = { ...baseWhere, employer };
      const [jobs, total] = await Promise.all([
        this.prisma.job.findMany({
          where,
          include: this.catalogJobInclude,
          orderBy,
          skip,
          take: limit,
        }),
        this.prisma.job.count({ where }),
      ]);
      if (total > 0) {
        return {
          data: jobs as JobWithEmployer[],
          total,
          totalPages: Math.ceil(total / limit),
          locationTier: tier,
        };
      }
    }

    return { data: [], total: 0, totalPages: 0, locationTier: null };
  }

  async getJobById(jobId: string): Promise<JobWithEmployer | null> {
    // Público: solo las ofertas activas (los borradores, pausados y cerrados
    // los ve únicamente su dueño desde "mis empleos").
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, status: 'ACTIVE', employer: { isActive: true } },
      include: {
        employer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            username: true,
            avatar: true,
            category: { select: { name: true } },
            subcategory: { select: { name: true } },
          },
        },
        category: {
          select: {
            id: true,
            name: true,
            color: true,
            icon: true,
          },
        },
        _count: { select: { applications: true } },
      },
    });

    return job as JobWithEmployer | null;
  }

  // ─── My Jobs (Employer) ─────────────────────────────────────────────────────

  async getMyJobs(userId: string): Promise<JobWithEmployer[]> {
    const jobs = await this.prisma.job.findMany({
      where: { employerId: userId },
      include: {
        employer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            username: true,
            avatar: true,
            category: { select: { name: true } },
            subcategory: { select: { name: true } },
          },
        },
        category: {
          select: {
            id: true,
            name: true,
            color: true,
            icon: true,
          },
        },
        _count: { select: { applications: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return jobs as JobWithEmployer[];
  }

  async getMyJobsStats(userId: string) {
    const grouped = await this.prisma.job.groupBy({
      by: ['status'],
      where: { employerId: userId },
      _count: { _all: true },
    });
    const counts: Record<string, number> = {
      ACTIVE: 0,
      PAUSED: 0,
      INACTIVE: 0,
      CLOSED: 0,
    };
    for (const g of grouped) counts[g.status] = g._count._all;
    const total =
      counts.ACTIVE + counts.PAUSED + counts.INACTIVE + counts.CLOSED;
    return {
      total,
      activos: counts.ACTIVE,
      pausados: counts.PAUSED,
      inactivos: counts.INACTIVE,
      cerrados: counts.CLOSED,
    };
  }

  // ─── Applications ───────────────────────────────────────────────────────────

  async createApplication(
    userId: string,
    dto: CreateApplicationDto
  ): Promise<JobApplication> {
    const job = await this.prisma.job.findUnique({
      where: { id: dto.jobId },
      include: { employer: { select: { isActive: true } } },
    });
    if (!job || !job.employer.isActive) {
      throw new NotFoundException('Empleo no encontrado');
    }
    if (job.employerId === userId)
      throw new ForbiddenException('No puedes aplicar a tu propio empleo');
    // Postularse es una acción personal: exige el perfil de Candidato de
    // empleo (se activa solo, sin aprobación; el frontend lo ofrece en el
    // momento). Aplica igual a quien ya tiene perfil de Negocio o Profesional.
    const candidate = await this.prisma.userProfile.findFirst({
      where: {
        userId,
        type: ProfileType.JOB_SEEKER,
        status: ProfileStatus.ACTIVE,
      },
      select: { id: true },
    });
    if (!candidate) {
      throw new ForbiddenException(
        'Activa tu perfil de Candidato de empleo para postularte'
      );
    }
    if (job.status !== 'ACTIVE')
      throw new ForbiddenException('Este empleo no está activo');
    // El empleador no ve el contacto de la cuenta: solo el que el candidato
    // decide compartir al postularse. Sin ninguno no podría responderle.
    if (!dto.phone?.trim() && !dto.email?.trim()) {
      throw new BadRequestException(
        'Indica un teléfono o un correo para que el empleador pueda contactarte'
      );
    }

    let application: JobApplication;
    try {
      application = await this.prisma.jobApplication.create({
        data: {
          jobId: dto.jobId,
          applicantId: userId,
          coverLetter: dto.coverLetter,
          phone: dto.phone,
          email: dto.email,
        },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Ya aplicaste a este empleo');
      }
      throw e;
    }

    const applicant = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, lastName: true },
    });
    const applicantName = applicant
      ? `${applicant.firstName} ${applicant.lastName}`
      : 'Un candidato';
    this.notifications
      .notifyNewJobApplication(job.employerId, applicantName, job.title)
      .catch(() => {});

    return application;
  }

  async getMyApplications(userId: string) {
    const applications = await this.prisma.jobApplication.findMany({
      where: { applicantId: userId },
      include: {
        job: {
          include: {
            employer: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                username: true,
                avatar: true,
              },
            },
            category: {
              select: {
                id: true,
                name: true,
                color: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return applications;
  }

  async getJobApplications(jobId: string, employerId: string) {
    const job = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('Empleo no encontrado');
    if (job.employerId !== employerId)
      throw new ForbiddenException(
        'No tienes permiso para ver estas aplicaciones'
      );

    const applications = await this.prisma.jobApplication.findMany({
      where: { jobId },
      include: {
        applicant: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            username: true,
            avatar: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return applications;
  }

  async updateApplicationStatus(
    applicationId: string,
    employerId: string,
    status: JobApplicationStatus
  ): Promise<JobApplication> {
    const application = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      include: {
        job: {
          include: {
            employer: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });
    if (!application) throw new NotFoundException('Aplicación no encontrada');
    if (application.job.employerId !== employerId) {
      throw new ForbiddenException(
        'No tienes permiso para actualizar esta aplicación'
      );
    }

    // Mismo estado: no hay nada que cambiar ni que avisar al candidato (antes
    // aceptar dos veces le mandaba el aviso dos veces).
    if (application.status === status) return application;

    const updated = await this.prisma.jobApplication.update({
      where: { id: applicationId },
      data: { status },
    });

    if (status === 'ACCEPTED' || status === 'REJECTED') {
      const employerName = `${application.job.employer.firstName} ${application.job.employer.lastName}`;
      this.notifications
        .notifyJobApplicationStatusChanged(
          application.applicantId,
          employerName,
          application.job.title,
          status
        )
        .catch(() => {});
    }

    return updated;
  }

  // ─── Statistics ─────────────────────────────────────────────────────────────

  async getCatalogStats() {
    const [total, employers] = await Promise.all([
      this.prisma.job.count({ where: { status: 'ACTIVE' } }),
      this.prisma.job.groupBy({
        by: ['employerId'],
        where: { status: 'ACTIVE' },
        _count: { employerId: true },
      }),
    ]);

    return {
      total,
      employers: employers.length,
    };
  }
}
