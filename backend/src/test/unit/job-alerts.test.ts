import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { JobsService } from '../../domains/platform/jobs/jobs.service';
import {
  JOB_ALERTS_PER_USER,
  alertTokens,
  jobMatchesAlert,
  normalizeAlertQuery,
  usersToNotify,
} from '../../domains/platform/jobs/job-alerts.util';

const job = {
  title: 'Cajero para panadería',
  description: 'Atención al público en El Triunfo, turno de mañana.',
  tags: ['Ventas', 'Atención'],
  location: 'El Triunfo',
};

describe('alertas de empleo: coincidencia', () => {
  it('normaliza el texto guardado', () => {
    expect(normalizeAlertQuery('  Cajero   PANADERÍA ')).toBe(
      'cajero panadería'
    );
  });

  it('palabras sin tildes, de 3 o más letras y sin repetir', () => {
    expect(alertTokens('Atención al público de atención')).toEqual([
      'atencion',
      'publico',
    ]);
  });

  it('coincide cuando TODAS las palabras están (título, descripción, etiquetas o lugar), sin importar tildes', () => {
    expect(jobMatchesAlert(job, 'cajero')).toBe(true);
    expect(jobMatchesAlert(job, 'panaderia triunfo')).toBe(true);
    expect(jobMatchesAlert(job, 'cajero ventas')).toBe(true);
    expect(jobMatchesAlert(job, 'cajero chef')).toBe(false);
  });

  it('una alerta sin palabras útiles nunca coincide', () => {
    expect(jobMatchesAlert(job, 'de la')).toBe(false);
  });

  it('avisa una sola vez por persona y respeta el tope', () => {
    const alerts = [
      { id: 'a1', userId: 'u1', query: 'cajero' },
      { id: 'a2', userId: 'u1', query: 'panaderia' },
      { id: 'a3', userId: 'u2', query: 'chef' },
      { id: 'a4', userId: 'u3', query: 'ventas' },
    ];
    expect(usersToNotify(alerts, job)).toEqual([
      { userId: 'u1', alertId: 'a1', query: 'cajero' },
      { userId: 'u3', alertId: 'a4', query: 'ventas' },
    ]);
    expect(usersToNotify(alerts, job, 1)).toHaveLength(1);
  });
});

describe('JobsService: alertas', () => {
  function build() {
    const prisma: any = {
      jobAlert: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn((a: any) =>
          Promise.resolve({ id: 'new', createdAt: new Date(), ...a.data })
        ),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      job: {
        create: jest.fn((a: any) =>
          Promise.resolve({
            id: 'j1',
            tags: [],
            location: null,
            ...a.data,
            status: 'ACTIVE',
          })
        ),
      },
    };
    const notifications: any = {
      createForUser: jest.fn().mockResolvedValue({}),
    };
    const svc: any = Object.create(JobsService.prototype);
    svc.prisma = prisma;
    svc.notifications = notifications;
    svc.planLimits = { assertJobLimit: jest.fn().mockResolvedValue(undefined) };
    return { svc: svc as JobsService, prisma, notifications };
  }

  it('guarda la alerta normalizada', async () => {
    const { svc, prisma } = build();
    await svc.createAlert('u1', '  Cajero  Panadería ');
    expect(prisma.jobAlert.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { userId: 'u1', query: 'cajero panadería' },
      })
    );
  });

  it('es idempotente: la misma búsqueda no se duplica ni cuenta contra el límite', async () => {
    const { svc, prisma } = build();
    prisma.jobAlert.findUnique.mockResolvedValue({ id: 'ya', query: 'cajero' });
    const res = await svc.createAlert('u1', 'Cajero');
    expect(res.data.id).toBe('ya');
    expect(prisma.jobAlert.create).not.toHaveBeenCalled();
  });

  it('rechaza textos muy cortos o largos y el sexto aviso', async () => {
    const { svc, prisma } = build();
    await expect(svc.createAlert('u1', 'ab')).rejects.toBeInstanceOf(
      BadRequestException
    );
    await expect(svc.createAlert('u1', 'a'.repeat(81))).rejects.toBeInstanceOf(
      BadRequestException
    );
    prisma.jobAlert.count.mockResolvedValue(JOB_ALERTS_PER_USER);
    await expect(svc.createAlert('u1', 'chef')).rejects.toBeInstanceOf(
      ConflictException
    );
  });

  it('solo borra las alertas propias', async () => {
    const { svc, prisma } = build();
    await svc.deleteAlert('u1', 'a1');
    expect(prisma.jobAlert.deleteMany).toHaveBeenCalledWith({
      where: { id: 'a1', userId: 'u1' },
    });
    prisma.jobAlert.deleteMany.mockResolvedValue({ count: 0 });
    await expect(svc.deleteAlert('u2', 'a1')).rejects.toBeInstanceOf(
      NotFoundException
    );
  });

  it('al publicar un empleo avisa a quien tiene una alerta que coincide, y no al empleador', async () => {
    const { svc, prisma, notifications } = build();
    prisma.jobAlert.findMany.mockResolvedValue([
      { id: 'a1', userId: 'u1', query: 'cajero' },
      { id: 'a2', userId: 'u2', query: 'chef' },
    ]);
    await svc.createJob('boss', {
      title: 'Cajero para panadería',
      description: 'Turno de mañana en el centro.',
    } as any);
    // el aviso es en segundo plano: dar un turno para que termine
    await new Promise((r) => setImmediate(r));

    expect(prisma.jobAlert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: { not: 'boss' } },
      })
    );
    expect(notifications.createForUser).toHaveBeenCalledTimes(1);
    expect(notifications.createForUser).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        link: '/s?tab=empleos&q=cajero',
        metadata: { jobId: 'j1', jobAlertId: 'a1' },
      })
    );
    expect(prisma.jobAlert.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['a1'] } },
      data: { lastNotifiedAt: expect.any(Date) },
    });
  });

  it('un fallo al avisar no rompe la publicación', async () => {
    const { svc, prisma } = build();
    prisma.jobAlert.findMany.mockRejectedValue(new Error('db caída'));
    await expect(
      svc.createJob('boss', { title: 'Chef', description: 'x' } as any)
    ).resolves.toMatchObject({ id: 'j1' });
  });

  it('un empleo que no está activo no dispara avisos', async () => {
    const { svc, prisma } = build();
    prisma.job.create.mockImplementation((a: any) =>
      Promise.resolve({ id: 'j2', ...a.data, status: 'PAUSED' })
    );
    await svc.createJob('boss', { title: 'Chef', description: 'x' } as any);
    await new Promise((r) => setImmediate(r));
    expect(prisma.jobAlert.findMany).not.toHaveBeenCalled();
  });
});
