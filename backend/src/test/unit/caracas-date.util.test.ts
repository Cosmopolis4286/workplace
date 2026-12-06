import {
  CARACAS_TIME_ZONE,
  caracasDateTime,
  caracasDayStart,
  caracasHour,
  caracasMonthStart,
  caracasYmd,
  caracasYmdOf,
  isTodayOrFutureInCaracas,
} from '../../common/utils/caracas-date.util';

describe('caracas-date.util (el servidor corre en UTC, Caracas es UTC-4)', () => {
  it('una fecha sin hora es la medianoche de Caracas: se ve ese mismo día', () => {
    expect(caracasDateTime('2026-12-10').toISOString()).toBe(
      '2026-12-10T04:00:00.000Z'
    );
    expect(caracasYmd(caracasDateTime('2026-12-10'))).toBe('2026-12-10');
  });

  it('la hora pedida es hora de Caracas, no UTC', () => {
    expect(caracasDateTime('2026-12-10', '09:00').toISOString()).toBe(
      '2026-12-10T13:00:00.000Z'
    );
    expect(caracasDateTime('2026-12-10', '20:00').toISOString()).toBe(
      '2026-12-11T00:00:00.000Z'
    );
  });

  it('una fecha ISO con hora se toma por su día en Caracas', () => {
    // 12:00 en Caracas (lo que manda la conversión de consultas).
    expect(caracasYmdOf('2026-12-10T16:00:00.000Z')).toBe('2026-12-10');
    // 21:00 en Caracas ya es 01:00Z del día siguiente.
    expect(caracasYmdOf('2026-12-11T01:00:00.000Z')).toBe('2026-12-10');
    expect(
      caracasDateTime('2026-12-11T01:00:00.000Z', '09:00').toISOString()
    ).toBe('2026-12-10T13:00:00.000Z');
  });

  it('rechaza fechas inválidas', () => {
    expect(caracasYmdOf('no-es-fecha')).toBeNull();
    expect(caracasYmdOf('2026-13-45')).toBeNull();
    expect(() => caracasDateTime('xx')).toThrow();
  });

  it('"hoy" es el día de Caracas: a las 9 p. m. todavía se puede pedir el mismo día', () => {
    // 21:00 en Caracas = 01:00Z del día siguiente.
    const night = new Date('2026-12-11T01:00:00.000Z');
    expect(isTodayOrFutureInCaracas('2026-12-10', night)).toBe(true);
    expect(isTodayOrFutureInCaracas('2026-12-09', night)).toBe(false);
    expect(isTodayOrFutureInCaracas('2026-12-11', night)).toBe(true);
  });

  it('un día pasado no vale al amanecer', () => {
    const morning = new Date('2026-12-10T12:00:00.000Z');
    expect(isTodayOrFutureInCaracas('2026-12-09', morning)).toBe(false);
    expect(isTodayOrFutureInCaracas('2026-12-10', morning)).toBe(true);
  });
});

describe('inicio de día y de mes en Caracas (para "hoy" y "ingresos del mes")', () => {
  const iso = (d: Date) => d.toISOString();

  it('el 30 de noviembre a las 10 pm locales ya es diciembre en UTC, pero sigue siendo noviembre', () => {
    // 2026-12-01T02:00Z = 30 nov 22:00 en Caracas.
    expect(iso(caracasMonthStart(new Date('2026-12-01T02:00:00Z')))).toBe(
      '2026-11-01T04:00:00.000Z'
    );
  });

  it('pasada la medianoche local ya es el mes nuevo', () => {
    expect(iso(caracasMonthStart(new Date('2026-12-01T05:00:00Z')))).toBe(
      '2026-12-01T04:00:00.000Z'
    );
  });

  it('mes anterior y cruce de año', () => {
    const now = new Date('2027-01-10T12:00:00Z');
    expect(iso(caracasMonthStart(now, 0))).toBe('2027-01-01T04:00:00.000Z');
    expect(iso(caracasMonthStart(now, -1))).toBe('2026-12-01T04:00:00.000Z');
    expect(iso(caracasMonthStart(now, -2))).toBe('2026-11-01T04:00:00.000Z');
  });

  it('una venta de las 8 pm del 30 de noviembre cae en noviembre, no en diciembre', () => {
    const decemberStart = caracasMonthStart(new Date('2026-12-15T12:00:00Z'));
    const sale = new Date('2026-12-01T00:00:00Z'); // 30 nov 20:00 local
    expect(sale.getTime()).toBeLessThan(decemberStart.getTime());
  });

  it('inicio del día: a las 10 pm locales "hoy" sigue siendo el mismo día local', () => {
    // 2026-12-06T02:00Z = 5 dic 22:00 en Caracas.
    const night = new Date('2026-12-06T02:00:00Z');
    expect(iso(caracasDayStart(night))).toBe('2026-12-05T04:00:00.000Z');
    expect(iso(caracasDayStart(night, -1))).toBe('2026-12-04T04:00:00.000Z');
    expect(iso(caracasDayStart(new Date('2026-12-06T05:00:00Z')))).toBe(
      '2026-12-06T04:00:00.000Z'
    );
  });

  it('la zona con que se cuentan es la de Venezuela', () => {
    expect(CARACAS_TIME_ZONE).toBe('America/Caracas');
  });
});

describe('caracasHour (la hora pico no puede salir corrida 4 horas)', () => {
  it('un pedido de las 12:00 locales (16:00 UTC) cuenta en la hora 12', () => {
    expect(caracasHour(new Date('2026-12-05T16:00:00Z'))).toBe(12);
  });

  it('antes de las 4 am UTC todavía es el día anterior por la noche', () => {
    // 02:30 UTC = 22:30 en Caracas.
    expect(caracasHour(new Date('2026-12-06T02:30:00Z'))).toBe(22);
    expect(caracasHour(new Date('2026-12-06T04:00:00Z'))).toBe(0);
  });
});
