import { describe, expect, it } from 'vitest'
import { shareFileName, shareMessage, slugify, whatsappLink } from '../../utils/shareLinks'
import { fitText, shortUrl } from '../../utils/storePoster'

describe('shareMessage / whatsappLink', () => {
  it('la tienda invita a pedir y el perfil a conocer', () => {
    expect(shareMessage('store', 'Arepas Ana', 'https://x/loja/a')).toBe('Mira Arepas Ana en WorkPlace y haz tu pedido aquí 👉 https://x/loja/a')
    expect(shareMessage('profile', 'Ana', 'https://x/p/ana')).toBe('Conoce a Ana en WorkPlace 👉 https://x/p/ana')
  })
  it('sin nombre usa un texto genérico', () => {
    expect(shareMessage('store', '  ', 'u')).toBe('Haz tu pedido aquí 👉 u')
    expect(shareMessage('profile', undefined, 'u')).toBe('Conóceme en WorkPlace 👉 u')
  })
  it('codifica el mensaje en el enlace de WhatsApp', () => {
    const link = whatsappLink('store', 'Café & Té', 'https://x/loja/c?a=1')
    expect(link.startsWith('https://wa.me/?text=')).toBe(true)
    expect(link).not.toContain(' ')
    expect(decodeURIComponent(link.split('text=')[1])).toContain('Café & Té')
  })
})

describe('slugify / shareFileName', () => {
  it('quita tildes y símbolos', () => {
    expect(slugify('Comida Rápida María!')).toBe('comida-rapida-maria')
    expect(slugify('***')).toBe('tienda')
    expect(slugify(undefined, 'x')).toBe('x')
  })
  it('nombra el archivo según qué y a quién', () => {
    expect(shareFileName('qr', 'Arepas Ana', 'store')).toBe('qr-arepas-ana.png')
    expect(shareFileName('cartel', 'Arepas Ana', 'profile')).toBe('cartel-arepas-ana-perfil.png')
    expect(shareFileName('estado', undefined, 'store')).toBe('estado-tienda.png')
  })
})

describe('storePoster helpers', () => {
  it('shortUrl quita protocolo y barra final', () => {
    expect(shortUrl('https://a.com/loja/x/')).toBe('a.com/loja/x')
    expect(shortUrl('http://localhost:3000/loja/x')).toBe('localhost:3000/loja/x')
  })
  it('fitText recorta con puntos suspensivos solo si no cabe', () => {
    const measure = (t: string) => t.length * 10
    expect(fitText(measure, 'corto', 100)).toBe('corto')
    const out = fitText(measure, 'un nombre larguísimo', 100)
    expect(out.endsWith('…')).toBe(true)
    expect(measure(out)).toBeLessThanOrEqual(100)
  })
})

import { shareServiceMessage } from '../../utils/shareLinks'
describe('shareServiceMessage', () => {
  it('incluye el nombre cuando existe', () => {
    expect(shareServiceMessage('Diseño de logo', 'https://x.app/servicio/1')).toBe('Mira este servicio en WorkPlace: Diseño de logo 👉 https://x.app/servicio/1')
    expect(shareServiceMessage(undefined, 'https://x.app/servicio/1')).toContain('https://x.app/servicio/1')
  })
})
