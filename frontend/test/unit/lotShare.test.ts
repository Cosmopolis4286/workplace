import { describe, expect, it } from 'vitest'
import { guestContactText, guestOrderUrl, guestToOrganizerText, lotShareText, lotUrl, readGuestOrders, saveGuestOrder, whatsappTo } from '../../utils/lotShare'

const mem = () => {
  const m: Record<string, string> = {}
  return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v } }
}

describe('lotShare', () => {
  it('enlaces sin barras dobles', () => {
    expect(lotUrl('https://app.example.com/', 'abc')).toBe('https://app.example.com/lote/abc')
    expect(guestOrderUrl('http://localhost:3000', 'tok')).toBe('http://localhost:3000/reserva/tok')
  })

  it('mensaje del lote con precios, fechas y enlace', () => {
    const t = lotShareText({
      title: 'Camarón de Carúpano', cutoffAt: '2026-12-26T16:00:00Z', deliveryAt: '2026-12-28T16:00:00Z',
      products: [{ name: 'Camarón', pricePerKg: 8 }, { name: 'Pargo', pricePerKg: 5.5, currencyCode: 'USD' }],
    }, 'https://x/lote/1')
    expect(t).toContain('«Camarón de Carúpano»')
    expect(t).toContain('Camarón $8,00/kg, Pargo $5,50/kg')
    expect(t).toContain('sin crear cuenta: https://x/lote/1')
  })

  it('wa.me al número con solo dígitos', () => {
    expect(whatsappTo('+58 414-123 4567', 'hola')).toBe('https://wa.me/584141234567?text=hola')
    // Números locales venezolanos: se les pone el 58
    expect(whatsappTo('0416-7778899', 'hola')).toBe('https://wa.me/584167778899?text=hola')
    expect(whatsappTo('416 777 8899', 'hola')).toBe('https://wa.me/584167778899?text=hola')
    expect(whatsappTo(null, 'hola')).toBe('https://wa.me/?text=hola')
  })

  it('mensajes de contacto', () => {
    expect(guestContactText('Luis Pérez', 'Camarón')).toBe('Hola Luis, te escribo por tu reserva en «Camarón».')
    expect(guestToOrganizerText('Camarón', ' Luis ')).toContain('soy Luis.')
  })

  it('recuerda la reserva del invitado en el navegador', () => {
    const s = mem()
    expect(readGuestOrders(s)).toEqual({})
    saveGuestOrder(s, 'lot-1', 'tok1')
    saveGuestOrder(s, 'lot-2', 'tok2')
    expect(readGuestOrders(s)).toEqual({ 'lot-1': 'tok1', 'lot-2': 'tok2' })
    expect(readGuestOrders({ getItem: () => 'basura{' })).toEqual({})
    expect(readGuestOrders({ getItem: () => '[1,2]' })).toEqual({})
    expect(readGuestOrders(null)).toEqual({})
  })
})
