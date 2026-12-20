import { describe, expect, it, beforeEach } from 'vitest'
import {
  forgetReferralCode,
  recalledReferralCode,
  referralLink,
  referralWhatsAppUrl,
  rememberReferralCode,
  sanitizeReferralCode,
} from '../../utils/referral'

describe('referral utils', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    ;(globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    }
  })

  it('limpia y valida el código', () => {
    expect(sanitizeReferralCode(' abc23xyz ')).toBe('ABC23XYZ')
    expect(sanitizeReferralCode('ab')).toBe('')
    expect(sanitizeReferralCode('<script>')).toBe('')
    expect(sanitizeReferralCode(undefined)).toBe('')
  })

  it('arma el enlace y el mensaje de WhatsApp', () => {
    const link = referralLink('https://app.test/', 'ABC23XYZ')
    expect(link).toBe('https://app.test/register?ref=ABC23XYZ')
    expect(referralWhatsAppUrl(link)).toContain('https://wa.me/?text=')
    expect(decodeURIComponent(referralWhatsAppUrl(link))).toContain(link)
  })

  it('recuerda y olvida el código', () => {
    rememberReferralCode('abc23xyz')
    expect(recalledReferralCode()).toBe('ABC23XYZ')
    rememberReferralCode('!!')
    expect(recalledReferralCode()).toBe('ABC23XYZ')
    forgetReferralCode()
    expect(recalledReferralCode()).toBe('')
  })
})
