import { describe, it, expect } from 'vitest'
import { cardDeliveryLine, cardPrice } from '../../utils/storeDelivery'

const money = (n: number) => `$${n}`

describe('cardDeliveryLine', () => {
  it('envío, tiempo y gratis desde en una línea corta, sin el número de zonas', () => {
    expect(cardDeliveryLine({
      deliveryZones: [{ name: 'A', fee: 1 }, { name: 'B', fee: 2 }],
      avgDeliveryTime: 30,
      freeDeliveryMinimum: 20,
    }, money)).toBe('Envío desde $1 · ~30 min · Gratis desde $20')
  })

  it('envío gratis en una sola zona', () => {
    expect(cardDeliveryLine({ deliveryZones: [{ name: 'A', fee: 0 }] }, money)).toBe('Envío gratis')
  })

  it('sin reparto o sin datos queda vacío (el solo retiro no ocupa la tarjeta)', () => {
    expect(cardDeliveryLine({ pickupEnabled: true }, money)).toBe('')
    expect(cardDeliveryLine(null, money)).toBe('')
  })

  it('el tiempo de entrega solo se muestra si hay reparto', () => {
    expect(cardDeliveryLine({ avgDeliveryTime: 30 }, money)).toBe('')
  })
})

describe('cardPrice', () => {
  it('enteros sin decimales y el resto con dos', () => {
    expect(cardPrice(10)).toBe('10')
    expect(cardPrice(2.1)).toBe('2,10')
    expect(cardPrice(0.5)).toBe('0,50')
    expect(cardPrice(1234.5)).toBe('1.234,50')
  })

  it('valor inválido', () => {
    expect(cardPrice(Number.NaN)).toBe('—')
  })
})
