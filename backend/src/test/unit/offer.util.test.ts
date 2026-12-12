import {
  offerDiscountPercent,
  startsNotifiableOffer,
} from '../../common/utils/offer.util';

describe('offer.util', () => {
  it('calcula el descuento y exige un precio anterior mayor', () => {
    expect(offerDiscountPercent(8, 10)).toBe(20);
    expect(offerDiscountPercent('5.00', '8.00')).toBe(38);
    expect(offerDiscountPercent(9.99, 10)).toBe(1);
    expect(offerDiscountPercent(10, 10)).toBeNull();
    expect(offerDiscountPercent(10, null)).toBeNull();
    expect(offerDiscountPercent(10, 0)).toBeNull();
  });

  it('avisa al abrir una oferta nueva con al menos 10% de descuento', () => {
    expect(
      startsNotifiableOffer(
        { price: 10, compareAtPrice: null },
        { price: 8, compareAtPrice: 10 }
      )
    ).toBe(true);
    // producto nuevo ya con oferta
    expect(startsNotifiableOffer(null, { price: 8, compareAtPrice: 10 })).toBe(
      true
    );
  });

  it('no avisa por descuentos pequeños', () => {
    expect(
      startsNotifiableOffer(
        { price: 10, compareAtPrice: null },
        { price: 9.5, compareAtPrice: 10 }
      )
    ).toBe(false);
  });

  it('no avisa si la oferta ya existía (retoque o cambio de precio)', () => {
    expect(
      startsNotifiableOffer(
        { price: 8, compareAtPrice: 10 },
        { price: 7, compareAtPrice: 10 }
      )
    ).toBe(false);
  });

  it('no avisa sin oferta', () => {
    expect(
      startsNotifiableOffer(
        { price: 10, compareAtPrice: null },
        { price: 10, compareAtPrice: null }
      )
    ).toBe(false);
  });
});
