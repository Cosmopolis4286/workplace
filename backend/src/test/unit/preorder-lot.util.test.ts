import {
  canTransition,
  checkReservationItems,
  normalizePhone,
  decideCutoff,
  depositAmount,
  orderTotal,
  tempOutOfRange,
} from '../../domains/commerce-core/preorder-lots/preorder-lot.util';

describe('preorder-lot.util', () => {
  it('el lote solo avanza hacia adelante', () => {
    expect(canTransition('OPEN', 'CONFIRMED')).toBe(true);
    expect(canTransition('CONFIRMED', 'IN_TRANSIT')).toBe(true);
    expect(canTransition('IN_TRANSIT', 'ARRIVED')).toBe(true);
    expect(canTransition('ARRIVED', 'DELIVERED')).toBe(true);
    expect(canTransition('OPEN', 'IN_TRANSIT')).toBe(false);
    expect(canTransition('DELIVERED', 'OPEN')).toBe(false);
    expect(canTransition('CANCELLED', 'OPEN')).toBe(false);
  });

  it('se puede cancelar hasta que el lote llega, no después', () => {
    expect(canTransition('OPEN', 'CANCELLED')).toBe(true);
    expect(canTransition('CONFIRMED', 'CANCELLED')).toBe(true);
    expect(canTransition('IN_TRANSIT', 'CANCELLED')).toBe(true);
    expect(canTransition('ARRIVED', 'CANCELLED')).toBe(false);
    expect(canTransition('DELIVERED', 'CANCELLED')).toBe(false);
  });

  it('al corte: confirma con el mínimo exacto, cancela por debajo', () => {
    expect(decideCutoff(400, 400)).toBe('CONFIRM');
    expect(decideCutoff(399.9, 400)).toBe('CANCEL');
    expect(decideCutoff(0, 400)).toBe('CANCEL');
  });

  it('temperatura: fuera de rango solo si pasa el máximo', () => {
    expect(tempOutOfRange(4, 4)).toBe(false);
    expect(tempOutOfRange(4.1, 4)).toBe(true);
    expect(tempOutOfRange(-18, -15)).toBe(false);
    expect(tempOutOfRange(-10, -15)).toBe(true);
    expect(tempOutOfRange(30, null)).toBe(false);
  });

  it('total del pedido usa kilos finales si existen, si no los reservados', () => {
    const total = orderTotal([
      { requestedKg: 10, finalKg: null, unitPrice: 7.5 },
      { requestedKg: 5, finalKg: 4.5, unitPrice: 10 },
    ]);
    expect(total).toBe(120); // 75 + 45
  });

  it('adelanto: porcentaje del total redondeado a centavos', () => {
    expect(depositAmount(120, 30)).toBe(36);
    expect(depositAmount(33.33, 50)).toBe(16.67);
    expect(depositAmount(120, 0)).toBe(0);
  });
});

describe('normalizePhone', () => {
  it('toma los números locales como Venezuela y deja solo dígitos', () => {
    expect(normalizePhone('0414-123 4567')).toBe('584141234567');
    expect(normalizePhone('414 123 4567')).toBe('584141234567');
    expect(normalizePhone('+58 414 123 4567')).toBe('584141234567');
    expect(normalizePhone('0058 414 1234567')).toBe('584141234567');
    expect(normalizePhone('+1 305 555 0123')).toBe('13055550123');
  });
  it('rechaza lo que no parece un teléfono', () => {
    for (const bad of ['', 'abc', '12345', '0414', '1'.repeat(20)]) {
      expect(normalizePhone(bad)).toBeNull();
    }
  });
});

describe('checkReservationItems', () => {
  const products = [
    { id: 'a', name: 'Camarón', minOrderKg: 2 },
    { id: 'b', name: 'Pargo', minOrderKg: 1 },
  ];
  it('suma los kilos pedidos', () => {
    const r = checkReservationItems(products, [
      { productId: 'a', kg: 2 },
      { productId: 'b', kg: 3.5 },
    ]);
    expect(r.requested).toBe(5.5);
  });
  it('rechaza producto ajeno, repetido o bajo el mínimo', () => {
    expect(() =>
      checkReservationItems(products, [{ productId: 'z', kg: 5 }])
    ).toThrow(/no es de este lote/);
    expect(() =>
      checkReservationItems(products, [
        { productId: 'a', kg: 2 },
        { productId: 'a', kg: 2 },
      ])
    ).toThrow(/repetidos/);
    expect(() =>
      checkReservationItems(products, [{ productId: 'a', kg: 1 }])
    ).toThrow(/mínimo de "Camarón" es 2 kg/);
  });
});
