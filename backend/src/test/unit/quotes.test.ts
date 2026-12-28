import { Prisma } from '@prisma/client';
import {
  MAX_OPEN_PER_USER,
  newQuoteToken,
  quoteTotal,
  validateItems,
  validUntilFrom,
  viewStatus,
} from '../../domains/operations/quotes/quote.util';
import { QuotesService } from '../../domains/operations/quotes/quotes.service';

describe('quote.util', () => {
  it('total decimal sin ruido de punto flotante', () => {
    expect(
      quoteTotal([
        { name: 'a', quantity: 3, unitPrice: 0.1 },
        { name: 'b', quantity: 1.5, unitPrice: 7.34 },
      ])
    ).toBe(11.31);
  });

  it('exige entre 1 y 20 líneas y un total positivo', () => {
    expect(() => validateItems([])).toThrow(/entre 1 y 20/);
    const many = Array.from({ length: 21 }, () => ({
      name: 'x',
      quantity: 1,
      unitPrice: 1,
    }));
    expect(() => validateItems(many)).toThrow(/entre 1 y 20/);
    expect(() =>
      validateItems([{ name: 'gratis', quantity: 1, unitPrice: 0 }])
    ).toThrow(/mayor a 0/);
    expect(() =>
      validateItems([{ name: 'ok', quantity: 1, unitPrice: 5 }])
    ).not.toThrow();
  });

  it('tokens largos, distintos y seguros para una URL', () => {
    const a = newQuoteToken();
    const b = newQuoteToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{24}$/);
  });

  it('vigencia entre 1 y 30 días, 7 por defecto', () => {
    const now = new Date('2026-12-23T12:00:00Z');
    expect(validUntilFrom(undefined, now).toISOString()).toBe(
      '2026-12-30T12:00:00.000Z'
    );
    expect(validUntilFrom(0, now).toISOString()).toBe(
      '2026-12-24T12:00:00.000Z'
    );
    expect(validUntilFrom(99, now).toISOString()).toBe(
      '2027-01-22T12:00:00.000Z'
    );
  });

  it('un pendiente vencido se ve vencido; lo respondido no cambia', () => {
    const now = new Date('2026-12-23T12:00:00Z');
    const past = new Date('2026-12-22T00:00:00Z');
    const future = new Date('2026-12-30T00:00:00Z');
    expect(viewStatus({ status: 'PENDING', validUntil: past }, now)).toBe(
      'EXPIRED'
    );
    expect(viewStatus({ status: 'PENDING', validUntil: future }, now)).toBe(
      'PENDING'
    );
    expect(viewStatus({ status: 'ACCEPTED', validUntil: past }, now)).toBe(
      'ACCEPTED'
    );
  });
});

