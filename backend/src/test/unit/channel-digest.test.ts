import { appConfig } from '../../config/app-config';
import {
  ChannelDigestService,
  buildDigestMessage,
  discountPct,
} from '../../domains/commerce-core/channel-digest/channel-digest.service';

const offer = (o: Partial<any> = {}) => ({
  name: 'Pollo asado',
  commerceName: 'La Granja',
  price: 8,
  compareAtPrice: 10,
  offerEndsAt: null,
  ...o,
});
const lot = (o: Partial<any> = {}) => ({
  title: 'Mercado de Tucupita',
  origin: 'Tucupita',
  cutoffAt: new Date('2026-12-28T16:00:00Z'),
  deliveryAt: new Date('2026-12-30T16:00:00Z'),
  ...o,
});
const URL = 'https://app.test';

describe('discountPct', () => {
  it('redondea el porcentaje y no inventa ofertas', () => {
    expect(discountPct(8, 10)).toBe(20);
    expect(discountPct(2.5, 3)).toBe(17);
    expect(discountPct(10, 10)).toBe(0);
    expect(discountPct(12, 10)).toBe(0);
    expect(discountPct(-1, 10)).toBe(0);
  });
});

describe('buildDigestMessage', () => {
  it('sin ofertas reales ni lotes no hay nada que publicar', () => {
    expect(buildDigestMessage([], [], URL)).toBeNull();
    expect(
      buildDigestMessage([offer({ price: 10, compareAtPrice: 10 })], [], URL)
    ).toBeNull();
  });

  it('muestra la oferta con precio, antes, % y comercio, y escapa HTML', () => {
    const text = buildDigestMessage(
      [offer({ name: 'Pan <dulce> & más' })],
      [],
      URL
    )!;
    expect(text).toContain('🔥 <b>Ofertas</b>');
    expect(text).toContain(
      '• <b>Pan &lt;dulce&gt; &amp; más</b> — La Granja: $8.00 (antes $10.00, −20%)'
    );
    expect(text).not.toContain('📦');
    expect(text).toContain(`${URL}/search`);
  });

  it('ordena por mayor descuento, limita a 8 y muestra «hasta» en la oferta con fin', () => {
    const offers = Array.from({ length: 12 }, (_, i) =>
      offer({
        name: `P${i}`,
        price: 10 - i * 0.5,
        compareAtPrice: 10,
        offerEndsAt: i === 11 ? new Date('2026-12-31T15:00:00Z') : null,
      })
    ).filter((o) => o.price < 10);
    const text = buildDigestMessage(offers, [], URL)!;
    const names = [...text.matchAll(/<b>(P\d+)<\/b>/g)].map((m) => m[1]);
    expect(names).toHaveLength(8);
    expect(names[0]).toBe('P11'); // el de mayor descuento
    expect(text).not.toContain('<b>P1</b>'); // fuera del tope
    expect(text).toContain('hasta 31/12');
  });

  it('lista los lotes con fechas de Caracas', () => {
    const text = buildDigestMessage([], [lot()], URL)!;
    expect(text).toContain('📦 <b>Lotes abiertos</b>');
    expect(text).toContain(
      '• <b>Mercado de Tucupita</b> (Tucupita) — reserva hasta 28/12 · entrega 30/12'
    );
    expect(text).not.toContain('🔥');
    expect(text).toContain(`${URL}/lotes`);
  });

  it('no pasa del límite de Telegram', () => {
    const big = Array.from({ length: 8 }, (_, i) =>
      offer({ name: `X${i}${'x'.repeat(600)}`, price: 1 + i })
    );
    const text = buildDigestMessage(
      big,
      [lot({ title: 'y'.repeat(900) })],
      URL
    )!;
    expect(text.length).toBeLessThanOrEqual(3800);
  });
});

describe('ChannelDigestService', () => {
  let prisma: any;
  let redis: { setNx: jest.Mock; del: jest.Mock };
  let telegram: { postMessage: jest.Mock };
  let service: ChannelDigestService;
  const NOW = new Date('2026-12-26T12:00:00Z');

  beforeEach(() => {
    jest.spyOn(appConfig, 'telegramChannelId').mockReturnValue('@ofertas');
    prisma = {
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            name: 'Pollo',
            price: 8,
            compareAtPrice: 10,
            offerEndsAt: null,
            commerce: { name: 'La Granja' },
          },
        ]),
      },
      preorderLot: { findMany: jest.fn().mockResolvedValue([lot()]) },
    };
    redis = {
      setNx: jest.fn().mockResolvedValue(true),
      del: jest.fn().mockResolvedValue(undefined),
    };
    telegram = { postMessage: jest.fn().mockResolvedValue(true) };
    service = new ChannelDigestService(prisma, redis as any, telegram);
  });

  afterEach(() => jest.restoreAllMocks());

  it('sin canal configurado no consulta ni publica nada', async () => {
    jest.spyOn(appConfig, 'telegramChannelId').mockReturnValue(undefined);
    expect(await service.publishDaily(NOW)).toBe('disabled');
    expect(prisma.product.findMany).not.toHaveBeenCalled();
    expect(telegram.postMessage).not.toHaveBeenCalled();
  });

  it('publica una vez, con el candado del día de Caracas', async () => {
    expect(await service.publishDaily(NOW)).toBe('sent');
    expect(redis.setNx).toHaveBeenCalledWith(
      'telegram:channel:digest:2026-12-26',
      36 * 60 * 60,
      '1'
    );
    expect(telegram.postMessage).toHaveBeenCalledWith(
      '@ofertas',
      expect.stringContaining('Pollo')
    );
  });

  it('solo consulta datos públicos y vigentes', async () => {
    await service.publishDaily(NOW);
    const where = prisma.product.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      forSale: true,
      status: 'AVAILABLE',
      commerce: { isPublic: true, user: { isActive: true } },
    });
    expect(where.OR).toEqual([
      { offerEndsAt: null },
      { offerEndsAt: { gt: NOW } },
    ]);
    expect(prisma.preorderLot.findMany.mock.calls[0][0].where).toEqual({
      status: 'OPEN',
      cutoffAt: { gt: NOW },
    });
  });

  it('si ya se publicó hoy (otra instancia o la segunda pasada), no repite', async () => {
    redis.setNx.mockResolvedValue(false);
    expect(await service.publishDaily(NOW)).toBe('already');
    expect(telegram.postMessage).not.toHaveBeenCalled();
  });

  it('sin nada que mostrar no toma el candado ni publica', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    prisma.preorderLot.findMany.mockResolvedValue([]);
    expect(await service.publishDaily(NOW)).toBe('empty');
    expect(redis.setNx).not.toHaveBeenCalled();
    expect(telegram.postMessage).not.toHaveBeenCalled();
  });

  it('si Telegram rechaza, libera el candado para reintentar', async () => {
    telegram.postMessage.mockResolvedValue(false);
    expect(await service.publishDaily(NOW)).toBe('failed');
    expect(redis.del).toHaveBeenCalledWith(
      'telegram:channel:digest:2026-12-26'
    );
  });
});
