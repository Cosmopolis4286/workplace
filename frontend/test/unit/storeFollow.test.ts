import { describe, it, expect } from 'vitest'
import { followersLabel, nextFollowState } from '../../utils/storeFollow'

describe('storeFollow', () => {
  it('singular y plural', () => {
    expect(followersLabel(0)).toBe('0 seguidores')
    expect(followersLabel(1)).toBe('1 seguidor')
    expect(followersLabel(12)).toBe('12 seguidores')
    expect(followersLabel(-3)).toBe('0 seguidores')
  })

  it('seguir suma, dejar de seguir resta y no baja de cero', () => {
    expect(nextFollowState({ isFollowing: false, followersCount: 4 }, true)).toEqual({ isFollowing: true, followersCount: 5 })
    expect(nextFollowState({ isFollowing: true, followersCount: 5 }, false)).toEqual({ isFollowing: false, followersCount: 4 })
    expect(nextFollowState({ isFollowing: true, followersCount: 0 }, false)).toEqual({ isFollowing: false, followersCount: 0 })
  })

  it('repetir el mismo estado no cambia nada', () => {
    const s = { isFollowing: true, followersCount: 5 }
    expect(nextFollowState(s, true)).toBe(s)
  })
})
