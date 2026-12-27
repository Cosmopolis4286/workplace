import { dueReorder } from '../../domains/commerce-core/catalog/reorder-cadence.util';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-27T14:00:00Z');
const ago = (days: number) => new Date(now.getTime() - days * DAY);
const order = (id: string, daysAgo: number, status = 'CLOSED') => ({
  id,
  createdAt: ago(daysAgo),
  status,
});

describe('dueReorder', () => {
  it('con un solo pedido terminado no hay hábito', () => {
    expect(dueReorder([order('a', 14)], now)).toBeNull();
  });

  it('avisa cuando se cumple el ritmo (cada ~14 días y ya pasaron 14)', () => {
    const res = dueReorder([order('a', 28), order('b', 14)], now);
    expect(res).toEqual({ orderId: 'b', daysSince: 14 });
  });

  it('todavía no toca antes de cumplirse el ritmo', () => {
    expect(dueReorder([order('a', 24), order('b', 10)], now)).toBeNull();
  });

  it('deja de avisar pasada una semana del momento esperado', () => {
    expect(dueReorder([order('a', 50), order('b', 36)], now)).toBeNull();
    // 14 de ritmo + 7 de ventana = 21: a los 21 todavía, a los 22 ya no.
    expect(dueReorder([order('a', 35), order('b', 21)], now)).not.toBeNull();
    expect(dueReorder([order('a', 36), order('b', 22)], now)).toBeNull();
  });

  it('usa la mediana: un pedido atípico no cambia el ritmo', () => {
    // intervalos 7, 7, 40 → mediana 7
    const res = dueReorder(
      [order('a', 61), order('b', 54), order('c', 47), order('d', 7)],
      now
    );
    expect(res?.orderId).toBe('d');
  });

  it('el ritmo se acota: compras seguidas cuentan como cada 3 días', () => {
    // pidió con 1 día de diferencia; a los 2 días aún no toca, a los 3 sí
    expect(dueReorder([order('a', 3), order('b', 2)], now)).toBeNull();
    expect(dueReorder([order('a', 4), order('b', 3)], now)).toEqual({
      orderId: 'b',
      daysSince: 3,
    });
  });

  it('no avisa si ya volvió a pedir (en curso o terminado), pero sí si el nuevo se canceló', () => {
    const base = [order('a', 28), order('b', 14)];
    expect(dueReorder([...base, order('c', 1, 'PENDING')], now)).toBeNull();
    expect(dueReorder([...base, order('c', 1, 'CLOSED')], now)).toBeNull();
    expect(dueReorder([...base, order('c', 1, 'CANCELLED')], now)).toEqual({
      orderId: 'b',
      daysSince: 14,
    });
  });

  it('los pedidos cancelados no cuentan para el ritmo', () => {
    expect(
      dueReorder(
        [order('a', 28), order('x', 21, 'CANCELLED'), order('b', 14)],
        now
      )
    ).toEqual({ orderId: 'b', daysSince: 14 });
  });
});
