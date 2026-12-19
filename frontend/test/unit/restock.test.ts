import { describe, it, expect } from 'vitest'
import { restockMessage, restockWhatsappUrl } from '../../utils/restock'

describe('pedido de reposición por WhatsApp', () => {
  it('arma el mensaje con proveedor, cantidad y comercio', () => {
    const text = restockMessage({ supplierName: 'Distribuidora Sur', productName: 'Harina PAN', quantity: 24, commerceName: 'Abasto Ana' })
    expect(text).toContain('Hola Distribuidora Sur')
    expect(text).toContain('de Abasto Ana')
    expect(text).toContain('24 unidades de Harina PAN')
  })

  it('funciona sin proveedor ni comercio', () => {
    expect(restockMessage({ productName: 'Arroz', quantity: 1 })).toBe(
      'Hola, te escribo. Necesito reponer 1 unidades de Arroz. ¿Tienes disponible y a qué precio? Gracias.',
    )
  })

  it('usa el teléfono del proveedor en formato internacional', () => {
    const url = restockWhatsappUrl('0414-1234567', 'hola')
    expect(url).toBe('https://wa.me/584141234567?text=hola')
    expect(restockWhatsappUrl(null, 'hola')).toBe('https://wa.me/?text=hola')
  })
})
