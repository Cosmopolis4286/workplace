import { describe, it, expect } from 'vitest'
import { sortByPaymentPriority } from '../../utils/paymentMethodOrder'

describe('sortByPaymentPriority', () => {
  it('pone Pago Móvil primero y efectivo al final', () => {
    const out = sortByPaymentPriority([
      { id: 'a', method: 'CASH' },
      { id: 'b', method: 'ZELLE' },
      { id: 'c', method: 'PAGO_MOVIL' },
      { id: 'd', method: 'BANK_TRANSFER' },
    ])
    expect(out.map(a => a.id)).toEqual(['c', 'd', 'b', 'a'])
  })

  it('es estable dentro de un mismo método y no muta la entrada', () => {
    const input = [
      { id: '1', method: 'PAGO_MOVIL' },
      { id: '2', method: 'PAGO_MOVIL' },
    ]
    expect(sortByPaymentPriority(input).map(a => a.id)).toEqual(['1', '2'])
    expect(input.map(a => a.id)).toEqual(['1', '2'])
  })

  it('los métodos desconocidos van al final', () => {
    const out = sortByPaymentPriority([
      { id: 'x', method: 'OTRO' },
      { id: 'y', method: 'CASH' },
    ])
    expect(out.map(a => a.id)).toEqual(['y', 'x'])
  })
})
