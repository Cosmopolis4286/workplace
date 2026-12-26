import { describe, it, expect } from 'vitest'
import {
  commerceToCustomerText,
  commerceToDriverText,
  deliveryWhatsappUrl,
  driverSettlementText,
  driverToCustomerText,
} from '../../utils/deliveryWhatsapp'

describe('enlace de WhatsApp para entregas', () => {
  it('normaliza el teléfono venezolano y codifica el texto', () => {
    expect(deliveryWhatsappUrl('0414-123.45.67', 'Hola & chao')).toBe(
      'https://wa.me/584141234567?text=Hola%20%26%20chao'
    )
  })

  it('sin teléfono válido abre WhatsApp para elegir el contacto', () => {
    expect(deliveryWhatsappUrl(null, 'Hola')).toBe('https://wa.me/?text=Hola')
    expect(deliveryWhatsappUrl('123', 'Hola')).toBe('https://wa.me/?text=Hola')
  })
})

describe('comercio → cliente', () => {
  const base = { customerName: 'María José Pérez', commerceName: 'Bodega Sol', orderNumber: 'A-12' }

  it('en camino: nombra al repartidor y da el código', () => {
    const t = commerceToCustomerText({ ...base, status: 'IN_TRANSIT', driverName: 'Luis', deliveryCode: '4821' })
    expect(t).toContain('Hola María,')
    expect(t).toContain('A-12 de Bodega Sol ya va en camino con Luis')
    expect(t).toContain('código: 4821')
  })

  it('asignada: sale en breve; pendiente: se está preparando', () => {
    expect(commerceToCustomerText({ ...base, status: 'ASSIGNED' })).toContain('ya tiene repartidor')
    expect(commerceToCustomerText({ ...base, status: 'PENDING' })).toContain('estamos preparando')
  })

  it('sin código ni comercio no deja huecos', () => {
    const t = commerceToCustomerText({ customerName: 'Ana', orderNumber: 'X1', status: 'IN_TRANSIT' })
    expect(t).toBe('Hola Ana, tu pedido X1 ya va en camino. ¡Gracias!')
  })
})

describe('repartidor → cliente', () => {
  it('voy en camino / ya llegué', () => {
    const o = { customerName: 'Pedro Gil', orderNumber: 'A-1', driverName: 'Luis' }
    expect(driverToCustomerText({ ...o, kind: 'onTheWay' })).toContain('voy en camino con tu pedido A-1. Soy Luis')
    expect(driverToCustomerText({ ...o, kind: 'arrived' })).toContain('ya llegué con tu pedido A-1')
  })
})

describe('repartidor → comercio (rendición)', () => {
  const o = { driverName: 'Luis', deliveriesCount: 2, cashCollected: 24, earnings: 4 }

  it('si debe entregar, dice cuánto', () => {
    const t = driverSettlementText({ ...o, net: 20 })
    expect(t).toContain('2 entregas')
    expect(t).toContain('Te debo entregar $20,00')
  })

  it('si el comercio le debe, lo dice en positivo', () => {
    expect(driverSettlementText({ ...o, deliveriesCount: 1, cashCollected: 0, net: -4 })).toContain('Tú me debes $4,00')
  })

  it('si queda justo, propone cerrar', () => {
    expect(driverSettlementText({ ...o, net: 0 })).toContain('Queda todo justo')
  })
})

describe('comercio → repartidor (asignación)', () => {
  it('avisa la entrega con pedido, dirección y nota, sin teléfono del cliente', () => {
    const t = commerceToDriverText({
      driverName: 'Luis Pérez',
      commerceName: 'Bodega Sol',
      orderNumber: 'A-12',
      address: ' Calle 5, casa azul ',
      note: 'tocar el portón',
    })
    expect(t).toBe(
      'Hola Luis, tienes una entrega nueva de Bodega Sol: pedido A-12 a Calle 5, casa azul. Nota: tocar el portón. Ábrela en «Mis entregas» de WorkPlace y avísame cuando salgas.'
    )
    expect(t).not.toMatch(/\d{7,}/)
  })

  it('sin comercio ni nota no deja huecos', () => {
    const t = commerceToDriverText({ driverName: 'Ana', orderNumber: 'X1', address: 'Plaza' })
    expect(t).toBe(
      'Hola Ana, tienes una entrega nueva: pedido X1 a Plaza. Ábrela en «Mis entregas» de WorkPlace y avísame cuando salgas.'
    )
  })
})
