import {
  caracasDateTime,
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
