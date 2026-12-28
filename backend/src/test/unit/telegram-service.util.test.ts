import {
  formatServiceDate,
  modalityFor,
  parseServiceDate,
} from '../../domains/commerce-core/search/telegram-service.util';

// 28/12/2026 11:00 en Caracas (UTC-4) = 15:00Z
const now = new Date('2026-12-28T15:00:00Z');

describe('parseServiceDate', () => {
  it('hoy, mañana y pasado mañana (con o sin tilde)', () => {
    expect(parseServiceDate('hoy', now)).toBe('2026-12-28');
    expect(parseServiceDate('Mañana', now)).toBe('2026-12-29');
    expect(parseServiceDate('manana', now)).toBe('2026-12-29');
    expect(parseServiceDate('pasado mañana', now)).toBe('2026-12-30');
  });

  it('usa el calendario de Caracas, no el del servidor (UTC)', () => {
    // 29/12 02:00Z = 28/12 22:00 en Caracas: «hoy» sigue siendo el 28.
    expect(parseServiceDate('hoy', new Date('2026-12-29T02:00:00Z'))).toBe(
      '2026-12-28'
    );
  });

  it('DD/MM y DD-MM; sin año, un día pasado se toma del año siguiente', () => {
    expect(parseServiceDate('30/12', now)).toBe('2026-12-30');
    expect(parseServiceDate('5-1', now)).toBe('2027-01-05');
    expect(parseServiceDate('05/01/2027', now)).toBe('2027-01-05');
  });

  it('rechaza fechas inválidas, pasadas, lejanas o texto cualquiera', () => {
    expect(parseServiceDate('31/02', now)).toBeNull();
    expect(parseServiceDate('27/12/2026', now)).toBeNull();
    expect(parseServiceDate('28/12/2027', now)).toBeNull();
    expect(parseServiceDate('algún día', now)).toBeNull();
    expect(parseServiceDate('', now)).toBeNull();
  });

  it('acepta hasta 90 días adelante, no 91', () => {
    // 28/12/2026 + 90 días = 28/03/2027
    expect(parseServiceDate('28/03/2027', now)).toBe('2027-03-28');
    expect(parseServiceDate('29/03/2027', now)).toBeNull();
  });
});

describe('modalityFor', () => {
  it('solo presencial o solo remoto; cualquier otra mezcla es ANY', () => {
    expect(modalityFor(['IN_PERSON'])).toBe('IN_PERSON');
    expect(modalityFor(['REMOTE'])).toBe('REMOTE');
    expect(modalityFor(['IN_PERSON', 'REMOTE'])).toBe('ANY');
    expect(modalityFor(['ANY'])).toBe('ANY');
    expect(modalityFor([])).toBe('ANY');
    expect(modalityFor(null)).toBe('ANY');
  });
});

describe('formatServiceDate', () => {
  it('escribe el día en español', () => {
    expect(formatServiceDate('2026-12-30')).toContain('30');
    expect(formatServiceDate('2026-12-30')).toContain('diciembre');
  });
});
