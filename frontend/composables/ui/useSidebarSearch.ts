/**
 * Estado compartido de la búsqueda del menú: el atajo Ctrl/⌘+K (en AppSidebar)
 * pide el foco y el input (en SidebarContent) lo toma. `focused` mantiene el
 * rail abierto mientras se escribe, aunque el mouse salga de él.
 */
import { ref } from 'vue'

const focusTick = ref(0)
const focused = ref(false)

export function useSidebarSearch() {
  function requestFocus() {
    focusTick.value++
  }
  function setFocused(value: boolean) {
    focused.value = value
  }
  return { focusTick, focused, requestFocus, setFocused }
}
