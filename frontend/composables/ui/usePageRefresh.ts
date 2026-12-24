/**
 * Cada pantalla con datos que se pueden recargar dice cómo con
 * `usePageRefresh(fn)`; el gesto «tirar para refrescar» del layout llama a la
 * de la pantalla activa. Sin pantalla registrada el gesto no hace nada (no
 * promete refrescar lo que no sabe refrescar).
 */
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'

export type RefreshHandler = () => Promise<unknown> | unknown

const handlers = shallowRef<RefreshHandler[]>([])

/** Registra un manejador; devuelve cómo quitarlo. El último registrado manda. */
export function registerPageRefresh(fn: RefreshHandler): () => void {
  handlers.value = [...handlers.value, fn]
  return () => {
    handlers.value = handlers.value.filter((h) => h !== fn)
  }
}

/** Manejador de la pantalla activa (o null si ninguna se registró). */
export const activePageRefresh = computed<RefreshHandler | null>(() => handlers.value.at(-1) ?? null)

export function usePageRefresh(fn: RefreshHandler): void {
  let unregister: (() => void) | null = null
  onMounted(() => { unregister = registerPageRefresh(fn) })
  onBeforeUnmount(() => { unregister?.(); unregister = null })
}
