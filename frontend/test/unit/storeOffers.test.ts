import { describe, it, expect } from 'vitest'
import { buildOfferRows, isCheaperElsewhere, offersLabel, type StoreOffer } from '../../utils/storeOffers'

const money = (n: number) => `$${n.toFixed(2)}`
const offer = (id: string, price: number, commerce: Partial<StoreOffer['commerce']> = {}): StoreOffer => ({
  productId: `p-${id}`, price, unit: 'kg', image: null,
  commerce: { id, name: `T${id}`, slug: `t-${id}`, city: 'Caracas', rating: null, reviewsCount: 0, ...commerce },
})
// Lunes 2026-12-07 10:00 en Caracas (UTC-4)
const monday10 = new Date('2026-12-07T10:00:00-04:00')
const hoursOpenMon = { days: { mon: [{ open: '08:00', close: '20:00' }] } }
const hoursClosedMon = { days: { tue: [{ open: '08:00', close: '20:00' }] } }

describe('offersLabel / isCheaperElsewhere', () => {
  it('singular, plural y vacío', () => {
    expect(offersLabel({ count: 1, minPrice: 2 }, money)).toBe('Otra tienda desde $2.00')
    expect(offersLabel({ count: 3, minPrice: 2.5 }, money)).toBe('Otras 3 tiendas desde $2.50')
    expect(offersLabel({ count: 0, minPrice: 2 }, money)).toBe('')
    expect(offersLabel(undefined, money)).toBe('')
  })
  it('detecta si otra tienda es más barata', () => {
    expect(isCheaperElsewhere(3, { count: 2, minPrice: 2 })).toBe(true)
    expect(isCheaperElsewhere(2, { count: 2, minPrice: 2 })).toBe(false)
    expect(isCheaperElsewhere(2, null)).toBe(false)
  })
})

describe('buildOfferRows', () => {
  it('marca la más barata entre las abiertas, no entre las cerradas', () => {
    const rows = buildOfferRows([
      offer('a', 1, { businessHours: hoursClosedMon }), // más barata pero cerrada
      offer('b', 2, { businessHours: hoursOpenMon }),
      offer('c', 3),
    ], money, monday10)
    expect(rows.map(r => r.cheapest)).toEqual([false, true, false])
    expect(rows[0].status?.open).toBe(false)
  })

  it('si todas están cerradas, la más barata de todas', () => {
    const rows = buildOfferRows([
      offer('a', 2, { businessHours: hoursClosedMon }),
      offer('b', 1, { businessHours: hoursClosedMon }),
    ], money, monday10)
    expect(rows.map(r => r.cheapest)).toEqual([false, true])
  })

  it('marca la más rápida solo si hay con qué comparar y arma el resumen de envío', () => {
    const rows = buildOfferRows([
      offer('a', 2, { settings: { avgDeliveryTime: 45, deliveryZones: [{ name: 'x', fee: 2 }], pickupEnabled: false } }),
      offer('b', 3, { settings: { avgDeliveryTime: 20, deliveryZones: [{ name: 'x', fee: 0 }], pickupEnabled: false } }),
    ], money, monday10)
    expect(rows.map(r => r.fastest)).toEqual([false, true])
    expect(rows[0].delivery).toBe('Envío $2.00 · Entrega ~45 min')
    expect(rows[1].delivery).toBe('Envío gratis · Entrega ~20 min')

    const single = buildOfferRows([offer('a', 2, { settings: { avgDeliveryTime: 45 } })], money, monday10)
    expect(single[0].fastest).toBe(false)
  })

  it('empates de precio: todas las empatadas son "la más barata"', () => {
    const rows = buildOfferRows([offer('a', 2), offer('b', 2)], money, monday10)
    expect(rows.map(r => r.cheapest)).toEqual([true, true])
  })
})
