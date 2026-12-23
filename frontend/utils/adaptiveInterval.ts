/**
 * Como `setInterval`, pero el período se vuelve a calcular en cada vuelta: así
 * un cambio del modo ahorro de datos se nota en la siguiente ejecución, sin
 * reiniciar el temporizador. Devuelve la función que lo detiene.
 */
export function startAdaptiveInterval(task: () => void, baseMs: number, factor: () => number): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false

  const schedule = () => {
    if (stopped) return
    timer = setTimeout(() => {
      if (stopped) return
      try {
        task()
      } finally {
        schedule()
      }
    }, baseMs * Math.max(1, factor()))
  }
  schedule()

  return () => {
    stopped = true
    if (timer) clearTimeout(timer)
    timer = null
  }
}
