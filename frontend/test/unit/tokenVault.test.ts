import { describe, expect, it, vi } from 'vitest'
import { ACCESS_KEY, REFRESH_KEY, createTokenVault, type SecureKeyValueStore } from '../../utils/tokenVault'

function memoryStore(opts: { failGet?: boolean; failSet?: boolean; delayMs?: number } = {}) {
  const data = new Map<string, string>()
  const wait = () => new Promise((r) => setTimeout(r, opts.delayMs ?? 0))
  const store: SecureKeyValueStore & { data: Map<string, string> } = {
    data,
    async get(k) { await wait(); if (opts.failGet) throw new Error('keystore'); return data.get(k) ?? null },
    async set(k, v) { await wait(); if (opts.failSet) throw new Error('keystore'); data.set(k, v) },
    async remove(k) { await wait(); data.delete(k) },
  }
  return store
}

function memoryLegacy(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

const pair = { accessToken: 'acc', refreshToken: 'ref' }

describe('tokenVault', () => {
  it('guarda en el almacén seguro y nunca deja los tokens en localStorage', async () => {
    const secure = memoryStore()
    const legacy = memoryLegacy()
    const vault = createTokenVault(secure, legacy)
    await vault.save(pair)
    expect(secure.data.get(ACCESS_KEY)).toBe('acc')
    expect(secure.data.get(REFRESH_KEY)).toBe('ref')
    expect(legacy.data.size).toBe(0)
    expect(await vault.load()).toEqual(pair)
  })

  it('migra desde localStorage (versión anterior) y borra la copia en claro', async () => {
    const secure = memoryStore()
    const legacy = memoryLegacy({ [ACCESS_KEY]: 'old-a', [REFRESH_KEY]: 'old-r' })
    const vault = createTokenVault(secure, legacy)
    expect(await vault.load()).toEqual({ accessToken: 'old-a', refreshToken: 'old-r' })
    expect(secure.data.get(ACCESS_KEY)).toBe('old-a')
    expect(secure.data.get(REFRESH_KEY)).toBe('old-r')
    expect(legacy.data.size).toBe(0)
  })

  it('si el almacén seguro falla al migrar, conserva localStorage: no cierra la sesión', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const legacy = memoryLegacy({ [ACCESS_KEY]: 'old-a', [REFRESH_KEY]: 'old-r' })
    const vault = createTokenVault(memoryStore({ failSet: true }), legacy)
    expect(await vault.load()).toEqual({ accessToken: 'old-a', refreshToken: 'old-r' })
    expect(legacy.data.get(ACCESS_KEY)).toBe('old-a')
    warn.mockRestore()
  })

  it('si el almacén seguro falla al guardar, cae a localStorage', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const legacy = memoryLegacy()
    const vault = createTokenVault(memoryStore({ failSet: true }), legacy)
    await vault.save(pair)
    expect(legacy.data.get(ACCESS_KEY)).toBe('acc')
    expect(legacy.data.get(REFRESH_KEY)).toBe('ref')
    warn.mockRestore()
  })

  it('un almacén ilegible (clave invalidada) equivale a no tener sesión guardada', async () => {
    const vault = createTokenVault(memoryStore({ failGet: true }), memoryLegacy())
    expect(await vault.load()).toBeNull()
  })

  it('si hay copia segura y una vieja en claro, usa la segura y borra la vieja', async () => {
    const secure = memoryStore()
    secure.data.set(ACCESS_KEY, 'new-a')
    secure.data.set(REFRESH_KEY, 'new-r')
    const legacy = memoryLegacy({ [ACCESS_KEY]: 'old-a', [REFRESH_KEY]: 'old-r' })
    expect(await createTokenVault(secure, legacy).load()).toEqual({ accessToken: 'new-a', refreshToken: 'new-r' })
    expect(legacy.data.size).toBe(0)
  })

  it('sin tokens en ningún sitio devuelve null; un par incompleto no cuenta', async () => {
    expect(await createTokenVault(memoryStore(), memoryLegacy()).load()).toBeNull()
    expect(await createTokenVault(memoryStore(), memoryLegacy({ [ACCESS_KEY]: 'solo' })).load()).toBeNull()
  })

  it('clear borra los dos sitios', async () => {
    const secure = memoryStore()
    const legacy = memoryLegacy({ [ACCESS_KEY]: 'x', [REFRESH_KEY]: 'y' })
    const vault = createTokenVault(secure, legacy)
    await vault.save(pair)
    legacy.setItem(ACCESS_KEY, 'resto')
    await vault.clear()
    expect(secure.data.size).toBe(0)
    expect(legacy.data.size).toBe(0)
    expect(await vault.load()).toBeNull()
  })

  it('un clear lento no borra el save de un login inmediato (operaciones en orden)', async () => {
    const secure = memoryStore({ delayMs: 5 })
    const vault = createTokenVault(secure, memoryLegacy())
    const logout = vault.clear()
    const login = vault.save({ accessToken: 'nuevo-a', refreshToken: 'nuevo-r' })
    await Promise.all([logout, login])
    expect(await vault.load()).toEqual({ accessToken: 'nuevo-a', refreshToken: 'nuevo-r' })
  })

  it('una operación que falla no bloquea las siguientes', async () => {
    const secure = memoryStore()
    const vault = createTokenVault(secure, memoryLegacy())
    const failing = vi.spyOn(secure, 'remove').mockRejectedValueOnce(new Error('x'))
    await vault.clear()
    failing.mockRestore()
    await vault.save(pair)
    expect(await vault.load()).toEqual(pair)
  })
})
