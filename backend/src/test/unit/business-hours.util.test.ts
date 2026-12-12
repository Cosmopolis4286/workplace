import { BadRequestException } from '@nestjs/common';
import {
  isOpenNow,
  normalizeBusinessHours,
} from '../../common/utils/business-hours.util';

describe('normalizeBusinessHours', () => {
  it('null/undefined → sin horario', () => {
    expect(normalizeBusinessHours(null)).toBeNull();
    expect(normalizeBusinessHours(undefined)).toBeNull();
  });

  it('semana sin franjas se guarda como null', () => {
    expect(normalizeBusinessHours({ days: { mon: [] } })).toBeNull();
  });

  it('completa días faltantes, zona por defecto y ordena franjas', () => {
    const r = normalizeBusinessHours({
      days: {
        mon: [
          { open: '14:00', close: '18:00' },
          { open: '08:00', close: '12:00' },
        ],
      },
    });
    expect(r?.timezone).toBe('America/Caracas');
    expect(r?.days.mon).toEqual([
      { open: '08:00', close: '12:00' },
      { open: '14:00', close: '18:00' },
    ]);
    expect(r?.days.sun).toEqual([]);
  });

  it('acepta franja nocturna', () => {
    const r = normalizeBusinessHours({
      days: { fri: [{ open: '18:00', close: '02:00' }] },
    });
    expect(r?.days.fri).toEqual([{ open: '18:00', close: '02:00' }]);
  });

  it('rechaza horas mal formadas, iguales o con solape', () => {
    const bad = (days: unknown) =>
      expect(() => normalizeBusinessHours({ days })).toThrow(
        BadRequestException
      );
    bad({ mon: [{ open: '8:00', close: '12:00' }] });
    bad({ mon: [{ open: '24:00', close: '12:00' }] });
    bad({ mon: [{ open: '09:00', close: '09:00' }] });
    bad({
      mon: [
        { open: '08:00', close: '12:00' },
        { open: '11:00', close: '14:00' },
      ],
    });
    bad({
      mon: [
        { open: '18:00', close: '02:00' },
        { open: '20:00', close: '22:00' },
      ],
    });
  });

  it('rechaza más de 3 franjas, días desconocidos, formato y zonas inválidas', () => {
    const r = { open: '01:00', close: '02:00' };
    expect(() =>
      normalizeBusinessHours({
        days: {
          mon: [
            r,
            { open: '03:00', close: '04:00' },
            { open: '05:00', close: '06:00' },
            { open: '07:00', close: '08:00' },
          ],
        },
      })
    ).toThrow(BadRequestException);
    expect(() => normalizeBusinessHours({ days: { xyz: [r] } })).toThrow(
      BadRequestException
    );
    expect(() => normalizeBusinessHours('lunes')).toThrow(BadRequestException);
    expect(() => normalizeBusinessHours({})).toThrow(BadRequestException);
    expect(() =>
      normalizeBusinessHours({ timezone: 'Mars/Base', days: { mon: [r] } })
    ).toThrow(BadRequestException);
  });

  it('acepta una zona IANA válida', () => {
    const r = normalizeBusinessHours({
      timezone: 'America/Bogota',
      days: { mon: [{ open: '08:00', close: '12:00' }] },
    });
    expect(r?.timezone).toBe('America/Bogota');
  });
});

describe('isOpenNow', () => {
  // Caracas = UTC-4 todo el año. 2026-12-07 es lunes.
  const at = (iso: string) => new Date(`${iso}-04:00`);
  const hours = normalizeBusinessHours({
    days: {
      mon: [
        { open: '09:00', close: '13:00' },
        { open: '15:00', close: '20:00' },
      ],
      fri: [{ open: '18:00', close: '02:00' }],
    },
  });

  it('null cuando no hay horario o su forma es rara', () => {
    expect(isOpenNow(null)).toBeNull();
    expect(isOpenNow({})).toBeNull();
    expect(isOpenNow('lunes')).toBeNull();
    expect(isOpenNow({ days: { mon: [] } })).toBeNull();
    expect(
      isOpenNow({ days: { mon: [{ open: 'x', close: 'y' }] } })
    ).toBeNull();
  });

  it('abierto dentro de una franja y cerrado en el descanso', () => {
    expect(isOpenNow(hours, at('2026-12-07T10:00:00'))).toBe(true);
    expect(isOpenNow(hours, at('2026-12-07T14:00:00'))).toBe(false);
    expect(isOpenNow(hours, at('2026-12-07T21:00:00'))).toBe(false);
  });

  it('franja nocturna sigue abierta después de medianoche', () => {
    expect(isOpenNow(hours, at('2026-12-11T23:00:00'))).toBe(true);
    expect(isOpenNow(hours, at('2026-12-12T01:00:00'))).toBe(true);
    expect(isOpenNow(hours, at('2026-12-12T03:00:00'))).toBe(false);
  });
});
