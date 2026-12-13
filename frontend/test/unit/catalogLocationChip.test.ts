import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import { useCatalogFilters } from '../../composables/catalog/useCatalogFilters'

const baseQuery = {
  search: '', kind: '', categoryName: '', commerceId: '', priceMin: null, priceMax: null,
  page: 1, limit: 20, sort: 'relevance', nearMe: false, openNow: false,
  country: '', state: '', city: '', municipality: '', parish: '',
}

function chips(overrides: Record<string, unknown>, filterByLocation = vi.fn()) {
  const { activeChips } = useCatalogFilters({
    query: ref({ ...baseQuery, ...overrides }) as any,
    categories: ref([]),
    commerces: ref([]),
    searchInput: ref(''),
    filterByCategory: vi.fn(),
    filterByCommerce: vi.fn(),
    filterByPriceRange: vi.fn(),
    filterByLocation,
    search: vi.fn(),
  })
  return activeChips.value
}

describe('chip de zona con municipio y parroquia', () => {
  it('lista parroquia, ciudad, municipio, estado y país', () => {
    const [chip] = chips({
      country: 'Venezuela', state: 'Delta Amacuro', municipality: 'Casacoima',
      city: 'El Triunfo', parish: 'Sierra Imataca',
    })
    expect(chip.label).toBe('Zona: Sierra Imataca, El Triunfo, Casacoima, Delta Amacuro, Venezuela')
  })

  it('aparece con solo municipio y al quitarlo limpia todos los niveles', () => {
    const fn = vi.fn()
    const [chip] = chips({ municipality: 'Casacoima' }, fn)
    expect(chip.label).toBe('Zona: Casacoima')
    chip.onRemove()
    expect(fn).toHaveBeenCalledWith('', '', '', '', '')
  })

  it('sin zona no hay chip', () => {
    expect(chips({})).toHaveLength(0)
  })
})
