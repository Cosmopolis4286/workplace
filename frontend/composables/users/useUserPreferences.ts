import { ref, computed, watch } from 'vue'
import { useExchangeRates } from '../wallets/useExchangeRates'
import { moneyParts, type MoneyParts } from '../../utils/money'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UserPreferences {
  language: string
  currency: string   // ISO code, e.g. "VES", "USD"
  defaultSort: string
  pageSize: number
}

const LS_KEY = 'user_preferences'

// ─── Singleton state ──────────────────────────────────────────────────────────

const DEFAULT_PREFS: UserPreferences = {
  language: 'es',
  currency: '',
  defaultSort: 'relevance',
  pageSize: 20,
}

function lsGet(): UserPreferences {
  if (!process.client) return { ...DEFAULT_PREFS }
  try {
    const raw = localStorage.getItem(LS_KEY)
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : { ...DEFAULT_PREFS }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

function lsSet(val: UserPreferences) {
  if (process.client) localStorage.setItem(LS_KEY, JSON.stringify(val))
}

const prefs = ref<UserPreferences>(lsGet())

// Las tasas se piden una vez por sesión, en cuanto algo muestra un importe:
// sin ellas no se puede convertir y el importe se queda en su propia moneda.
let ratesRequested = false

export function useUserPreferences() {
  const { activeRates, fetchRates, rates } = useExchangeRates()

  if (!ratesRequested && process.client) {
    ratesRequested = true
    fetchRates(false, true).catch(() => { ratesRequested = false })
  }

  // Sin moneda guardada se usa la que el administrador marcó como predeterminada
  // (o USD). El dólar es la moneda base y siempre es válido aunque no figure en
  // la tabla de tasas: antes, al no estar ahí, se consideraba "ya no activa" y se
  // pisaba la elección del usuario con la predeterminada (Bs).
  function autoSelectCurrency() {
    if (activeRates.value.length === 0) return

    const saved = prefs.value.currency
    const valid = saved === 'USD' || activeRates.value.some(r => r.code === saved)
    if (saved && valid) return

    const preferred = activeRates.value.find(r => r.isDefault)?.code ?? 'USD'
    prefs.value = { ...prefs.value, currency: preferred }
    lsSet(prefs.value)
  }

  // Watch for when rates load
  watch(activeRates, autoSelectCurrency, { immediate: true })

  // ─── formatCurrency ────────────────────────────────────────────────────────

  // Tasa de la moneda elegida (null si es USD o todavía no hay tasas).
  const selectedRate = computed(() => {
    const code = prefs.value.currency
    return activeRates.value.find(r => r.code === code) ?? null
  })

  // Moneda en que el usuario quiere VER los importes.
  const displayCode = computed(() => prefs.value.currency || 'USD')

  // Unidades de la moneda por 1 USD (ExchangeRate.rateToUsd).
  const rateOf = (code: string): number | null => {
    const rate = activeRates.value.find(r => r.code === code)
    const value = rate ? Number(rate.rateToUsd) : NaN
    return value > 0 ? value : null
  }
  const symbolOf = (code: string) => activeRates.value.find(r => r.code === code)?.symbol ?? null

  // Importe + su equivalente en la otra moneda. `from` es la moneda en que está
  // el dato (USD por defecto, la base de la plataforma; un comercio que vende
  // en bolívares pasa 'VES'). Se convierte a la moneda elegida; si falta la
  // tasa, queda en la suya: nunca con la etiqueta de otra.
  const formatMoneyParts = computed(() => {
    const display = displayCode.value
    return (value: number | null | undefined, from = 'USD'): MoneyParts =>
      moneyParts(value, from, display, rateOf, symbolOf)
  })

  const formatCurrency = computed(() => {
    const parts = formatMoneyParts.value
    return (value: number | null | undefined, from = 'USD'): string => parts(value, from).primary
  })

  // ─── Persist ──────────────────────────────────────────────────────────────

  function savePreferences(updates: Partial<UserPreferences>) {
    prefs.value = { ...prefs.value, ...updates }
    lsSet(prefs.value)
  }

  return {
    prefs,
    selectedRate,
    activeRates,
    formatCurrency,
    formatMoneyParts,
    savePreferences,
    fetchRates,
    autoSelectCurrency,
  }
}
