import { describe, expect, it } from 'vitest'
import {
  POST_TYPES,
  contactLink,
  postShareText,
  postUrl,
  priceLabel,
  timeAgo,
  typeMeta,
} from '../../utils/community'
import { isPublicRoute } from '../../utils/publicRoutes'

describe('community utils', () => {
  it('tiene los seis tipos y uno por defecto', () => {
    expect(POST_TYPES.map(t => t.value)).toEqual(['NEED', 'OFFER', 'SELL', 'NOTICE', 'LOST_FOUND', 'RECOMMEND'])
    expect(typeMeta('SELL').label).toBe('Vendo')
    expect(typeMeta('NO_EXISTE').value).toBe('NOTICE')
  })

  it('timeAgo es corto y legible', () => {
    const now = new Date('2026-01-10T12:00:00Z').getTime()
    expect(timeAgo('2026-01-10T11:59:50Z', now)).toBe('ahora')
    expect(timeAgo('2026-01-10T11:30:00Z', now)).toBe('hace 30 min')
    expect(timeAgo('2026-01-10T09:00:00Z', now)).toBe('hace 3 h')
    expect(timeAgo('2026-01-09T09:00:00Z', now)).toBe('hace 1 día')
    expect(timeAgo('2026-01-07T09:00:00Z', now)).toBe('hace 3 días')
  })

  it('priceLabel muestra gratis y precios', () => {
    expect(priceLabel(null)).toBe('')
    expect(priceLabel(0)).toBe('Gratis')
    expect(priceLabel(12.5)).toContain('12')
  })

  it('arma el enlace y el mensaje para compartir', () => {
    const url = postUrl('https://app.test/', 'abc')
    expect(url).toBe('https://app.test/nexo/abc')
    const text = postShareText({ type: 'SELL', title: 'Vendo nevera', priceUsd: 80, municipality: 'Casacoima', parish: 'El Triunfo' }, url)
    expect(text).toContain('Vendo nevera')
    expect(text).toContain('El Triunfo, Casacoima')
    expect(text).toContain(url)
  })

  it('contactLink lleva el número y el título', () => {
    const link = contactLink('584141234567', 'Vendo nevera')
    expect(link.startsWith('https://wa.me/584141234567?text=')).toBe(true)
    expect(decodeURIComponent(link)).toContain('Vendo nevera')
  })

  it('/nexo y cada publicación se abren sin sesión', () => {
    expect(isPublicRoute('/nexo')).toBe(true)
    expect(isPublicRoute('/nexo/3f2c')).toBe(true)
    expect(isPublicRoute('/community-moderation')).toBe(false)
  })
})
