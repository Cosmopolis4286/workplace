import { canStartPull, isMostlyVertical, pullDistance as pullDistanceFor, TRIGGER_DISTANCE } from '../../utils/pullToRefresh'
import { haptic } from '../../utils/haptics'

interface TouchPoint {
  x: number
  y: number
  time: number
}

interface SwipeConfig {
  threshold: number
  restraint: number
  allowedTime: number
}

export const useTouchGestures = (element: Ref<HTMLElement | null>) => {
  const touchStart = ref<TouchPoint | null>(null)
  const touchEnd = ref<TouchPoint | null>(null)
  
  const swipeConfig: SwipeConfig = {
    threshold: 100,  // Mínima distancia para swipe
    restraint: 100,   // Máxima distancia perpendicular
    allowedTime: 300  // Máximo tiempo para swipe
  }

  const handleTouchStart = (e: TouchEvent) => {
    if (!element.value) return
    
    const touch = e.touches[0]
    touchStart.value = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now()
    }
  }

  const handleTouchMove = (e: TouchEvent) => {
    // Prevenir scroll durante swipe horizontal
    if (touchStart.value) {
      const touch = e.touches[0]
      const deltaX = Math.abs(touch.clientX - touchStart.value.x)
      const deltaY = Math.abs(touch.clientY - touchStart.value.y)
      
      // Si el movimiento es más horizontal que vertical, prevenir scroll
      if (deltaX > deltaY && deltaX > 50) {
        e.preventDefault()
      }
    }
  }

  const handleTouchEnd = (e: TouchEvent) => {
    if (!touchStart.value || !element.value) return
    
    const touch = e.changedTouches[0]
    touchEnd.value = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now()
    }
    
    // Detectar swipe
    const elapsedTime = touchEnd.value.time - touchStart.value.time
    const deltaX = touchEnd.value.x - touchStart.value.x
    const deltaY = touchEnd.value.y - touchStart.value.y
    
    if (elapsedTime <= swipeConfig.allowedTime) {
      if (Math.abs(deltaX) >= swipeConfig.threshold && Math.abs(deltaY) <= swipeConfig.restraint) {
        // Swipe horizontal
        const direction = deltaX > 0 ? 'right' : 'left'
        element.value.dispatchEvent(new CustomEvent('swipe', {
          detail: { direction, deltaX, deltaY }
        }))
      } else if (Math.abs(deltaY) >= swipeConfig.threshold && Math.abs(deltaX) <= swipeConfig.restraint) {
        // Swipe vertical
        const direction = deltaY > 0 ? 'down' : 'up'
        element.value.dispatchEvent(new CustomEvent('swipe', {
          detail: { direction, deltaX, deltaY }
        }))
      }
    }
    
    touchStart.value = null
    touchEnd.value = null
  }

  const handleClick = (e: MouseEvent) => {
    // Asegurar que los clicks funcionen bien después de gestos
    if (touchStart.value) {
      e.preventDefault()
    }
  }

  onMounted(() => {
    if (element.value) {
      element.value.addEventListener('touchstart', handleTouchStart, { passive: false })
      element.value.addEventListener('touchmove', handleTouchMove, { passive: false })
      element.value.addEventListener('touchend', handleTouchEnd, { passive: false })
      element.value.addEventListener('click', handleClick)
    }
  })

  onUnmounted(() => {
    if (element.value) {
      element.value.removeEventListener('touchstart', handleTouchStart)
      element.value.removeEventListener('touchmove', handleTouchMove)
      element.value.removeEventListener('touchend', handleTouchEnd)
      element.value.removeEventListener('click', handleClick)
    }
  })

  return {
    touchStart: readonly(touchStart),
    touchEnd: readonly(touchEnd)
  }
}

// Hook para pull-to-refresh. Lo usa el layout (una sola vez, para toda la app):
// las pantallas dicen cómo recargarse con usePageRefresh().
export const usePullToRefresh = (
  onRefresh: () => Promise<void>,
  options: { enabled?: () => boolean } = {},
) => {
  const isRefreshing = ref(false)
  const pullDistance = ref(0)
  const isPulling = ref(false)

  let startX = 0
  let startY = 0
  let armed = false // el gesto cumplió las condiciones para empezar
  let crossed = false // ya pasó el umbral (para vibrar una sola vez)

  const reset = () => {
    pullDistance.value = 0
    isPulling.value = false
    armed = false
    crossed = false
  }

  const handleTouchStart = (e: TouchEvent) => {
    if (isRefreshing.value || options.enabled?.() === false || e.touches.length !== 1) return
    armed = canStartPull(e.target, window.scrollY)
    if (!armed) return
    startX = e.touches[0].clientX
    startY = e.touches[0].clientY
  }

  const handleTouchMove = (e: TouchEvent) => {
    if (!armed || isRefreshing.value) return
    const dx = e.touches[0].clientX - startX
    const dy = e.touches[0].clientY - startY
    // Hacia arriba o más de lado que vertical: no es un tirón, se suelta el gesto.
    if (dy <= 0 || !isMostlyVertical(dx, dy)) {
      if (isPulling.value) reset()
      else armed = dy > 0
      return
    }
    // Ya se movió la página (p. ej. el navegador empezó su scroll): no interferir.
    if (window.scrollY > 0) { reset(); return }
    isPulling.value = true
    if (e.cancelable) e.preventDefault()
    pullDistance.value = pullDistanceFor(dy)
    if (!crossed && pullDistance.value >= TRIGGER_DISTANCE) {
      crossed = true
      haptic('select')
    } else if (crossed && pullDistance.value < TRIGGER_DISTANCE) {
      crossed = false
    }
  }

  const handleTouchEnd = async () => {
    if (!isPulling.value) { armed = false; return }
    const shouldRefresh = pullDistance.value >= TRIGGER_DISTANCE
    reset()
    if (!shouldRefresh) return
    isRefreshing.value = true
    try {
      await onRefresh()
      haptic('success')
    } catch {
      haptic('error')
    } finally {
      isRefreshing.value = false
    }
  }

  onMounted(() => {
    document.addEventListener('touchstart', handleTouchStart, { passive: true })
    document.addEventListener('touchmove', handleTouchMove, { passive: false })
    document.addEventListener('touchend', handleTouchEnd)
    document.addEventListener('touchcancel', reset)
  })

  onUnmounted(() => {
    document.removeEventListener('touchstart', handleTouchStart)
    document.removeEventListener('touchmove', handleTouchMove)
    document.removeEventListener('touchend', handleTouchEnd)
    document.removeEventListener('touchcancel', reset)
  })

  return {
    isRefreshing: readonly(isRefreshing),
    pullDistance: readonly(pullDistance),
    isPulling: readonly(isPulling),
  }
}
