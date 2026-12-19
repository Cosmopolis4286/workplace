import {
  detectPromoterAlerts,
  type ActionLogInput,
} from '../../domains/commerce-core/promoters/promoter-alerts.util';

const NOW = new Date('2026-12-15T18:00:00Z'); // 14:00 en Venezuela
const at = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * 3_600_000);
const log = (over: Partial<ActionLogInput> = {}): ActionLogInput => ({
  promoterId: 'p1',
  createdAt: at(1),
  kind: 'stock_updated',
  ...over,
});
const many = (n: number, over: Partial<ActionLogInput> = {}) =>
  Array.from({ length: n }, () => log(over));

describe('detectPromoterAlerts', () => {
  it('sin actividad inusual no hay alertas', () => {
    expect(detectPromoterAlerts(many(20), NOW).size).toBe(0);
  });

  it('alerta de volumen: 150 cambios en 24 horas', () => {
    const res = detectPromoterAlerts(many(150), NOW).get('p1')!;
    expect(res.map((a) => a.code)).toContain('HIGH_VOLUME');
    expect(detectPromoterAlerts(many(149), NOW).size).toBe(0);
  });

  it('el volumen cuenta solo las últimas 24 horas', () => {
    expect(
      detectPromoterAlerts(many(150, { createdAt: at(30) }), NOW).size
    ).toBe(0);
  });

  it('madrugada usa la hora de Venezuela (UTC-4), no la UTC', () => {
    // 07:00 UTC = 03:00 en Venezuela → madrugada
    const night = new Date('2026-12-15T07:00:00Z');
    const res = detectPromoterAlerts(many(10, { createdAt: night }), NOW).get(
      'p1'
    )!;
    expect(res.map((a) => a.code)).toEqual(['NIGHT_ACTIVITY']);
    // 03:00 UTC = 23:00 del día anterior en Venezuela → no es madrugada
    const evening = new Date('2026-12-15T03:00:00Z');
    expect(
      detectPromoterAlerts(many(10, { createdAt: evening }), NOW).size
    ).toBe(0);
  });

  it('cambios de precio de 5× o más (subida o bajada) activan la alerta desde 3', () => {
    const up = log({
      kind: 'product_updated',
      before: { price: 2 },
      after: { price: 10 },
    });
    const down = log({
      kind: 'product_updated',
      before: { price: 10 },
      after: { price: 2 },
    });
    const small = log({
      kind: 'product_updated',
      before: { price: 2 },
      after: { price: 3 },
    });
    expect(detectPromoterAlerts([up, down, small], NOW).size).toBe(0);
    const res = detectPromoterAlerts([up, down, up, small], NOW).get('p1')!;
    expect(res).toEqual([
      expect.objectContaining({ code: 'EXTREME_PRICE_CHANGE', count: 3 }),
    ]);
  });

  it('ignora precios inválidos o en cero y acciones de más de una semana', () => {
    const zero = log({
      kind: 'product_updated',
      before: { price: 0 },
      after: { price: 50 },
    });
    expect(detectPromoterAlerts([zero, zero, zero], NOW).size).toBe(0);
    expect(
      detectPromoterAlerts(many(200, { createdAt: at(24 * 8) }), NOW).size
    ).toBe(0);
  });

  it('separa a cada promotor', () => {
    const res = detectPromoterAlerts(
      [...many(150, { promoterId: 'a' }), ...many(5, { promoterId: 'b' })],
      NOW
    );
    expect([...res.keys()]).toEqual(['a']);
  });
});
