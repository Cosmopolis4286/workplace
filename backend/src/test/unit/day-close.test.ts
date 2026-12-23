import {
  buildDayClose,
  dayRange,
} from '../../domains/platform/reports/day-close.util';

describe('dayRange', () => {
  it('día de Caracas: 04:00 UTC a 04:00 UTC', () => {
    const r = dayRange('2026-12-23');
    expect(r.from.toISOString()).toBe('2026-12-23T04:00:00.000Z');
    expect(r.to.toISOString()).toBe('2026-12-24T04:00:00.000Z');
  });
  it('rechaza fechas mal escritas o imposibles', () => {
    for (const bad of ['23-12-2026', '2026-12', '2026-13-40', '']) {
      expect(() => dayRange(bad)).toThrow(/Fecha inválida/);
    }
  });
});

describe('buildDayClose', () => {
  const base = {
    orders: [
      { method: 'CASH', total: 40, count: 2 },
      { method: 'TRANSFER', total: 25.5, count: 1 },
    ],
    counter: [
      { currency: 'USD', method: 'CASH', total: 10, count: 3 },
      { currency: 'VES', method: 'PAGO_MOVIL', total: 1200, count: 2 },
      { currency: 'VES', method: 'CASH', total: 300, count: 1 },
    ],
    purchases: 20,
    expenses: 8.25,
    lossesCostUsd: 6,
    lossesCount: 2,
    cashSessions: [
      {
        closedAt: new Date('2026-12-23T22:00:00Z'),
        difference: -1.5,
        differenceVes: null,
      },
    ],
  };

  it('suma por medio de pago en dólares y mantiene los bolívares aparte', () => {
    const r = buildDayClose(base);
    expect(r.sales.usd).toBe(75.5);
    expect(r.sales.ves).toBe(1500);
    expect(r.sales.count).toBe(9);
    expect(r.sales.byMethodUsd).toEqual([
      { method: 'CASH', total: 50, count: 5 },
      { method: 'TRANSFER', total: 25.5, count: 1 },
    ]);
    expect(r.sales.byMethodVes[0]).toEqual({
      method: 'PAGO_MOVIL',
      total: 1200,
      count: 2,
    });
  });

  it('neto de referencia = ventas en $ − compras − gastos; las mermas se informan aparte', () => {
    const r = buildDayClose(base);
    expect(r.netUsd).toBe(47.25);
    expect(r.losses).toEqual({ costUsd: 6, count: 2 });
  });

  it('muestra cómo cuadró la caja', () => {
    expect(buildDayClose(base).cash).toEqual([
      {
        closedAt: new Date('2026-12-23T22:00:00Z'),
        difference: -1.5,
        differenceVes: null,
      },
    ]);
  });

  it('una caja cerrada sin contar no aparece', () => {
    const r = buildDayClose({
      ...base,
      cashSessions: [
        {
          closedAt: new Date('2026-12-23T10:00:00Z'),
          difference: null,
          differenceVes: null,
        },
      ],
    });
    expect(r.cash).toEqual([]);
  });

  it('un día sin movimiento queda en cero', () => {
    const r = buildDayClose({
      orders: [],
      counter: [],
      purchases: 0,
      expenses: 0,
      lossesCostUsd: 0,
      lossesCount: 0,
      cashSessions: [],
    });
    expect(r.sales).toMatchObject({ count: 0, usd: 0, ves: 0 });
    expect(r.netUsd).toBe(0);
  });
});
