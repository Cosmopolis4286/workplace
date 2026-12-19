import { describe, it, expect } from 'vitest'
import { founderBannerText, founderDaysLeft, founderSlotsLeft } from '../../utils/founderPlan'

const NOW = new Date('2026-12-19T12:00:00Z').getTime()
const inDays = (d: number) => new Date(NOW + d * 86400000).toISOString()

describe('plan fundador', () => {
  it('cuenta los días que quedan', () => {
    expect(founderDaysLeft(inDays(10), NOW)).toBe(10)
    expect(founderDaysLeft(inDays(-2), NOW)).toBe(0)
  })

  it('redacta el aviso solo para fundadores vigentes', () => {
    expect(founderBannerText(null, NOW)).toBe('')
    expect(founderBannerText({ isFounder: false }, NOW)).toBe('')
    expect(founderBannerText({ isFounder: true, expiresAt: inDays(30), rate: 0 }, NOW)).toBe(
      'Plan fundador: 0 % de comisión en todas tus ventas (quedan 30 días).',
    )
    expect(founderBannerText({ isFounder: true, expiresAt: inDays(1), rate: 0 }, NOW)).toContain('termina mañana')
    expect(founderBannerText({ isFounder: true, expiresAt: inDays(-1), rate: 0 }, NOW)).toBe('')
  })

  it('cupos libres', () => {
    expect(founderSlotsLeft(50, 12)).toBe(38)
    expect(founderSlotsLeft(50, 60)).toBe(0)
  })
})
