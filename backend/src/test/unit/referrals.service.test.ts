import {
  ReferralsService,
  generateReferralCode,
  normalizeReferralCode,
} from '../../domains/identity-access/auth/referrals.service';

function build() {
  const prisma: any = {
    user: { findUnique: jest.fn(), update: jest.fn() },
    referral: { count: jest.fn(), findMany: jest.fn(), create: jest.fn() },
  };
  const notifications: any = {
    createForUser: jest.fn().mockResolvedValue({}),
  };
  return {
    service: new ReferralsService(prisma, notifications),
    prisma,
    notifications,
  };
}

describe('referral code helpers', () => {
  it('genera 8 caracteres sin letras confusas', () => {
    for (let i = 0; i < 50; i++) {
      expect(generateReferralCode()).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    }
  });
  it('normaliza espacios y minúsculas', () => {
    expect(normalizeReferralCode('  abc23xyz ')).toBe('ABC23XYZ');
    expect(normalizeReferralCode(undefined)).toBe('');
  });
});

describe('ReferralsService.attach', () => {
  it('registra la invitación y avisa a quien invitó', async () => {
    const { service, prisma, notifications } = build();
    prisma.user.findUnique
      .mockResolvedValueOnce({ id: 'ref1' })
      .mockResolvedValueOnce({ firstName: 'Luis' });
    expect(await service.attach('new1', ' abc23xyz ')).toBe(true);
    expect(prisma.user.findUnique).toHaveBeenNthCalledWith(1, {
      where: { referralCode: 'ABC23XYZ' },
      select: { id: true },
    });
    expect(prisma.referral.create).toHaveBeenCalledWith({
      data: { referrerId: 'ref1', referredId: 'new1' },
    });
    expect(notifications.createForUser).toHaveBeenCalledWith(
      'ref1',
      expect.objectContaining({ link: '/invitar' })
    );
  });

  it('ignora códigos vacíos, desconocidos o propios sin fallar', async () => {
    const { service, prisma } = build();
    expect(await service.attach('new1', '')).toBe(false);
    prisma.user.findUnique.mockResolvedValueOnce(null);
    expect(await service.attach('new1', 'NOEXISTE')).toBe(false);
    prisma.user.findUnique.mockResolvedValueOnce({ id: 'new1' });
    expect(await service.attach('new1', 'MIOPROPIO')).toBe(false);
    expect(prisma.referral.create).not.toHaveBeenCalled();
  });

  it('un fallo al guardar no rompe el registro', async () => {
    const { service, prisma } = build();
    prisma.user.findUnique.mockResolvedValueOnce({ id: 'ref1' });
    prisma.referral.create.mockRejectedValue(new Error('db'));
    expect(await service.attach('new1', 'ABC23XYZ')).toBe(false);
  });
});

describe('ReferralsService.getMine', () => {
  it('devuelve el código existente y los invitados', async () => {
    const { service, prisma } = build();
    prisma.user.findUnique.mockResolvedValue({ referralCode: 'ABC23XYZ' });
    prisma.referral.count.mockResolvedValue(2);
    prisma.referral.findMany.mockResolvedValue([
      { createdAt: new Date('2026-12-01'), referred: { firstName: 'Luis' } },
    ]);
    const res = await service.getMine('u1');
    expect(res.code).toBe('ABC23XYZ');
    expect(res.invitedCount).toBe(2);
    expect(res.recent).toEqual([
      { firstName: 'Luis', joinedAt: new Date('2026-12-01') },
    ]);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('crea el código la primera vez y reintenta si choca', async () => {
    const { service, prisma } = build();
    prisma.user.findUnique.mockResolvedValue({ referralCode: null });
    prisma.user.update
      .mockRejectedValueOnce({ code: 'P2002' })
      .mockImplementation(({ data }: any) =>
        Promise.resolve({ referralCode: data.referralCode })
      );
    prisma.referral.count.mockResolvedValue(0);
    prisma.referral.findMany.mockResolvedValue([]);
    const res = await service.getMine('u1');
    expect(res.code).toMatch(/^[A-Z2-9]{8}$/);
    expect(prisma.user.update).toHaveBeenCalledTimes(2);
  });
});
