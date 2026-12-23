import { reactive, watch } from 'vue'

/**
 * Formulario reactivo que recuerda lo último escrito en este teléfono
 * (localStorage). Sirve para las calculadoras: se vuelve a abrir con los
 * mismos números, incluso sin señal. Todo en try/catch: sin almacenamiento
 * (modo privado) funciona igual, solo que no recuerda.
 */
export function usePersistedForm<T extends object>(key: string, defaults: T): T {
  const storageKey = `wp-calc:${key}`
  let saved: Partial<T> = {}
  try {
    if (typeof localStorage !== 'undefined') saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as Partial<T>
  } catch {
    saved = {}
  }
  const form = reactive({ ...defaults, ...saved }) as T
  watch(form, (value) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(value))
    } catch {
      // Sin espacio o sin almacenamiento: no se recuerda.
    }
  }, { deep: true })
  return form
}
