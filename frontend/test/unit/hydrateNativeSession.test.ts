import { beforeEach, describe, expect, it, vi } from 'vitest'

// La app nativa lee el usuario de localStorage y los tokens del almacén seguro.
const load = vi.fn()
vi.mock('../../utils/secureTokens', () => ({ getTokenVault: () => ({ load, save: vi.fn(), clear: vi.fn() }) }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }))
vi.mock('../../utils/offlineCache', () => ({ clearOfflineData: vi.fn() }))
vi.mock('../../composables/wallets/useWallets', () => ({ resetWallets: vi.fn() }))

const USER = { id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B', role: 'NORMAL', isActive: true }

async function freshAuth() {
  vi.resetModules()
  ;(globalThis as any).useRuntimeConfig = () => ({ public: { apiUrl: 'https://api.test' } })
  const mod = await import('../../composables/auth/useAuth')
  return mod
}

describe('hydrateNativeSession', () => {
  beforeEach(() => {
    localStorage.clear()
    load.mockReset()
    ;(globalThis as any).process.client = true
  })

  it('con usuario y tokens guardados deja la sesión lista (token disponible)', async () => {
    localStorage.setItem('auth_user', JSON.stringify(USER))
    load.mockResolvedValue({ accessToken: 'acc', refreshToken: 'ref' })
    const { hydrateNativeSession, useAuth } = await freshAuth()
    await hydrateNativeSession()
    const auth = useAuth()
    expect(auth.user.value?.id).toBe('u1')
    expect(auth.token.value).toBe('acc')
    expect(auth.getHeaders()).toEqual({ Authorization: 'Bearer acc' })
  })

  it('con usuario pero sin tokens no hay sesión (como antes: usuario fantasma descartado)', async () => {
    localStorage.setItem('auth_user', JSON.stringify(USER))
    load.mockResolvedValue(null)
    const { hydrateNativeSession, useAuth } = await freshAuth()
    await hydrateNativeSession()
    const auth = useAuth()
    expect(auth.user.value).toBeNull()
    expect(auth.token.value).toBeNull()
  })

  it('si el almacén lanza un error, no hay sesión pero la app arranca', async () => {
    localStorage.setItem('auth_user', JSON.stringify(USER))
    load.mockRejectedValue(new Error('keystore'))
    const { hydrateNativeSession, useAuth } = await freshAuth()
    await expect(hydrateNativeSession()).resolves.toBeUndefined()
    expect(useAuth().user.value).toBeNull()
  })

  it('sin usuario guardado ignora los tokens', async () => {
    load.mockResolvedValue({ accessToken: 'acc', refreshToken: 'ref' })
    const { hydrateNativeSession, useAuth } = await freshAuth()
    await hydrateNativeSession()
    expect(useAuth().token.value).toBeNull()
  })
})
