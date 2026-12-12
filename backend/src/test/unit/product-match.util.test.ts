import {
  isComparableProduct,
  productMatchKey,
} from '../../common/utils/product-match.util';

describe('productMatchKey', () => {
  const base = { name: 'Harina PAN', brand: 'PAN', unit: 'kg' };

  it('ignora mayúsculas, acentos, signos y espacios', () => {
    expect(
      productMatchKey({ name: '  harina  pan ', brand: 'Pan', unit: 'KG' })
    ).toBe(productMatchKey(base));
    expect(
      productMatchKey({ name: 'Café Molido', brand: 'Fama', unit: 'g' })
    ).toBe(
      productMatchKey({ name: 'cafe, molido!', brand: 'FAMA', unit: 'g' })
    );
  });

  it('distingue marca, unidad y nombre', () => {
    const k = productMatchKey(base);
    expect(productMatchKey({ ...base, brand: 'Otra' })).not.toBe(k);
    expect(productMatchKey({ ...base, unit: 'unidad' })).not.toBe(k);
    expect(productMatchKey({ ...base, name: 'Harina PAN integral' })).not.toBe(
      k
    );
  });

  it('sin unidad cuenta como "unidad"', () => {
    expect(productMatchKey({ name: 'Pan canilla', unit: null })).toBe(
      productMatchKey({ name: 'Pan canilla', unit: 'unidad' })
    );
  });

  it('no compara comida preparada, combos ni nombres muy cortos', () => {
    expect(productMatchKey({ ...base, preparationTime: 15 })).toBeNull();
    expect(productMatchKey({ ...base, isBundle: true })).toBeNull();
    expect(productMatchKey({ name: 'ab' })).toBeNull();
    expect(isComparableProduct({ name: 'Arroz', preparationTime: 0 })).toBe(
      false
    );
    expect(isComparableProduct({ name: 'Arroz', preparationTime: null })).toBe(
      true
    );
  });
});
