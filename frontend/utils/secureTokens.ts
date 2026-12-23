import { Capacitor } from '@capacitor/core'
import { createTokenVault, type SecureKeyValueStore, type TokenPair } from './tokenVault'

/**
 * Bóveda de tokens de la app nativa (Android Keystore vía
 * @aparajita/capacitor-secure-storage). El plugin se importa al usarse: en la
 * web no se carga. Ver utils/tokenVault.ts para la lógica y sus límites.
 */
let vault: ReturnType<typeof createTokenVault> | null = null

function nativeStore(): SecureKeyValueStore {
  return {
    async get(key) {
      const { SecureStorage } = await import('@aparajita/capacitor-secure-storage')
      const value = await SecureStorage.getItem(key)
      return typeof value === 'string' ? value : null
    },
    async set(key, value) {
      const { SecureStorage } = await import('@aparajita/capacitor-secure-storage')
      await SecureStorage.setItem(key, value)
    },
    async remove(key) {
      const { SecureStorage } = await import('@aparajita/capacitor-secure-storage')
      await SecureStorage.removeItem(key)
    },
  }
}

export function getTokenVault() {
  if (!vault) vault = createTokenVault(nativeStore(), localStorage)
  return vault
}

export const isNativeSession = (): boolean => import.meta.client && Capacitor.isNativePlatform()

export type { TokenPair }
