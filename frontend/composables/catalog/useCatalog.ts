import type { StoreDeliverySettings } from '~/utils/storeDelivery'
import { parseStoredFavorites, toggleFavoriteId } from '~/utils/favorites'
import { isCommerceSector, type CommerceSector, type SectorCounts } from '~/utils/commerceSectors'

export interface CatalogCategory {
  id: string
  name: string
  color: string
  productCount: number
}

export interface CatalogCommerce {
  id: string
  name: string
  type: string | null
  productCount: number
}

export interface CatalogProduct {
  id: string
  name: string
  description?: string
  price: number
  // Precio anterior de una oferta (texto desde el backend). Solo para mostrar.
  compareAtPrice?: number | string | null
  image?: string
  preparationTime?: number
  calories?: number
  unit?: string
  brand?: string | null
  /** Otras tiendas que venden el mismo producto de mercado (lo calcula el servidor). */
  offers?: { count: number; minPrice: number }
  status: string
  tags?: readonly string[]
  isBundle?: boolean
  createdAt?: string
  salesCount?: number
  category: { id: string; name: string; color: string }
  commerce: {
    id: string; name: string; type: string | null; country?: string | null; state?: string | null; city?: string | null
    /** Enlace a la tienda pública (/loja/:slug). */
    slug?: string | null
    /** Horario estructurado (ver utils/businessHours); null si el comercio no lo cargó. */
    businessHours?: unknown
    /** Calculado por el servidor al buscar: true/false según el horario, null si no hay horario. */
    openNow?: boolean | null
    settings?: StoreDeliverySettings | null
    user?: { username: string | null; rating: number | null; reviewsCount: number }
  }
}

export interface CatalogProductDetail extends CatalogProduct {
  ingredients: string[]
  allergens: string[]
  bundleItems?: { quantity: number; componentProduct: { id: string; name: string; price: number; image: string | null } }[]
  commerce: { id: string; name: string; type: string | null; address?: string; phone?: string; user?: { username: string | null; rating: number | null; reviewsCount: number } }
}

export type CatalogSortBy = 'relevance' | 'price_asc' | 'price_desc' | 'name' | 'rating_desc' | 'best_seller' | 'newest' | 'fastest' | 'nearest'

export type CatalogPurchaseKind = '' | 'prepared' | 'grocery'
export type CatalogSectorFilter = CommerceSector | ''

export interface CatalogQuery {
  search: string
  kind: CatalogPurchaseKind
  /** Ramo del comercio (comida, bodega, ferretería…). */
  sector: CatalogSectorFilter
  categoryName: string
  commerceId: string
  priceMin: number | null
  priceMax: number | null
  page: number
  limit: number
  sort: CatalogSortBy
  nearMe: boolean
  /** Solo tiendas abiertas ahora. */
  openNow: boolean
  country: string
  state: string
  city: string
  /** Venezuela: municipio y parroquia (opcionales, acotan más que la ciudad). */
  municipality: string
  parish: string
}

export type LocationTier = 'parish' | 'city' | 'municipality' | 'state' | 'country' | null

// ─── Singleton state ────────────────────────────────────────────────────────
const products = ref<CatalogProduct[]>([])
const categories = ref<CatalogCategory[]>([])
const commerces = ref<CatalogCommerce[]>([])
const loading = ref(false)
const loadingCategories = ref(false)
const loadingDetail = ref(false)
const productDetail = ref<CatalogProductDetail | null>(null)
const error = ref<string | null>(null)
const total = ref(0)
const totalPages = ref(0)
const locationTier = ref<LocationTier>(null)
/** Si la búsqueda traía una errata y se corrigió: lo escrito y lo buscado. */
/** Producto patrocinado que acompaña a la búsqueda actual, si hay. */
const sponsored = ref<CatalogProduct | null>(null)
const correction = ref<{ from: string; to: string } | null>(null)
const kindCounts = ref<{ prepared: number; grocery: number; all: number } | null>(null)
const sectorCounts = ref<SectorCounts | null>(null)
const query = ref<CatalogQuery>({
  search: '',
  kind: '',
  sector: '',
  categoryName: '',
  commerceId: '',
  priceMin: null,
  priceMax: null,
  page: 1,
  limit: 20,
  sort: 'relevance',
  nearMe: false,
  openNow: false,
  country: '',
  state: '',
  city: '',
  municipality: '',
  parish: '',
})

