import { describe, it, expect } from 'vitest'
import { isValidStockNotice, noticeMeta } from '../../utils/stockNotice'

const NOW = new Date('2026-12-19T12:00:00Z').getTime()
const ago = (min: number) => new Date(NOW - min * 60000).toISOString()

describe('avisos de disponibilidad', () => {
  it('valida el largo ignorando espacios sobrantes', () => {
    expect(isValidStockNotice('   ')).toBe(false)
    expect(isValidStockNotice('ab')).toBe(false)
    expect(isValidStockNotice('  Hay   pollo  ')).toBe(true)
    expect(isValidStockNotice('x'.repeat(141))).toBe(false)
  })

  it('describe cuándo y a cuántos se envió', () => {
    expect(noticeMeta({ notified: 12, createdAt: ago(0) }, NOW)).toBe('hace 1 min · a 12 seguidores')
    expect(noticeMeta({ notified: 1, createdAt: ago(120) }, NOW)).toBe('hace 2 h · a 1 seguidor')
    expect(noticeMeta({ notified: 0, createdAt: ago(3000) }, NOW)).toBe('hace 2 d · a 0 seguidores')
  })
})
