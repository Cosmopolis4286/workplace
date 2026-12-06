import { describe, it, expect } from 'vitest'
import { safeSocialHref } from '../../utils/safeLink'

describe('safeSocialHref', () => {
  it('arma la URL de un usuario y de un número', () => {
    expect(safeSocialHref('instagram', '@tienda')).toBe('https://instagram.com/tienda')
    expect(safeSocialHref('whatsapp', '0414-123-4567')).toBe('https://wa.me/584141234567')
  })

  it('deja pasar solo http(s)', () => {
    expect(safeSocialHref('facebook', 'https://facebook.com/tienda')).toBe('https://facebook.com/tienda')
  })

  it('descarta esquemas peligrosos y basura', () => {
    expect(safeSocialHref('instagram', 'javascript:alert(1)')).toBeNull()
    expect(safeSocialHref('instagram', 'data:text/html,x')).toBeNull()
    expect(safeSocialHref('tiktok', '<script>')).toBeNull()
    expect(safeSocialHref('whatsapp', 'abc')).toBeNull()
    expect(safeSocialHref('instagram', '')).toBeNull()
    expect(safeSocialHref('instagram', null)).toBeNull()
  })
})
