import {
  isWholeUnit,
  splitStock,
  stockAvailable,
} from '../../common/utils/stock-fraction.util';
import { stockColumns } from '../../domains/commerce-core/menu/menu.service';

describe('stock-fraction.util', () => {
  it('parte una cantidad en entero + parte ya vendida', () => {
    expect(splitStock(12.5)).toEqual({ stock: 13, stockFraction: 0.5 });
    expect(splitStock(12)).toEqual({ stock: 12, stockFraction: 0 });
    expect(splitStock(0.25)).toEqual({ stock: 1, stockFraction: 0.75 });
    expect(splitStock(0)).toEqual({ stock: 0, stockFraction: 0 });
    expect(splitStock(0.001)).toEqual({ stock: 1, stockFraction: 0.999 });
  });

  it('ida y vuelta: lo que se guarda vuelve igual', () => {
    for (const x of [0, 0.001, 0.1, 0.25, 1, 1.333, 12.5, 99.999, 1000]) {
      const { stock, stockFraction } = splitStock(x);
      expect(stockAvailable(stock, stockFraction)).toBe(x);
      expect(stockFraction).toBeGreaterThanOrEqual(0);
      expect(stockFraction).toBeLessThan(1);
    }
  });

  it('rechaza negativos y no numéricos', () => {
    expect(() => splitStock(-1)).toThrow(RangeError);
    expect(() => splitStock(Number.NaN)).toThrow(RangeError);
  });

  it('lo disponible nunca es negativo y acepta la fracción como texto o Decimal', () => {
    expect(stockAvailable(3, '0.500')).toBe(2.5);
    expect(stockAvailable(3, { toString: () => '0.25' })).toBe(2.75);
    expect(stockAvailable(0, 0.5)).toBe(0);
    expect(stockAvailable(5, null)).toBe(5);
    expect(stockAvailable(5, undefined)).toBe(5);
  });

  it('«unidad» solo admite enteros; kg y litros no', () => {
    expect(isWholeUnit('unidad')).toBe(true);
    expect(isWholeUnit(' Unidades ')).toBe(true);
    expect(isWholeUnit(undefined)).toBe(true);
    expect(isWholeUnit('kg')).toBe(false);
    expect(isWholeUnit('L')).toBe(false);
    expect(isWholeUnit('paquete')).toBe(true);
    expect(isWholeUnit('Caja')).toBe(true);
    expect(isWholeUnit(' Litros ')).toBe(false);
  });
});

describe('stockColumns (stock escrito por la persona → columnas)', () => {
  it('un producto en kg guarda 12,5 como 13 con 0,5 vendido', () => {
    expect(stockColumns(12.5, 'kg')).toEqual({ stock: 13, stockFraction: 0.5 });
  });

  it('un entero limpia la fracción vieja', () => {
    expect(stockColumns(10, 'kg')).toEqual({ stock: 10, stockFraction: 0 });
    expect(stockColumns(10, 'unidad')).toEqual({ stock: 10, stockFraction: 0 });
  });

  it('un producto por unidad rechaza decimales con un mensaje que explica qué hacer', () => {
    expect(() => stockColumns(2.5, 'unidad')).toThrow(/por unidad/);
    expect(() => stockColumns(2.5, undefined)).toThrow(/kg o litros/);
  });
});
