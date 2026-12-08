// Consulta de productos de una tienda (/catalog/products) con búsqueda,
// categoría y orden. Se mantiene aparte de StoreCatalog.vue para poder probarla.

export interface StoreCatalogFilters {
  search?: string
  category?: string
  sort?: string
}

export function buildStoreCatalogQuery(
  commerceId: string,
  page: number,
  filters: StoreCatalogFilters = {},
  limit = 12,
): string {
  const params = new URLSearchParams({
    commerceId,
    limit: String(limit),
    page: String(page),
  })
  const search = filters.search?.trim()
  if (search) params.set('search', search)
  if (filters.category) params.set('categoryName', filters.category)
  // Sin orden explícito el backend usa "relevancia" (novedades si no hay texto),
  // que es lo correcto para una búsqueda: no se envía `sort` vacío.
  if (filters.sort) params.set('sort', filters.sort)
  return params.toString()
}

export function hasStoreCatalogFilters(filters: StoreCatalogFilters): boolean {
  return !!(filters.search?.trim() || filters.category || filters.sort)
}