describe('QuotesService', () => {
  const D = (n: string) => new Prisma.Decimal(n);
  const prisma: any = {
    quote: {
      count: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const notifications: any = { createForUser: jest.fn() };
  const capabilities: any = {
    resolve: jest.fn().mockResolvedValue({
      HAS_COMMERCE: true,
      HAS_BUSINESS_PROFILE: true,
      HAS_PROFESSIONAL_PROFILE: false,
    }),
  };
  const service = new QuotesService(prisma, notifications, capabilities);
  const future = new Date(Date.now() + 3 * 86_400_000);
  const row = (over: Record<string, unknown> = {}) => ({
    id: 'q1',
    token: 'tok',
    ownerId: 'u1',
    title: 'Instalación',
    clientName: null,
    items: [{ name: 'Mano de obra', quantity: 1, unitPrice: 40 }],
    total: D('40'),
    currency: 'USD',
    note: null,
    validUntil: future,
    status: 'PENDING',
    respondedAt: null,
    responderName: null,
    responseNote: null,
    createdAt: new Date(),
    ...over,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    notifications.createForUser.mockResolvedValue({});
    prisma.quote.count.mockResolvedValue(0);
  });

  it('crea con el total calculado en el servidor, no el que mande el cliente', async () => {
    prisma.quote.create.mockImplementation(async ({ data }: any) =>
      row({ ...data, total: D(String(data.total)) })
    );
    const r = await service.create('u1', {
      title: 'Pintura',
      items: [
        { name: 'Pintura', quantity: 2, unitPrice: 12.5 },
        { name: 'Rodillo', quantity: 1, unitPrice: 4 },
      ],
    } as any);
    expect(r.total).toBe(29);
    const data = prisma.quote.create.mock.calls[0][0].data;
    expect(data.ownerId).toBe('u1');
    expect(data.token).toMatch(/^[A-Za-z0-9_-]{24}$/);
  });

  it('rechaza crear sobre el tope de presupuestos abiertos', async () => {
    prisma.quote.count.mockResolvedValue(MAX_OPEN_PER_USER);
    await expect(
      service.create('u1', {
        title: 'x',
        items: [{ name: 'a', quantity: 1, unitPrice: 1 }],
      } as any)
    ).rejects.toThrow(/presupuestos abiertos/);
    expect(prisma.quote.create).not.toHaveBeenCalled();
  });

  it('un usuario sin perfil de negocio ni profesional no puede armar presupuestos', async () => {
    capabilities.resolve.mockResolvedValueOnce({
      HAS_COMMERCE: false,
      HAS_BUSINESS_PROFILE: false,
      HAS_PROFESSIONAL_PROFILE: false,
    });
    await expect(
      service.create('u1', {
        title: 'Instalación',
        items: [{ name: 'Mano de obra', quantity: 1, unitPrice: 40 }],
      } as any)
    ).rejects.toThrow(/negocios y profesionales/);
  });

  it('la vista pública no expone el dueño ni sus datos de contacto', async () => {
    prisma.quote.findUnique.mockResolvedValue({
      ...row(),
      owner: {
        firstName: 'Ana',
        lastName: 'Pérez',
        commerce: { name: 'Bodega Ana' },
      },
    });
    const r: any = await service.getPublic('tok');
    expect(r.from).toBe('Bodega Ana');
    expect(r).not.toHaveProperty('ownerId');
    expect(r).not.toHaveProperty('id');
    expect(r).not.toHaveProperty('token');
    expect(JSON.stringify(r)).not.toContain('u1');
  });

  it('un token que no existe da 404', async () => {
    prisma.quote.findUnique.mockResolvedValue(null);
    await expect(service.getPublic('nope')).rejects.toThrow(/no encontrado/);
    await expect(
      service.respond('nope', { accept: true, name: 'Luis' })
    ).rejects.toThrow(/no encontrado/);
  });

  it('aceptar marca el presupuesto y avisa al dueño', async () => {
    prisma.quote.findUnique.mockResolvedValue(row());
    prisma.quote.updateMany.mockResolvedValue({ count: 1 });
    const r = await service.respond('tok', {
      accept: true,
      name: 'Luis',
      note: 'el lunes',
    });
    expect(r).toEqual({ status: 'ACCEPTED' });
    const call = prisma.quote.updateMany.mock.calls[0][0];
    expect(call.where).toMatchObject({ id: 'q1', status: 'PENDING' });
    expect(call.data).toMatchObject({
      status: 'ACCEPTED',
      responderName: 'Luis',
    });
    await new Promise((r) => setImmediate(r));
    expect(notifications.createForUser).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ title: expect.stringContaining('Aceptaron') })
    );
  });

  it('un vencido no se puede responder', async () => {
    prisma.quote.findUnique.mockResolvedValue(
      row({ validUntil: new Date(Date.now() - 1000) })
    );
    await expect(
      service.respond('tok', { accept: true, name: 'Luis' })
    ).rejects.toThrow(/venció/);
    expect(prisma.quote.updateMany).not.toHaveBeenCalled();
  });

  it('uno ya respondido, o que otro respondió en paralelo, da conflicto', async () => {
    prisma.quote.findUnique.mockResolvedValue(row({ status: 'ACCEPTED' }));
    await expect(
      service.respond('tok', { accept: false, name: 'Luis' })
    ).rejects.toThrow(/ya fue respondido/);

    prisma.quote.findUnique.mockResolvedValue(row());
    prisma.quote.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.respond('tok', { accept: true, name: 'Luis' })
    ).rejects.toThrow(/ya fue respondido/);
    expect(notifications.createForUser).not.toHaveBeenCalled();
  });

  it('si falla el aviso, la respuesta del cliente igual se guarda', async () => {
    prisma.quote.findUnique.mockResolvedValue(row());
    prisma.quote.updateMany.mockResolvedValue({ count: 1 });
    notifications.createForUser.mockRejectedValue(new Error('push'));
    await expect(
      service.respond('tok', { accept: false, name: 'Luis' })
    ).resolves.toEqual({ status: 'REJECTED' });
  });

  it('cancelar: solo el dueño y solo si sigue pendiente', async () => {
    prisma.quote.updateMany.mockResolvedValue({ count: 1 });
    await expect(service.cancel('u1', 'q1')).resolves.toEqual({
      cancelled: true,
    });
    expect(prisma.quote.updateMany.mock.calls[0][0].where).toEqual({
      id: 'q1',
      ownerId: 'u1',
      status: 'PENDING',
    });

    prisma.quote.updateMany.mockResolvedValue({ count: 0 });
    prisma.quote.findFirst.mockResolvedValue(null);
    await expect(service.cancel('u1', 'otro')).rejects.toThrow(/no encontrado/);

    prisma.quote.findFirst.mockResolvedValue({ status: 'ACCEPTED' });
    await expect(service.cancel('u1', 'q1')).rejects.toThrow(/sigue pendiente/);
  });
});
