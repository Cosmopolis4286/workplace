import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { createHmac } from 'crypto';
import { PromotersService } from '../../domains/commerce-core/promoters/promoters.service';

const SECRET = 'test-secret';
const digest = (linkId: string, code: string) =>
  createHmac('sha256', SECRET).update(`${linkId}:${code}`).digest('hex');

function build() {
  const prisma: any = {
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    commerce: { findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn() },
    promoterProfile: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    promoterLink: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    auditLog: { groupBy: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
  };
  prisma.$transaction = jest.fn((fn: any) => fn(prisma));
  const redis: any = { incrWithExpire: jest.fn().mockResolvedValue(1) };
  const config: any = {
    get: jest.fn((k: string) =>
      k === 'PHONE_OTP_SECRET' ? SECRET : undefined
    ),
  };
  const audit: any = { log: jest.fn() };
  const sms: any = {
    send: jest.fn().mockResolvedValue(undefined),
    isConfigured: jest.fn().mockReturnValue(true),
  };
  const notifications: any = { createForUser: jest.fn().mockResolvedValue({}) };
  const service = new PromotersService(
    prisma,
    redis,
    config,
    audit,
    sms,
    notifications
  );
  return { service, prisma, redis, audit, sms, notifications };
}

const activePromoter = {
  id: 'p1',
  userId: 'u-prom',
  status: 'ACTIVE',
  locality: 'El Triunfo',
};

describe('PromotersService', () => {
  it('designa promotor solo a usuarios activos con cuenta real', async () => {
    const { service, prisma } = build();
    prisma.user.findFirst.mockResolvedValue({
      id: 'u1',
      isActive: true,
      pendingClaim: true,
      email: 'x',
    });
    await expect(
      service.appoint('admin', { email: 'a@b.c', locality: 'El Triunfo' })
    ).rejects.toBeInstanceOf(NotFoundException);
    prisma.user.findFirst.mockResolvedValue({
      id: 'u1',
      isActive: true,
      pendingClaim: false,
      email: 'a@b.c',
    });
    prisma.promoterProfile.upsert.mockResolvedValue({
      id: 'p1',
      locality: 'El Triunfo',
    });
    await service.appoint('admin', {
      email: 'A@B.c',
      locality: ' El Triunfo ',
    });
    expect(prisma.promoterProfile.upsert.mock.calls[0][0].create).toMatchObject(
      {
        userId: 'u1',
        locality: 'El Triunfo',
        appointedById: 'admin',
      }
    );
  });

  it('suspender a un promotor revoca todos sus vínculos abiertos', async () => {
    const { service, prisma, audit } = build();
    prisma.promoterProfile.findUnique.mockResolvedValue({
      id: 'p1',
      userId: 'u-prom',
    });
    prisma.promoterProfile.update.mockResolvedValue({
      id: 'p1',
      status: 'SUSPENDED',
    });
    await service.setStatus('admin', 'p1', 'SUSPENDED' as any);
    expect(prisma.promoterLink.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ promoterId: 'p1' }),
        data: expect.objectContaining({
          status: 'REVOKED',
          revokedById: 'admin',
          codeHash: null,
        }),
      })
    );
    expect(audit.log).toHaveBeenCalled();
  });

  it('un usuario sin perfil o suspendido no es promotor', async () => {
    const { service, prisma } = build();
    prisma.promoterProfile.findUnique.mockResolvedValue(null);
    await expect(service.me('x')).rejects.toBeInstanceOf(ForbiddenException);
    prisma.promoterProfile.findUnique.mockResolvedValue({
      ...activePromoter,
      status: 'SUSPENDED',
    });
    await expect(service.me('x')).rejects.toBeInstanceOf(ForbiddenException);
  });

  describe('createCommerce', () => {
    const dto = {
      businessName: 'Bodega Doña Ana',
      ownerFirstName: 'Ana',
      ownerLastName: 'Pérez',
      ownerPhone: '0412 123 4567',
    };

    it('rechaza un teléfono que ya tiene cuenta', async () => {
      const { service, prisma } = build();
      prisma.promoterProfile.findUnique.mockResolvedValue(activePromoter);
      prisma.user.findFirst.mockResolvedValue({ id: 'other' });
      await expect(
        service.createCommerce('u-prom', dto)
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('crea cuenta pendiente, comercio atribuido y vínculo PENDING, y manda el código por SMS', async () => {
      const { service, prisma, sms } = build();
      prisma.promoterProfile.findUnique.mockResolvedValue(activePromoter);
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({ id: 'owner1' });
      prisma.commerce.create.mockResolvedValue({ id: 'c1' });
      prisma.promoterLink.create.mockResolvedValue({
        id: 'l1',
        commerceId: 'c1',
        ownerId: 'owner1',
      });

      const res = await service.createCommerce('u-prom', dto);

      const userData = prisma.user.create.mock.calls[0][0].data;
      expect(userData.pendingClaim).toBe(true);
      expect(userData.phone).toBe('+584121234567');
      expect(userData.email).toMatch(/@reclamar\.workplace\.invalid$/);
      expect(
        prisma.commerce.create.mock.calls[0][0].data.createdByPromoterId
      ).toBe('p1');
      expect(prisma.promoterLink.create.mock.calls[0][0].data).toMatchObject({
        promoterId: 'p1',
        commerceId: 'c1',
      });
      expect(sms.send).toHaveBeenCalledWith(
        expect.objectContaining({ to: '+584121234567' })
      );
      expect(res).toEqual({ linkId: 'l1', commerceId: 'c1', codeSent: true });
    });

    it('respeta el máximo de comercios simultáneos', async () => {
      const { service, prisma } = build();
      prisma.promoterProfile.findUnique.mockResolvedValue(activePromoter);
      prisma.promoterLink.count.mockResolvedValue(30);
      await expect(
        service.createCommerce('u-prom', dto)
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('confirmWithCode', () => {
    const pending = (over: Record<string, unknown> = {}) => ({
      id: 'l1',
      promoterId: 'p1',
      commerceId: 'c1',
      ownerId: 'owner1',
      status: 'PENDING',
      codeHash: digest('l1', '123456'),
      codeExpiresAt: new Date(Date.now() + 60_000),
      codeAttempts: 0,
      ...over,
    });

    it('un código incorrecto suma un intento y no activa', async () => {
      const { service, prisma } = build();
      prisma.promoterProfile.findUnique.mockResolvedValue(activePromoter);
      prisma.promoterLink.findFirst.mockResolvedValue(pending());
      await expect(
        service.confirmWithCode('u-prom', 'l1', '000000')
      ).rejects.toThrow('Código incorrecto');
      expect(prisma.promoterLink.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { codeAttempts: { increment: 1 } } })
      );
    });

    it('rechaza códigos vencidos o con demasiados intentos', async () => {
      const { service, prisma } = build();
      prisma.promoterProfile.findUnique.mockResolvedValue(activePromoter);
      prisma.promoterLink.findFirst.mockResolvedValue(
        pending({ codeExpiresAt: new Date(Date.now() - 1) })
      );
      await expect(
        service.confirmWithCode('u-prom', 'l1', '123456')
      ).rejects.toThrow('venció');
      prisma.promoterLink.findFirst.mockResolvedValue(
        pending({ codeAttempts: 5 })
      );
      await expect(
        service.confirmWithCode('u-prom', 'l1', '123456')
      ).rejects.toThrow('intentos');
    });

    it('con el código correcto activa 90 días, confirma el teléfono del dueño pendiente y avisa', async () => {
      const { service, prisma, notifications } = build();
      prisma.promoterProfile.findUnique.mockResolvedValue(activePromoter);
      prisma.promoterLink.findFirst.mockResolvedValue(pending());
      const expiresAt = new Date(Date.now() + 90 * 86_400_000);
      prisma.promoterLink.update.mockResolvedValue({
        id: 'l1',
        status: 'ACTIVE',
        expiresAt,
      });

      const res = await service.confirmWithCode('u-prom', 'l1', '123456');

      const data = prisma.promoterLink.update.mock.calls[0][0].data;
      expect(data).toMatchObject({
        status: 'ACTIVE',
        consentMethod: 'PHONE_CODE',
        codeHash: null,
      });
      const days = (data.expiresAt.getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(89.9);
      expect(prisma.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'owner1', pendingClaim: true }),
        })
      );
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'owner1',
        expect.any(Object)
      );
      expect(res.status).toBe('ACTIVE');
    });
  });

  it('aceptar en la app solo funciona para el dueño del vínculo', async () => {
    const { service, prisma } = build();
    prisma.promoterLink.findFirst.mockResolvedValue(null);
    await expect(service.acceptInApp('intruso', 'l1')).rejects.toBeInstanceOf(
      NotFoundException
    );
    expect(prisma.promoterLink.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'l1',
      ownerId: 'intruso',
    });

    prisma.promoterLink.findFirst.mockResolvedValue({
      id: 'l1',
      commerceId: 'c1',
      ownerId: 'owner1',
      promoter: { id: 'p1', userId: 'u-prom', status: 'ACTIVE' },
    });
    prisma.promoterLink.update.mockResolvedValue({
      id: 'l1',
      status: 'ACTIVE',
      expiresAt: new Date(),
    });
    await service.acceptInApp('owner1', 'l1');
    expect(prisma.promoterLink.update.mock.calls[0][0].data.consentMethod).toBe(
      'IN_APP'
    );
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('solo dueño, promotor o admin pueden revocar', async () => {
    const { service, prisma } = build();
    const link = {
      id: 'l1',
      commerceId: 'c1',
      ownerId: 'owner1',
      promoter: { id: 'p1', userId: 'u-prom' },
    };
    prisma.promoterLink.findFirst.mockResolvedValue(link);
    prisma.promoterLink.update.mockResolvedValue({});
    await expect(
      service.revoke({ id: 'otro', role: 'NORMAL' }, 'l1')
    ).rejects.toBeInstanceOf(NotFoundException);
    await service.revoke(
      { id: 'owner1', role: 'NORMAL' },
      'l1',
      'ya no lo necesito'
    );
    await service.revoke({ id: 'u-prom', role: 'NORMAL' }, 'l1');
    await service.revoke({ id: 'adm', role: 'ADMIN' }, 'l1');
    expect(prisma.promoterLink.update).toHaveBeenCalledTimes(3);
  });

  describe('assertActiveLink', () => {
    it('exige vínculo ACTIVO y vigente', async () => {
      const { service, prisma } = build();
      prisma.promoterProfile.findUnique.mockResolvedValue(activePromoter);
      prisma.promoterLink.findFirst.mockResolvedValue(null);
      await expect(
        service.assertActiveLink('u-prom', 'c1')
      ).rejects.toBeInstanceOf(ForbiddenException);
      const where = prisma.promoterLink.findFirst.mock.calls[0][0].where;
      expect(where).toMatchObject({
        promoterId: 'p1',
        commerceId: 'c1',
        status: 'ACTIVE',
      });
      expect(where.expiresAt.gt).toBeInstanceOf(Date);
    });

    it('devuelve el dueño en cuyo nombre se actúa', async () => {
      const { service, prisma } = build();
      prisma.promoterProfile.findUnique.mockResolvedValue(activePromoter);
      prisma.promoterLink.findFirst.mockResolvedValue({
        id: 'l1',
        ownerId: 'owner1',
      });
      await expect(service.assertActiveLink('u-prom', 'c1')).resolves.toEqual({
        promoterId: 'p1',
        linkId: 'l1',
        ownerId: 'owner1',
      });
    });
  });

  it('un vínculo ACTIVO vencido se informa como EXPIRED', async () => {
    const { service, prisma } = build();
    prisma.promoterProfile.findUnique.mockResolvedValue(activePromoter);
    prisma.promoterLink.findMany.mockResolvedValue([
      {
        id: 'l1',
        status: 'ACTIVE',
        expiresAt: new Date(Date.now() - 1000),
        commerce: { id: 'c1', name: 'B', slug: null },
        owner: { firstName: 'A', lastName: 'B', pendingClaim: true },
      },
    ]);
    const [row] = await service.listLinks('u-prom');
    expect(row.status).toBe('EXPIRED');
    expect(row.owner.hasAccount).toBe(false);
  });

  it('el listado de admin trae alertas de uso anómalo', async () => {
    const { service, prisma } = build();
    prisma.promoterProfile.findMany.mockResolvedValue([
      {
        id: 'p1',
        userId: 'u-prom',
        locality: 'El Triunfo',
        status: 'ACTIVE',
        createdAt: new Date(),
        user: { id: 'u-prom', firstName: 'L', lastName: 'M', email: 'l@m.c' },
        _count: { commerces: 2 },
      },
    ]);
    prisma.promoterLink.groupBy = jest
      .fn()
      .mockResolvedValue([
        { promoterId: 'p1', status: 'ACTIVE', _count: { _all: 2 } },
      ]);
    prisma.auditLog.groupBy.mockResolvedValue([
      { userId: 'u-prom', _count: { _all: 7 } },
    ]);
    const now = new Date();
    prisma.auditLog.findMany.mockResolvedValue(
      Array.from({ length: 3 }, () => ({
        createdAt: now,
        details: {
          promoterId: 'p1',
          kind: 'product_updated',
          before: { price: 1 },
          after: { price: 10 },
        },
      }))
    );
    const [row] = await service.listForAdmin();
    expect(row.stats).toMatchObject({
      commercesCreated: 2,
      activeLinks: 2,
      actionsLast30d: 7,
    });
    expect(row.alerts.map((a) => a.code)).toEqual(['EXTREME_PRICE_CHANGE']);
  });
});

describe('PromotersService · SMS de consentimiento', () => {
  it('smsStatus refleja si el proveedor está configurado, sin credenciales', () => {
    const { service, sms } = build();
    expect(service.smsStatus()).toEqual({ configured: true });
    sms.isConfigured.mockReturnValue(false);
    expect(service.smsStatus()).toEqual({ configured: false });
  });

  it('SMS de prueba: no envía si el proveedor no está configurado', async () => {
    const { service, sms } = build();
    sms.isConfigured.mockReturnValue(false);
    await expect(service.sendTestSms('admin1')).resolves.toEqual({
      sent: false,
      reason: 'NOT_CONFIGURED',
    });
    expect(sms.send).not.toHaveBeenCalled();
  });

  it('SMS de prueba: pide un teléfono a quien lo solicita', async () => {
    const { service, prisma } = build();
    prisma.user.findUnique.mockResolvedValue({ phone: null });
    await expect(service.sendTestSms('admin1')).rejects.toThrow(
      BadRequestException
    );
  });

  it('SMS de prueba: se envía al teléfono del administrador', async () => {
    const { service, prisma, sms } = build();
    prisma.user.findUnique.mockResolvedValue({ phone: '+584121234567' });
    await expect(service.sendTestSms('admin1')).resolves.toEqual({
      sent: true,
      reason: null,
    });
    expect(sms.send.mock.calls[0][0].to).toBe('+584121234567');
  });

  it('SMS de prueba: un fallo del proveedor se informa sin lanzar error', async () => {
    const { service, prisma, sms } = build();
    prisma.user.findUnique.mockResolvedValue({ phone: '+584121234567' });
    sms.send.mockRejectedValue(new Error('boom'));
    await expect(service.sendTestSms('admin1')).resolves.toEqual({
      sent: false,
      reason: 'PROVIDER_ERROR',
    });
  });
});

describe('PromotersService · registeredByForOwner', () => {
  it('lista quién registró cada comercio del dueño, aunque no haya vínculo activo', async () => {
    const { service, prisma } = build();
    prisma.commerce.findMany.mockResolvedValue([
      {
        id: 'c1',
        name: 'Bodega Delta',
        createdAt: new Date('2026-11-01'),
        createdByPromoter: {
          locality: 'El Triunfo',
          user: { firstName: 'Ana', lastName: 'Pérez' },
        },
      },
    ]);
    const res = await service.registeredByForOwner('owner1');
    expect(prisma.commerce.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'owner1', createdByPromoterId: { not: null } },
      })
    );
    expect(res).toEqual([
      {
        commerceId: 'c1',
        commerceName: 'Bodega Delta',
        registeredAt: new Date('2026-11-01'),
        promoterName: 'Ana Pérez',
        locality: 'El Triunfo',
      },
    ]);
  });

  it('omite comercios cuyo promotor ya no existe', async () => {
    const { service, prisma } = build();
    prisma.commerce.findMany.mockResolvedValue([
      { id: 'c2', name: 'X', createdAt: new Date(), createdByPromoter: null },
    ]);
    expect(await service.registeredByForOwner('owner1')).toEqual([]);
  });
});
