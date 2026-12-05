import { describe, it, expect } from 'vitest'
import { toggleMuted } from '../../composables/notifications/useNotificationPreferences'

describe('toggleMuted', () => {
  it('desactivar un tipo lo agrega a los silenciados', () => {
    expect(toggleMuted([], 'REVIEW', false)).toEqual(['REVIEW'])
  })

  it('activar un tipo lo quita de los silenciados', () => {
    expect(toggleMuted(['REVIEW', 'ORDER'], 'REVIEW', true)).toEqual(['ORDER'])
  })

  it('no duplica ni toca los demás tipos', () => {
    expect(toggleMuted(['ORDER'], 'ORDER', false)).toEqual(['ORDER'])
    expect(toggleMuted(['ORDER'], 'EXPENSE', true)).toEqual(['ORDER'])
  })

  it('no modifica la lista original', () => {
    const original: any[] = ['ORDER']
    toggleMuted(original, 'REVIEW', false)
    expect(original).toEqual(['ORDER'])
  })
})
