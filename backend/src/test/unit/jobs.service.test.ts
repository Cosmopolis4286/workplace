import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateApplicationDto,
  CreateJobDto,
  UpdateApplicationStatusDto,
  UpdateJobDto,
} from '../../domains/platform/jobs/dto/job.dto';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { JobsService } from '../../domains/platform/jobs/jobs.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  PLAN_LIMITS_FACADE,
  PlanLimitsFacade,
} from '../../domains/money/plans/plan-limits.facade';
import { NotificationsService } from '../../domains/engagement/notifications/notifications.service';
import { CategoryScopeService } from '../../common/category-scope/category-scope.service';

describe('JobsService', () => {
  let service: JobsService;
  let mockPrismaService: any;
  let mockPlanLimits: Partial<PlanLimitsFacade>;
  let mockNotificationsService: Partial<NotificationsService>;

  const EMPLOYER_ID = 'employer-1';
  const APPLICANT_ID = 'applicant-1';
  const JOB_ID = 'job-1';
  const APPLICATION_ID = 'application-1';

  function baseJob(overrides: Partial<any> = {}) {
    return {
      id: JOB_ID,
      title: 'Diseñador gráfico',
      employerId: EMPLOYER_ID,
      status: 'ACTIVE',
      employer: { isActive: true },
      ...overrides,
    };
  }

  beforeEach(async () => {
    mockPrismaService = {
      job: {
        create: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        update: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
      },
      userProfile: { findFirst: jest.fn().mockResolvedValue({ id: 'p-js' }) },
      jobApplication: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      jobCategory: {
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      user: { findUnique: jest.fn() },
    };
    mockPlanLimits = {
      assertJobLimit: jest.fn().mockResolvedValue(undefined),
    };
    mockNotificationsService = {
      notifyNewJobApplication: jest.fn().mockResolvedValue(undefined),
      notifyJobApplicationStatusChanged: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JobsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: PLAN_LIMITS_FACADE, useValue: mockPlanLimits },
        { provide: NotificationsService, useValue: mockNotificationsService },
        {
          provide: CategoryScopeService,
          useValue: {
            isVisibleForCategory: jest.fn(),
            filterByCategory: jest.fn(),
            getUserCategoryId: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<JobsService>(JobsService);
  });

  describe('createJob', () => {
    it('verifica el límite de plan antes de crear', async () => {
      mockPrismaService.job.create.mockResolvedValue(baseJob());

      await service.createJob(EMPLOYER_ID, {
        title: 'X',
        description: 'Y',
      } as any);

      expect(mockPlanLimits.assertJobLimit).toHaveBeenCalledWith(EMPLOYER_ID);
      expect(mockPrismaService.job.create).toHaveBeenCalled();
    });

    it('propaga el error si se alcanzó el límite de plan', async () => {
      (mockPlanLimits.assertJobLimit as jest.Mock).mockRejectedValue(
        new ForbiddenException('límite alcanzado')
      );

      await expect(
        service.createJob(EMPLOYER_ID, { title: 'X', description: 'Y' } as any)
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockPrismaService.job.create).not.toHaveBeenCalled();
    });
  });

  describe('createApplication', () => {
    it('lanza NotFoundException si el empleo no existe', async () => {
      mockPrismaService.job.findUnique.mockResolvedValue(null);

      await expect(
        service.createApplication(APPLICANT_ID, { jobId: JOB_ID })
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rechaza aplicar a tu propio empleo', async () => {
      mockPrismaService.job.findUnique.mockResolvedValue(
        baseJob({ employerId: APPLICANT_ID })
      );

      await expect(
        service.createApplication(APPLICANT_ID, { jobId: JOB_ID })
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rechaza aplicar a un empleo que no está activo', async () => {
      mockPrismaService.job.findUnique.mockResolvedValue(
        baseJob({ status: 'CLOSED' })
      );

      await expect(
        service.createApplication(APPLICANT_ID, { jobId: JOB_ID })
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('exige el perfil de Candidato de empleo activo para postularse', async () => {
      mockPrismaService.job.findUnique.mockResolvedValue(baseJob());
      mockPrismaService.userProfile.findFirst.mockResolvedValue(null);

      await expect(
        service.createApplication(APPLICANT_ID, {
          jobId: JOB_ID,
          phone: '04141234567',
        })
      ).rejects.toThrow('Activa tu perfil de Candidato de empleo');
      expect(mockPrismaService.jobApplication.create).not.toHaveBeenCalled();
      expect(mockPrismaService.userProfile.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: APPLICANT_ID,
            type: 'JOB_SEEKER',
            status: 'ACTIVE',
          },
        })
      );
    });

    it('crea la aplicación y notifica al empleador', async () => {
      mockPrismaService.job.findUnique.mockResolvedValue(baseJob());
      mockPrismaService.jobApplication.create.mockResolvedValue({
        id: APPLICATION_ID,
        jobId: JOB_ID,
        applicantId: APPLICANT_ID,
      });
      mockPrismaService.user.findUnique.mockResolvedValue({
        firstName: 'Ana',
        lastName: 'Pérez',
      });

      const result = await service.createApplication(APPLICANT_ID, {
        jobId: JOB_ID,
        phone: '04141234567',
      });

      expect(result.id).toBe(APPLICATION_ID);
      expect(
        mockNotificationsService.notifyNewJobApplication
      ).toHaveBeenCalledWith(EMPLOYER_ID, 'Ana Pérez', 'Diseñador gráfico');
    });

    it('convierte el error de unicidad (P2002) en ConflictException con mensaje claro', async () => {
      mockPrismaService.job.findUnique.mockResolvedValue(baseJob());
      mockPrismaService.jobApplication.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '5.22.0',
        })
      );

      await expect(
        service.createApplication(APPLICANT_ID, {
          jobId: JOB_ID,
          email: 'ana@correo.com',
        })
      ).rejects.toBeInstanceOf(ConflictException);
      expect(
        mockNotificationsService.notifyNewJobApplication
      ).not.toHaveBeenCalled();
    });
  });

  describe('updateApplicationStatus', () => {
    function baseApplication(overrides: Partial<any> = {}) {
      return {
        id: APPLICATION_ID,
        applicantId: APPLICANT_ID,
        job: {
          id: JOB_ID,
          title: 'Diseñador gráfico',
          employerId: EMPLOYER_ID,
          employer: { firstName: 'Carlos', lastName: 'Gómez' },
        },
        ...overrides,
      };
    }

    it('lanza NotFoundException si la aplicación no existe', async () => {
      mockPrismaService.jobApplication.findUnique.mockResolvedValue(null);

      await expect(
        service.updateApplicationStatus(
          APPLICATION_ID,
          EMPLOYER_ID,
          'ACCEPTED' as any
        )
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rechaza si quien actualiza no es el empleador dueño del job', async () => {
      mockPrismaService.jobApplication.findUnique.mockResolvedValue(
        baseApplication()
      );

      await expect(
        service.updateApplicationStatus(
          APPLICATION_ID,
          'otro-usuario',
          'ACCEPTED' as any
        )
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('notifica al aplicante cuando el estado es ACCEPTED', async () => {
      mockPrismaService.jobApplication.findUnique.mockResolvedValue(
        baseApplication()
      );
      mockPrismaService.jobApplication.update.mockResolvedValue(
        baseApplication({ status: 'ACCEPTED' })
      );

      await service.updateApplicationStatus(
        APPLICATION_ID,
        EMPLOYER_ID,
        'ACCEPTED' as any
      );

      expect(
        mockNotificationsService.notifyJobApplicationStatusChanged
      ).toHaveBeenCalledWith(
        APPLICANT_ID,
        'Carlos Gómez',
        'Diseñador gráfico',
        'ACCEPTED'
      );
    });

    it('notifica al aplicante cuando el estado es REJECTED', async () => {
      mockPrismaService.jobApplication.findUnique.mockResolvedValue(
        baseApplication()
      );
      mockPrismaService.jobApplication.update.mockResolvedValue(
        baseApplication({ status: 'REJECTED' })
      );

      await service.updateApplicationStatus(
        APPLICATION_ID,
        EMPLOYER_ID,
        'REJECTED' as any
      );

      expect(
        mockNotificationsService.notifyJobApplicationStatusChanged
      ).toHaveBeenCalledWith(
        APPLICANT_ID,
        'Carlos Gómez',
        'Diseñador gráfico',
        'REJECTED'
      );
    });

    it('no notifica en transiciones intermedias (SEEN, IN_PROGRESS)', async () => {
      mockPrismaService.jobApplication.findUnique.mockResolvedValue(
        baseApplication()
      );
      mockPrismaService.jobApplication.update.mockResolvedValue(
        baseApplication({ status: 'SEEN' })
      );

      await service.updateApplicationStatus(
        APPLICATION_ID,
        EMPLOYER_ID,
        'SEEN' as any
      );

      expect(
        mockNotificationsService.notifyJobApplicationStatusChanged
      ).not.toHaveBeenCalled();
    });
  });

  describe('admin categories CRUD', () => {
    it('getAdminCategories devuelve todas las categorías sin filtrar por rubro', async () => {
      mockPrismaService.jobCategory.findMany.mockResolvedValue([
        { id: 'c1', name: 'Tecnología', userCategoryIds: [] },
      ]);

      const result = await service.getAdminCategories();

      expect(result).toEqual([
        { id: 'c1', name: 'Tecnología', userCategoryIds: [] },
      ]);
      expect(mockPrismaService.jobCategory.findMany).toHaveBeenCalledWith({
        orderBy: { name: 'asc' },
      });
    });

    it('createCategory pasa el dto (incluido userCategoryIds) directo a Prisma', async () => {
      const dto = { name: 'Tecnología', icon: '💻', userCategoryIds: ['uc-1'] };
      mockPrismaService.jobCategory.create.mockResolvedValue({
        id: 'c1',
        ...dto,
      });

      const result = await service.createCategory(dto);

      expect(mockPrismaService.jobCategory.create).toHaveBeenCalledWith({
        data: dto,
      });
      expect(result).toEqual({ id: 'c1', ...dto });
    });

    it('updateCategory permite actualizar solo userCategoryIds sin tocar el resto', async () => {
      mockPrismaService.jobCategory.update.mockResolvedValue({
        id: 'c1',
        userCategoryIds: ['uc-2'],
      });

      await service.updateCategory('c1', { userCategoryIds: ['uc-2'] });

      expect(mockPrismaService.jobCategory.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { userCategoryIds: ['uc-2'] },
      });
    });

    it('deleteCategory elimina por id', async () => {
      mockPrismaService.jobCategory.delete.mockResolvedValue({ id: 'c1' });

      await service.deleteCategory('c1');

      expect(mockPrismaService.jobCategory.delete).toHaveBeenCalledWith({
        where: { id: 'c1' },
      });
    });
  });

  describe('mass assignment: el cuerpo no escribe campos ajenos', () => {
    // Misma configuración que main.ts.
    const errorsFor = async (cls: any, body: object) =>
      validate(plainToInstance(cls, body) as object, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });

    it('el DTO rechaza employerId, commerceId, id y createdAt', async () => {
      for (const forbidden of ['employerId', 'commerceId', 'id', 'createdAt']) {
        const errors = await errorsFor(UpdateJobDto, { [forbidden]: 'x' });
        expect(errors.length).toBeGreaterThan(0);
      }
      const errors = await errorsFor(CreateJobDto, {
        title: 'Plomero',
        description: 'Se busca plomero con experiencia',
        employerId: 'victima',
      });
      expect(errors.length).toBeGreaterThan(0);
    });

    it('acepta lo que manda el formulario y valida tamaños y enums', async () => {
      expect(
        await errorsFor(CreateJobDto, {
          title: 'Plomero',
          description: 'Se busca plomero con experiencia',
          salaryMin: 100,
          type: 'FULL_TIME',
          tags: ['plomería'],
        })
      ).toHaveLength(0);
      expect(
        (await errorsFor(CreateJobDto, { title: 'x', description: 'corta' }))
          .length
      ).toBeGreaterThan(0);
      expect(
        (
          await errorsFor(CreateJobDto, {
            title: 'Plomero',
            description: 'a'.repeat(5001),
          })
        ).length
      ).toBeGreaterThan(0);
      expect(
        (await errorsFor(UpdateJobDto, { status: 'HACKED' })).length
      ).toBeGreaterThan(0);
      expect(
        (await errorsFor(UpdateApplicationStatusDto, { status: 'X' })).length
      ).toBeGreaterThan(0);
      expect(
        (
          await errorsFor(CreateApplicationDto, {
            jobId: 'no-uuid',
            coverLetter: 'a'.repeat(3001),
          })
        ).length
      ).toBeGreaterThan(0);
    });

    it('aunque llegue un campo ajeno, el servicio no lo copia a la base', async () => {
      mockPrismaService.job.findUnique.mockResolvedValue(baseJob());
      await service.updateJob(JOB_ID, EMPLOYER_ID, {
        title: 'Nuevo',
        employerId: 'victima',
        id: 'forzado',
      } as any);
      const updated = mockPrismaService.job.update.mock.calls[0][0].data;
      expect(updated).toEqual({ title: 'Nuevo' });

      await service.createJob(EMPLOYER_ID, {
        title: 'T',
        description: 'D',
        commerceId: 'ajeno',
        id: 'forzado',
        status: 'CLOSED',
      } as any);
      const created = mockPrismaService.job.create.mock.calls[0][0].data;
      expect(created.employerId).toBe(EMPLOYER_ID);
      expect(created).not.toHaveProperty('commerceId');
      expect(created).not.toHaveProperty('id');
      expect(created).not.toHaveProperty('status');
    });

    it('el sueldo máximo no puede ser menor que el mínimo', async () => {
      await expect(
        service.createJob(EMPLOYER_ID, {
          title: 'T',
          description: 'D',
          salaryMin: 500,
          salaryMax: 100,
        } as any)
      ).rejects.toThrow('sueldo máximo');
    });
  });

  describe('getJobById', () => {
    it('solo devuelve ofertas activas', async () => {
      mockPrismaService.job.findFirst.mockResolvedValue(null);
      await service.getJobById(JOB_ID);
      expect(mockPrismaService.job.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: JOB_ID,
            status: 'ACTIVE',
            employer: { isActive: true },
          },
        })
      );
    });
  });

  describe('empleos de cuentas suspendidas y catálogo público', () => {
    it('no se puede aplicar a un empleo cuyo empleador está suspendido', async () => {
      mockPrismaService.job.findUnique.mockResolvedValue(
        baseJob({ employer: { isActive: false } })
      );
      await expect(
        service.createApplication(APPLICANT_ID, { jobId: JOB_ID } as any)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockPrismaService.jobApplication.create).not.toHaveBeenCalled();
    });

    it('el catálogo ignora el status de la consulta y solo lista activos', async () => {
      mockPrismaService.job.findMany = jest.fn().mockResolvedValue([]);
      mockPrismaService.job.count = jest.fn().mockResolvedValue(0);
      await service.getCatalogJobs({ status: 'CLOSED', limit: 100000 } as any);
      const call = mockPrismaService.job.findMany.mock.calls[0][0];
      expect(call.where).toEqual(
        expect.objectContaining({
          status: 'ACTIVE',
          employer: { isActive: true },
        })
      );
      expect(call.take).toBe(48);
    });

    it('la búsqueda exige cada palabra en algún campo (AND de ORs)', async () => {
      mockPrismaService.job.findMany = jest.fn().mockResolvedValue([]);
      mockPrismaService.job.count = jest.fn().mockResolvedValue(0);
      await service.getCatalogJobs({ search: 'cajero caracas' } as any);
      const where = mockPrismaService.job.findMany.mock.calls[0][0].where;
      expect(where.AND).toHaveLength(2);
      expect(where.AND[1].OR).toContainEqual({
        location: { contains: 'caracas', mode: 'insensitive' },
      });
      expect(where.OR).toBeUndefined();
    });

    it('la parroquia filtra primero y, sin resultados, sube al municipio', async () => {
      mockPrismaService.job.findMany = jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: 'j1' }]);
      mockPrismaService.job.count = jest
        .fn()
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(1);
      const res: any = await service.getCatalogJobs({
        parish: 'Sierra Imataca',
        municipality: 'Casacoima',
        state: 'Delta Amacuro',
      } as any);
      const calls = mockPrismaService.job.findMany.mock.calls;
      expect(calls[0][0].where.employer).toEqual({
        parish: { equals: 'Sierra Imataca', mode: 'insensitive' },
      });
      expect(calls[1][0].where.employer).toEqual({
        municipality: { equals: 'Casacoima', mode: 'insensitive' },
      });
      expect(res.locationTier).toBe('municipality');
    });
  });

  describe('postulaciones: contacto y avisos', () => {
    it('exige al menos un teléfono o correo para poder responderle', async () => {
      mockPrismaService.job.findUnique.mockResolvedValue(baseJob());
      await expect(
        service.createApplication(APPLICANT_ID, {
          jobId: JOB_ID,
          phone: '  ',
        } as any)
      ).rejects.toThrow('teléfono o un correo');
      expect(mockPrismaService.jobApplication.create).not.toHaveBeenCalled();
    });

    it('el empleador no recibe el teléfono ni el correo de la cuenta del candidato', async () => {
      mockPrismaService.job.findUnique.mockResolvedValue(baseJob());
      mockPrismaService.jobApplication.findMany = jest
        .fn()
        .mockResolvedValue([]);
      await service.getJobApplications(JOB_ID, EMPLOYER_ID);
      const select =
        mockPrismaService.jobApplication.findMany.mock.calls[0][0].include
          .applicant.select;
      expect(select).not.toHaveProperty('email');
      expect(select).not.toHaveProperty('phone');
    });

    it('repetir el mismo estado no cambia nada ni vuelve a avisar', async () => {
      mockPrismaService.jobApplication.findUnique.mockResolvedValue({
        id: APPLICATION_ID,
        applicantId: APPLICANT_ID,
        status: 'ACCEPTED',
        job: {
          id: JOB_ID,
          title: 'Diseñador gráfico',
          employerId: EMPLOYER_ID,
          employer: { firstName: 'Carlos', lastName: 'Gómez' },
        },
      });
      await service.updateApplicationStatus(
        APPLICATION_ID,
        EMPLOYER_ID,
        'ACCEPTED' as any
      );
      expect(mockPrismaService.jobApplication.update).not.toHaveBeenCalled();
      expect(
        mockNotificationsService.notifyJobApplicationStatusChanged
      ).not.toHaveBeenCalled();
    });
  });
});
