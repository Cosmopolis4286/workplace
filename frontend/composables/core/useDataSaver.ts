import { computed, ref } from 'vue'
import {
  isDataSaverActive,
  parseMode,
  saverReason,
  SAVER_INTERVAL_FACTOR,
  type ConnectionInfo,
  type DataSaverMode,
} from '~/utils/dataSaver'

const LS_KEY = 'data_saver_mode'

type NavigatorWithConnection = Navigator & {
  connection?: ConnectionInfo & EventTarget
}

const mode = ref<DataSaverMode>('auto')
const connection = ref<ConnectionInfo | null>(null)
let started = false

function readConnection(): ConnectionInfo | null {
  const c = (navigator as NavigatorWithConnection).connection
  return c ? { saveData: c.saveData, effectiveType: c.effectiveType, type: c.type } : null
}

/** Una sola vez por carga: lee el modo guardado y sigue los cambios de red. */
function start() {
  if (started || !import.meta.client) return
  started = true
  try {
    mode.value = parseMode(localStorage.getItem(LS_KEY))
  } catch {
    mode.value = 'auto'
  }
  connection.value = readConnection()
  ;(navigator as NavigatorWithConnection).connection?.addEventListener?.('change', () => {
    connection.value = readConnection()
  })
}

export function useDataSaver() {
  start()

  const enabled = computed(() => isDataSaverActive(mode.value, connection.value))
  const reason = computed(() => saverReason(mode.value, connection.value))
  /** Multiplicador para las actualizaciones en segundo plano (ver startAdaptiveInterval). */
  const intervalFactor = () => (enabled.value ? SAVER_INTERVAL_FACTOR : 1)

  function setMode(next: DataSaverMode) {
    mode.value = next
    try {
      localStorage.setItem(LS_KEY, next)
    } catch {
      // Sin almacenamiento: el modo vale hasta cerrar la app.
    }
  }

  return { mode, enabled, reason, intervalFactor, setMode }
}
