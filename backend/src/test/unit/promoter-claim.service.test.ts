import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHmac } from 'crypto';
import { PromoterClaimService } from '../../domains/commerce-core/promoters/promoter-claim.service';

const SECRET = 'test-secret';
const PHONE = '+584121234567';
const digest = (uid: string, code: string) =>
  createHmac('sha256', SECRET).update(`${uid}:${PHONE}:${code}`).digest('hex');

function build() {
  const store = new Map<string, string>();
  const counters = new Map<string, number>();
  const prisma: any = {
    user: {
      findFirst: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    wallet: { upsert: jest.fn().mockResolvedValue({}) },
    userProfile: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
    },
  };
  prisma.$transaction = jest.fn((fn: any) => fn(prisma));
  const redis: any = {
    setex: jest.fn(
      async (k: string, _t: number, v: string) => void store.set(k, v)
    ),
    get: jest.fn(async (k: string) => store.get(k) ?? null),
    del: jest.fn(async (k: string) => void store.delete(k)),
    incrWithExpire: jest.fn(async (k: string) => {
      counters.set(k, (counters.get(k) ?? 0) + 1);
      return counters.get(k)!;
    }),
  };
  const config: any = { get: jest.fn(() => SECRET) };
  const sms: any = { send: jest.fn().mockResolvedValue(undefined) };
  const audit: any = { log: jest.fn() };
  const service = new PromoterClaimService(prisma, redis, config, sms, audit);
  return { service, prisma, redis, store, sms, audit };
}

const dto = (over: Record<string, unknown> = {}) => ({
  phone: '0412 123 4567',
  code: '123456',
  email: ' Ana@Correo.com ',
  password: 'Clave1234',
  acceptTerms: true,
  ...over,
});

describe('PromoterClaimService', () => {
  it('pedir código responde igual exista o no la cuenta', async () => {
    const a = build();
    a.prisma.user.findFirst.mockResolvedValue({ id: 'u1' });
    const withAccount = await a.service.requestCode('0412 123 4567');
    const b = build();
    b.prisma.user.findFirst.mockResolvedValue(null);
    const without = await b.service.requestCode('0412 123 4567');
    expect(withAccount).toEqual(without);
    expect(a.sms.send).toHaveBeenCalledTimes(1);
    expect(b.sms.send).not.toHaveBeenCalled();
  });

  it('limita los códigos por teléfono', async () => {
    const { service, prisma } = build();
    prisma.user.findFirst.mockResolvedValue(null);
    for (let i = 0; i < 3; i++) await service.requestCode(PHONE);
    await expect(service.requestCode(PHONE)).rejects.toBeInstanceOf(
      BadRequestException
    );
  });

  it('no guarda el código en claro', async () => {
    const { service, prisma, store } = build();
    prisma.user.findFirst.mockResolvedValue({ id: 'u1' });
    await service.requestCode(PHONE);
    const [value] = [...store.values()];
    expect(value).toMatch(/^[0-9a-f]{64}$/);
  });

  it('con el código correcto fija correo y contraseña, confirma el teléfono y deja de estar pendiente', async () => {
    const { service, prisma, store, audit } = build();
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: 'u1' }) // cuenta por reclamar
      .mockResolvedValueOnce(null); // correo libre
    store.set('promoter-claim:challenge:u1', digest('u1', '123456'));

    await expect(service.complete(dto())).resolves.toEqual({ claimed: true });

    const call = prisma.user.updateMany.mock.calls[0][0];
    expect(call.where).toEqual({ id: 'u1', pendingClaim: true });
    expect(call.data).toMatchObject({
      email: 'ana@correo.com',
      pendingClaim: false,
      emailVerified: false,
      authVersion: { increment: 1 },
    });
    expect(call.data.password).not.toBe('Clave1234');
    expect(call.data.phoneVerifiedAt).toBeInstanceOf(Date);
    expect(call.data.termsAcceptedAt).toBeInstanceOf(Date);
    expect(store.size).toBe(0);
    expect(audit.log).toHaveBeenCalled();
  });

  it('al reclamar la cuenta recibe rol de negocio, billetera y perfiles Cliente y Negocio', async () => {
    const { service, prisma, store } = build();
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: 'u1' })
      .mockResolvedValueOnce(null);
    store.set('promoter-claim:challenge:u1', digest('u1', '123456'));

    await service.complete(dto());

    expect(prisma.user.updateMany.mock.calls[0][0].data).toMatchObject({
      role: 'PROFESIONAL',
      country: 'Venezuela',
    });
    expect(prisma.wallet.upsert.mock.calls[0][0]).toMatchObject({
      where: { userId: 'u1' },
      create: { userId: 'u1', currency: 'USD' },
    });
    expect(
      prisma.userProfile.create.mock.calls.map((c: any) => c[0].data.type)
    ).toEqual(['CUSTOMER', 'BUSINESS']);
  });

  it('si el reclamo pierde la carrera no crea billetera ni perfiles', async () => {
    const { service, prisma, store } = build();
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: 'u1' })
      .mockResolvedValueOnce(null);
    prisma.user.updateMany.mockResolvedValue({ count: 0 });
    store.set('promoter-claim:challenge:u1', digest('u1', '123456'));

    await expect(service.complete(dto())).rejects.toThrow();
    expect(prisma.wallet.upsert).not.toHaveBeenCalled();
    expect(prisma.userProfile.create).not.toHaveBeenCalled();
  });

  it('no duplica perfiles que ya existen', async () => {
    const { service, prisma, store } = build();
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: 'u1' })
      .mockResolvedValueOnce(null);
    prisma.userProfile.findFirst.mockResolvedValue({ id: 'exists' });
    store.set('promoter-claim:challenge:u1', digest('u1', '123456'));

    await service.complete(dto());
    expect(prisma.userProfile.create).not.toHaveBeenCalled();
  });

  it('un código incorrecto no cambia nada; tras 5 intentos hay que pedir otro', async () => {
    const { service, prisma, store } = build();
    prisma.user.findFirst.mockResolvedValue({ id: 'u1' });
    store.set('promoter-claim:challenge:u1', digest('u1', '123456'));
    for (let i = 0; i < 5; i++) {
      await expect(service.complete(dto({ code: '000000' }))).rejects.toThrow(
        'Código incorrecto'
      );
    }
    await expect(service.complete(dto({ code: '123456' }))).rejects.toThrow(
      'venció'
    );
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('sin cuenta por reclamar o sin código vigente da el mismo error', async () => {
    const { service, prisma } = build();
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.complete(dto())).rejects.toThrow('venció');
    prisma.user.findFirst.mockResolvedValue({ id: 'u1' });
    await expect(service.complete(dto())).rejects.toThrow('venció');
  });

  it('rechaza un correo que ya tiene cuenta', async () => {
    const { service, prisma, store } = build();
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: 'u1' })
      .mockResolvedValueOnce({ id: 'otro' });
    store.set('promoter-claim:challenge:u1', digest('u1', '123456'));
    await expect(service.complete(dto())).rejects.toBeInstanceOf(
      ConflictException
    );
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('si otro reclamo ganó la carrera, no pisa la cuenta', async () => {
    const { service, prisma, store } = build();
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: 'u1' })
      .mockResolvedValueOnce(null);
    prisma.user.updateMany.mockResolvedValue({ count: 0 });
    store.set('promoter-claim:challenge:u1', digest('u1', '123456'));
    await expect(service.complete(dto())).rejects.toBeInstanceOf(
      BadRequestException
    );
  });
});
