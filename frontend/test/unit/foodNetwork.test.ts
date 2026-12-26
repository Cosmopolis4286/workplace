import { describe, it, expect } from 'vitest'
import { deliveryLine, etaLabel, openFirst, type DeliveryOffer } from '../../utils/foodNetwork'

const money = (n: number) => `$${n.toFixed(2)}`
const base: DeliveryOffer = { mode: 'NONE', fromFee: null, pickup: true, prepMinutes: 20, deliveryMinutes: 30 }

describe('deliveryLine', () => {
  it('reparto de la plataforma, propio y solo retiro', () => {
    expect(deliveryLine({ ...base, mode: 'PLATFORM', fromFee: 1.5 }, money)).toBe('🛵 Reparto por WorkPlace · desde $1.50')
    expect(deliveryLine({ ...base, mode: 'OWN', fromFee: 0 }, money)).toBe('🛵 Reparto propio · gratis')
    expect(deliveryLine(base, money)).toBe('🏪 Solo retiro en el local')
    expect(deliveryLine({ ...base, pickup: false }, money)).toBe('')
    expect(deliveryLine(null, money)).toBe('')
  })
})

describe('etaLabel', () => {
  it('suma la entrega solo si hay reparto', () => {
    expect(etaLabel({ ...base, mode: 'PLATFORM', fromFee: 1 })).toBe('~50 min')
    expect(etaLabel(base)).toBe('~20 min')
    expect(etaLabel({ ...base, prepMinutes: null })).toBe('')
  })
})

describe('openFirst', () => {
  it('abiertos, luego sin horario, luego cerrados; estable', () => {
    const list = [
      { n: 'a', openNow: false }, { n: 'b', openNow: true }, { n: 'c', openNow: null }, { n: 'd', openNow: true },
    ]
    expect(openFirst(list).map(x => x.n)).toEqual(['b', 'd', 'c', 'a'])
  })
})
