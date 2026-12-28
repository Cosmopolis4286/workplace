import { isCommerceSector, sectorMeta } from '~/utils/commerceSectors'

// Compartir una búsqueda de Descubrir por WhatsApp: el enlace abre /s con la
// misma pestaña, texto y ramo. Aparte del componente para poder probarlo.

export interface SearchShareState {
  tab?: string
  q?: string
  sector?: string
}

const TABS = ['productos', 'servicios', 'empleos']
const clean = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)

/** Enlace a /s con lo que se está viendo; lo que no aplica no se pone. */
export function searchShareUrl(origin: string, state: SearchShareState): string {
  const params = new URLSearchParams()
  const tab = state.tab && TABS.includes(state.tab) ? state.tab : ''
  if (tab && tab !== 'productos') params.set('tab', tab)
  const q = clean(state.q)
  if (q) params.set('q', q)
  // El ramo solo aplica a productos.
  if ((!tab || tab === 'productos') && isCommerceSector(state.sector)) params.set('sector', state.sector)
  const qs = params.toString()
  return `${origin}/s${qs ? `?${qs}` : ''}`
}

/** ¿Hay algo concreto que compartir (texto o ramo)? Sin eso el enlace sería solo «/s». */
export function hasSearchToShare(state: SearchShareState): boolean {
  const tab = state.tab ?? 'productos'
  return !!clean(state.q) || (tab === 'productos' && isCommerceSector(state.sector))
}

export function searchShareMessage(state: SearchShareState, url: string): string {
  const q = clean(state.q)
  const tab = state.tab && TABS.includes(state.tab) ? state.tab : 'productos'
  const what = tab === 'servicios' ? 'servicios' : tab === 'empleos' ? 'empleos' : 'productos'
  if (q) return `Mira lo que encontré en WorkPlace: «${q}» 👉 ${url}`
  const sector = tab === 'productos' && isCommerceSector(state.sector) ? sectorMeta(state.sector)?.label : null
  if (sector) return `Mira los ${what} de «${sector}» en WorkPlace 👉 ${url}`
  return `Mira los ${what} que hay en WorkPlace 👉 ${url}`
}

export function searchWhatsappLink(state: SearchShareState, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(searchShareMessage(state, url))}`
}