// ─── Favorites (localStorage) ─────────────────────────────────────────────
const favorites = ref<string[]>([])

// Con sesión iniciada los favoritos viven en la cuenta (se ven en cualquier
// teléfono); el navegador queda como copia y como lista para visitantes.
const favoriteProducts = ref<CatalogProduct[]>([])
const favoriteUnavailable = ref(0)
const loadingFavorites = ref(false)

function persistFavorites() {
  if (process.client) {
    localStorage.setItem('catalog_favorites', JSON.stringify(favorites.value))
  }
}

function initFavorites() {
  if (!process.client) return
  favorites.value = parseStoredFavorites(localStorage.getItem('catalog_favorites'))
}

if (process.client) initFavorites()

const KIND_STORAGE_KEY = 'catalog_kind'
const SECTOR_STORAGE_KEY = 'catalog_sector'

let searchTimeout: ReturnType<typeof setTimeout> | null = null

export const useCatalog = () => {
  const { get, post, put, del } = useApi()

  /** Query string del alcance actual (tipo de compra y ramo), con «?» si hay algo. */
  function scopeQs(): string {
    const params = new URLSearchParams()
    if (query.value.kind) params.set('kind', query.value.kind)
    if (query.value.sector) params.set('sector', query.value.sector)
    const qs = params.toString()
    return qs ? `?${qs}` : ''
  }

  async function loadCategories() {
    loadingCategories.value = true
    try {
      const res = await get<{ data: CatalogCategory[] }>(`/catalog/categories${scopeQs()}`)
      categories.value = res.data
    } catch {
      // non-fatal
    } finally {
      loadingCategories.value = false
    }
  }

  async function loadCommerces() {
    try {
      const res = await get<{ data: CatalogCommerce[] }>(`/catalog/commerces${scopeQs()}`)
      commerces.value = res.data
    } catch {
      // non-fatal
    }
  }

  async function loadKindCounts() {
    try {
      const res = await get<{ data: { prepared: number; grocery: number; all: number } }>('/catalog/kind-counts')
      kindCounts.value = res.data
    } catch {
      // non-fatal
    }
  }

  async function loadSectorCounts() {
    try {
      const res = await get<{ data: SectorCounts }>('/catalog/sector-counts')
      sectorCounts.value = res.data
    } catch {
      // non-fatal
    }
  }

  async function loadProducts() {
    loading.value = true
    error.value = null
    try {
      const q = query.value
      const params = new URLSearchParams()
      if (q.search) params.set('search', q.search)
      if (q.kind) params.set('kind', q.kind)
      if (q.sector) params.set('sector', q.sector)
      if (q.categoryName) params.set('categoryName', q.categoryName)
      if (q.commerceId) params.set('commerceId', q.commerceId)
      if (q.priceMin !== null) params.set('priceMin', String(q.priceMin))
      if (q.priceMax !== null) params.set('priceMax', String(q.priceMax))
      if (q.openNow) params.set('openNow', 'true')
      params.set('page', String(q.page))
      params.set('limit', String(q.limit))
      params.set('sort', q.sort)

      if (q.nearMe) {
        const { user } = useAuth()
        const u = user.value
        if (u?.city) params.set('city', u.city)
        if (u?.state) params.set('state', u.state)
        if (u?.country) params.set('country', u.country)
      } else {
        if (q.parish) params.set('parish', q.parish)
        if (q.city) params.set('city', q.city)
        if (q.municipality) params.set('municipality', q.municipality)
        if (q.state) params.set('state', q.state)
        if (q.country) params.set('country', q.country)
      }

      const res = await get<{
        data: CatalogProduct[]
        total: number
        totalPages: number
        page: number
        locationTier?: LocationTier
        correctedFrom?: string
        correctedTo?: string
        sponsored?: CatalogProduct
      }>(`/catalog/products?${params}`)

      products.value = res.data
      total.value = res.total
      totalPages.value = res.totalPages
      sponsored.value = res.sponsored ?? null
      correction.value = res.correctedFrom && res.correctedTo
        ? { from: res.correctedFrom, to: res.correctedTo }
        : null
      locationTier.value = (q.nearMe || q.country || q.state || q.city || q.municipality || q.parish) ? (res.locationTier ?? null) : null
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : 'Error al cargar productos'
    } finally {
      loading.value = false
    }
  }

  async function fetchProduct(id: string): Promise<CatalogProductDetail | null> {
    loadingDetail.value = true
    productDetail.value = null
    try {
      const res = await get<{ data: CatalogProductDetail }>(`/catalog/products/${id}`)
      productDetail.value = res.data
      return res.data
    } catch {
      return null
    } finally {
      loadingDetail.value = false
    }
  }

  function search(term: string) {
    query.value.search = term
    query.value.page = 1
    if (searchTimeout) clearTimeout(searchTimeout)
    searchTimeout = setTimeout(() => loadProducts(), 350)
  }

  // Cambia entre comida preparada / mercado / todo. Las categorías y comercios
  // dependen del tipo, así que se recargan y se descartan las selecciones previas.
  function setKind(kind: CatalogPurchaseKind) {
    query.value.kind = kind
    query.value.categoryName = ''
    query.value.commerceId = ''
    query.value.page = 1
    if (process.client) {
      try { localStorage.setItem(KIND_STORAGE_KEY, kind) } catch { /* sin storage */ }
    }
    return Promise.all([loadCategories(), loadCommerces(), loadProducts()])
  }

  // Cambia de ramo. Las categorías y los comercios son propios de cada ramo,
  // así que se recargan y se descartan las selecciones previas.
  function setSector(sector: CatalogSectorFilter) {
    query.value.sector = sector
    query.value.categoryName = ''
    query.value.commerceId = ''
    query.value.page = 1
    if (process.client) {
      try { localStorage.setItem(SECTOR_STORAGE_KEY, sector) } catch { /* sin storage */ }
    }
    return Promise.all([loadCategories(), loadCommerces(), loadProducts()])
  }

  /** Un enlace compartido (`?sector=`) manda sobre el ramo guardado, sin guardarlo. */
  function restoreSector(fromLink?: string) {
    if (!process.client) return
    if (isCommerceSector(fromLink)) { query.value.sector = fromLink; return }
    try {
      const saved = localStorage.getItem(SECTOR_STORAGE_KEY)
      if (isCommerceSector(saved)) query.value.sector = saved
    } catch { /* sin storage */ }
  }

  function restoreKind() {
    if (!process.client) return
    try {
      const saved = localStorage.getItem(KIND_STORAGE_KEY)
      if (saved === 'prepared' || saved === 'grocery') query.value.kind = saved
    } catch { /* sin storage */ }
  }

  function filterByCategory(name: string) {
    query.value.categoryName = query.value.categoryName === name ? '' : name
    query.value.page = 1
    loadProducts()
  }

  function filterByCommerce(id: string) {
    query.value.commerceId = query.value.commerceId === id ? '' : id
    query.value.page = 1
    loadProducts()
  }

  function filterByPriceRange(min: number | null, max: number | null) {
    query.value.priceMin = min
    query.value.priceMax = max
    query.value.page = 1
    loadProducts()
  }

  function changePage(page: number) {
    query.value.page = page
    loadProducts()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function changeSort(sort: CatalogQuery['sort']) {
    query.value.sort = sort
    query.value.page = 1
    loadProducts()
  }

  function resetFilters() {
    query.value = {
      search: '', kind: query.value.kind, sector: query.value.sector, categoryName: '', commerceId: '', priceMin: null, priceMax: null,
      page: 1, limit: 20, sort: 'relevance', nearMe: false, openNow: false,
      country: '', state: '', city: '', municipality: '', parish: '',
    }
    loadProducts()
  }

  function toggleOpenNow() {
    query.value.openNow = !query.value.openNow
    query.value.page = 1
    loadProducts()
  }

  function toggleNearMe() {
    query.value.nearMe = !query.value.nearMe
    query.value.page = 1
    loadProducts()
  }

  function filterByLocation(
    country: string, state: string, city: string, municipality = '', parish = '',
  ) {
    query.value.country = country
    query.value.state = state
    query.value.city = city
    query.value.municipality = municipality
    query.value.parish = parish
    query.value.nearMe = false
    query.value.page = 1
    loadProducts()
  }

  // ─── Favorites ────────────────────────────────────────────────────────────
  const { isAuthenticated: favAuthed } = useAuth()

  /** Junta los favoritos del navegador con los de la cuenta (al iniciar sesión). */
  async function syncFavorites() {
    if (!favAuthed.value) return
    try {
      const res = await post<{ ids: string[] }>('/catalog/favorites/sync', { productIds: favorites.value })
      favorites.value = res.ids
      persistFavorites()
    } catch {
      // sin conexión: se queda con la lista del navegador
    }
  }

  /** Productos favoritos completos (con precio y oferta de hoy), desde la cuenta. */
  async function loadFavoriteProducts() {
    if (!favAuthed.value) return
    loadingFavorites.value = true
    try {
      const res = await get<{ data: CatalogProduct[]; ids: string[]; unavailable: number }>('/catalog/favorites')
      favoriteProducts.value = res.data
      favoriteUnavailable.value = res.unavailable
      favorites.value = res.ids
      persistFavorites()
    } catch {
      // se mantiene lo que ya había
    } finally {
      loadingFavorites.value = false
    }
  }

  async function toggleFavorite(productId: string) {
    const before = favorites.value
    const { ids, added } = toggleFavoriteId(before, productId)
    favorites.value = ids
    persistFavorites()
    if (!added) favoriteProducts.value = favoriteProducts.value.filter(p => p.id !== productId)
    if (!favAuthed.value) return
    try {
      if (added) await put(`/catalog/favorites/${encodeURIComponent(productId)}`, {})
      else await del(`/catalog/favorites/${encodeURIComponent(productId)}`)
    } catch {
      // el servidor no lo aceptó (producto ya no disponible, tope, sin red): se deshace
      favorites.value = before
      persistFavorites()
    }
  }

  function isFavorite(productId: string): boolean {
    return favorites.value.includes(productId)
  }

  function clearAllFavorites() {
    const ids = favorites.value
    favorites.value = []
    favoriteProducts.value = []
    if (process.client) localStorage.removeItem('catalog_favorites')
    if (favAuthed.value) {
      ids.forEach(id => { del(`/catalog/favorites/${encodeURIComponent(id)}`).catch(() => {}) })
    }
  }

  return {
    // state
    products: readonly(products),
    categories: readonly(categories),
    kindCounts: readonly(kindCounts),
    loadKindCounts,
    sectorCounts: readonly(sectorCounts),
    loadSectorCounts,
    setSector,
    restoreSector,
    setKind,
    restoreKind,
    commerces: readonly(commerces),
    loading: readonly(loading),
    loadingCategories: readonly(loadingCategories),
    loadingDetail: readonly(loadingDetail),
    productDetail: readonly(productDetail),
    error: readonly(error),
    total: readonly(total),
    totalPages: readonly(totalPages),
    query: readonly(query),
    favorites: readonly(favorites),
    favoriteProducts: readonly(favoriteProducts),
    favoriteUnavailable: readonly(favoriteUnavailable),
    loadingFavorites: readonly(loadingFavorites),
    syncFavorites,
    loadFavoriteProducts,
    locationTier: readonly(locationTier),
    correction: readonly(correction),
    sponsored: readonly(sponsored),
    // actions
    loadCategories,
    loadCommerces,
    loadProducts,
    fetchProduct,
    search,
    filterByCategory,
    filterByCommerce,
    filterByPriceRange,
    changePage,
    changeSort,
    resetFilters,
    toggleNearMe,
    toggleOpenNow,
    filterByLocation,
    toggleFavorite,
    isFavorite,
    clearAllFavorites,
  }
}
