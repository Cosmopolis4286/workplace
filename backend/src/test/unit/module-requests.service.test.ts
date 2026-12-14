import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  MODULE_REQUEST_COOLDOWN_DAYS,
  ModuleRequestsService,
} from '../../domains/money/plans/module-requests.service';

describe('ModuleRequestsService', () => {
  const prisma: any = {
    moduleRequest: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn().mockResolvedValue({}),
    },
    user: { findUnique: jest.fn() },
    systemModule: { findUnique: jest.fn() },
  };
  const planLimits: any = {
    getLockedModules: jest.fn(),
    getSelectableModules: jest.fn(),
  };
  const notifications: any = { notifyAdminsPendingReview: jest.fn() };
  let service: ModuleRequestsService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.moduleRequest.upsert.mockResolvedValue({});
    prisma.moduleRequest.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue({
      firstName: 'Ana',
      lastName: 'Paz',
      commerce: { name: 'Arepas Ana' },
    });
    prisma.systemModule.findUnique.mockResolvedValue({ label: 'Servicios' });
    planLimits.getLockedModules.mockResolvedValue([
      { module: 'services', reason: 'RUBRO' },
      { module: 'jobs', reason: 'PLAN' },
    ]);
    planLimits.getSelectableModules.mockResolvedValue(['dashboard']);
    notifications.notifyAdminsPendingReview.mockResolvedValue(undefined);
    service = new ModuleRequestsService(
      prisma,
      planLimits,
      {} as any,
      notifications
    );
  });

  it('lista los bloqueados con su motivo y si ya los pidió', async () => {
    const at = new Date('2026-12-10T00:00:00Z');
    prisma.moduleRequest.findMany.mockResolvedValue([
      { module: 'services', requestedAt: at },
    ]);
    const { data } = await service.listLocked('u1');
    expect(data).toEqual([
      { module: 'services', reason: 'RUBRO', requestedAt: at },
      { module: 'jobs', reason: 'PLAN', requestedAt: null },
    ]);
  });

  it('guarda la solicitud y avisa a los admins con el nombre del comercio y el motivo', async () => {
    const res = await service.request('u1', 'services');
    expect(res.data.notified).toBe(true);
    expect(prisma.moduleRequest.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_module: { userId: 'u1', module: 'services' } },
        create: expect.objectContaining({
          reason: 'RUBRO',
          module: 'services',
        }),
      })
    );
    expect(notifications.notifyAdminsPendingReview).toHaveBeenCalledWith(
      'activar «Servicios» a Arepas Ana (su rubro no lo permite)',
      '/users/u1'
    );
  });

  it('sin comercio usa el nombre de la persona', async () => {
    prisma.user.findUnique.mockResolvedValue({
      firstName: 'Ana',
      lastName: 'Paz',
      commerce: null,
    });
    await service.request('u1', 'jobs');
    expect(notifications.notifyAdminsPendingReview).toHaveBeenCalledWith(
      expect.stringContaining('a Ana Paz (su plan no lo incluye)'),
      '/users/u1'
    );
  });

  it('una solicitud reciente no vuelve a avisar a los admins', async () => {
    const recent = new Date(Date.now() - 24 * 60 * 60 * 1000);
    prisma.moduleRequest.findUnique.mockResolvedValue({ requestedAt: recent });
    const res = await service.request('u1', 'services');
    expect(res.data).toEqual({ requestedAt: recent, notified: false });
    expect(prisma.moduleRequest.upsert).not.toHaveBeenCalled();
    expect(notifications.notifyAdminsPendingReview).not.toHaveBeenCalled();
  });

  it('pasado el plazo se puede volver a pedir', async () => {
    const old = new Date(
      Date.now() - (MODULE_REQUEST_COOLDOWN_DAYS + 1) * 24 * 60 * 60 * 1000
    );
    prisma.moduleRequest.findUnique.mockResolvedValue({ requestedAt: old });
    const res = await service.request('u1', 'services');
    expect(res.data.notified).toBe(true);
    expect(notifications.notifyAdminsPendingReview).toHaveBeenCalledTimes(1);
  });

  it('si ya tiene el módulo, responde que está incluido', async () => {
    planLimits.getSelectableModules.mockResolvedValue(['dashboard', 'menu']);
    await expect(service.request('u1', 'menu')).rejects.toBeInstanceOf(
      ConflictException
    );
    expect(prisma.moduleRequest.upsert).not.toHaveBeenCalled();
  });

  it('un módulo inexistente o no solicitable se rechaza', async () => {
    await expect(service.request('u1', 'no-existe')).rejects.toBeInstanceOf(
      BadRequestException
    );
  });

  it('un fallo al avisar no tumba la solicitud', async () => {
    notifications.notifyAdminsPendingReview.mockRejectedValue(new Error('x'));
    await expect(service.request('u1', 'services')).resolves.toBeDefined();
  });
});
