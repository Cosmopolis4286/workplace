import { describe, it, expect } from 'vitest'
import { proofFileError } from '../../utils/deliveryProof'

describe('proofFileError', () => {
  it('acepta jpg/png/webp de hasta 5 MB', () => {
    expect(proofFileError({ type: 'image/jpeg', size: 1_000_000 })).toBeNull()
    expect(proofFileError({ type: 'image/webp', size: 5 * 1024 * 1024 })).toBeNull()
  })
  it('rechaza otros tipos y archivos grandes', () => {
    expect(proofFileError({ type: 'image/gif', size: 10 })).toMatch(/JPG, PNG o WebP/)
    expect(proofFileError({ type: 'application/pdf', size: 10 })).not.toBeNull()
    expect(proofFileError({ type: 'image/png', size: 5 * 1024 * 1024 + 1 })).toMatch(/5 MB/)
  })
})
