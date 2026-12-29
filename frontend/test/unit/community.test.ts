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

import { fitWithin } from '../../utils/imageCompress'
import { memberSince, tierLabel } from '../../utils/community'

describe('imageCompress y vecino útil', () => {
  it('fitWithin no agranda y respeta la proporción', () => {
    expect(fitWithin(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 })
    expect(fitWithin(3000, 4000, 1280)).toEqual({ width: 960, height: 1280 })
    expect(fitWithin(800, 600, 1280)).toEqual({ width: 800, height: 600 })
    expect(fitWithin(0, 10, 1280)).toEqual({ width: 0, height: 0 })
  })

  it('tierLabel solo muestra insignia si hay ayudas', () => {
    expect(tierLabel(null)).toBe('')
    expect(tierLabel(undefined)).toBe('')
    expect(tierLabel('HELPER')).toContain('ayudado')
    expect(tierLabel('USEFUL')).toContain('útil')
  })

  it('memberSince da mes y año', () => {
    expect(memberSince('2026-03-15T00:00:00Z')).toMatch(/2026/)
  })
})

import { zoneLabel } from '../../utils/community'

describe('zonas de capitán', () => {
  it('muestra parroquia y municipio, o solo el municipio', () => {
    expect(zoneLabel({ municipality: 'Casacoima', parish: 'El Triunfo' })).toBe('El Triunfo, Casacoima')
    expect(zoneLabel({ municipality: 'Casacoima', parish: '' })).toBe('Casacoima')
  })
  it('/nexo/capitan es una ruta de Nexo (la propia página pide sesión)', () => {
    expect(isPublicRoute('/nexo/capitan')).toBe(true)
  })
})

import { lifecycle } from '../../utils/community'

describe('lifecycle', () => {
  const now = new Date('2026-12-29T12:00:00Z').getTime()
  const inDays = (d: number) => new Date(now + d * 86_400_000).toISOString()

  it('dice cuándo vence lo activo y avisa cuando se acerca', () => {
    expect(lifecycle({ status: 'OPEN', expiresAt: inDays(9) }, now)).toEqual({ label: 'Activa · vence en 9 días', tone: 'green' })
    expect(lifecycle({ status: 'OPEN', expiresAt: inDays(3) }, now).tone).toBe('amber')
    expect(lifecycle({ status: 'OPEN', expiresAt: inDays(0.5) }, now).label).toBe('Vence mañana')
    expect(lifecycle({ status: 'OPEN', expiresAt: inDays(-1) }, now)).toEqual({ label: 'Venció', tone: 'red' })
  })

  it('lo cerrado, en revisión o retirado se nombra por su estado', () => {
    expect(lifecycle({ status: 'RESOLVED', expiresAt: inDays(5) }, now).label).toBe('Resuelta')
    expect(lifecycle({ status: 'REVIEW' }, now).label).toBe('En revisión')
    expect(lifecycle({ status: 'REMOVED' }, now).label).toBe('Retirada')
    expect(lifecycle({ status: 'OPEN' }, now).label).toBe('Activa')
  })
})

import { interestCountLabel, interestLabel } from '../../utils/community'

describe('yo también', () => {
  it('solo pedidos y avisos lo admiten', () => {
    expect(interestLabel('NEED')).toBe('Yo también lo necesito')
    expect(interestLabel('NOTICE')).toBe('A mí también me afecta')
    expect(interestLabel('SELL')).toBeNull()
    expect(interestLabel('OFFER')).toBeNull()
  })
  it('cuenta en singular y plural, y calla si es cero', () => {
    expect(interestCountLabel(0)).toBe('')
    expect(interestCountLabel(1)).toBe('1 vecino más')
    expect(interestCountLabel(4)).toBe('4 vecinos más')
  })
})

describe('Mis alertas de Nexo', () => {
  it('pide sesión aunque /nexo/ sea público; el resto de Nexo se lee sin cuenta', () => {
    expect(isPublicRoute('/nexo/alertas')).toBe(false)
    expect(isPublicRoute('/nexo/alertas/')).toBe(false)
    expect(isPublicRoute('/nexo')).toBe(true)
    expect(isPublicRoute('/nexo/a1b4fb86-6660-40ed-8636-8ba6e3b76951')).toBe(true)
  })
})
