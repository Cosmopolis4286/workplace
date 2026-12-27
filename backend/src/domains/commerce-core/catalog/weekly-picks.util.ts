import { offerDiscountPercent } from '../../../common/utils/offer.util';

export interface WeeklyOffer {
  id: string;
  name: string;
  commerceName: string;
  ownerId: string;
  currency: string | null;
  price: number;
  compareAtPrice: number;
}

export interface WeeklyPick {
  name: string;
  commerceName: string;
  priceLabel: string;
  percent: number;
  favorite: boolean;
}

export const MAX_WEEKLY_PICKS = 5;
const MIN_PCT = 10;

export function priceLabel(price: number, currency: string | null): string {
  return currency === 'VES' ? `Bs ${price.toFixed(2)}` : `$${price.toFixed(2)}`;
}

/**
 * Las ofertas que le importan a una persona: las de sus favoritos primero y
 * luego las de las tiendas que sigue, de mayor a menor descuento (mínimo 10 %).
 * Cada producto sale una vez aunque sea favorito y de una tienda seguida.
 */
export function weeklyPicksFor(
  offers: WeeklyOffer[],
  favoriteProductIds: ReadonlySet<string>,
  followedOwnerIds: ReadonlySet<string>
): { picks: WeeklyPick[]; total: number } {
  const mine = offers
    .filter(
      (o) => favoriteProductIds.has(o.id) || followedOwnerIds.has(o.ownerId)
    )
    .map((o) => ({
      o,
      percent: offerDiscountPercent(o.price, o.compareAtPrice) ?? 0,
      favorite: favoriteProductIds.has(o.id),
    }))
    .filter((x) => x.percent >= MIN_PCT)
    .sort(
      (a, b) => Number(b.favorite) - Number(a.favorite) || b.percent - a.percent
    );
  return {
    total: mine.length,
    picks: mine.slice(0, MAX_WEEKLY_PICKS).map((x) => ({
      name: x.o.name,
      commerceName: x.o.commerceName,
      priceLabel: priceLabel(x.o.price, x.o.currency),
      percent: x.percent,
      favorite: x.favorite,
    })),
  };
}
