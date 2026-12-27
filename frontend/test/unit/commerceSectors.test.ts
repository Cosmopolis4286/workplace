import { describe, expect, it } from 'vitest'
import { COMMERCE_SECTORS, isCommerceSector, sectorMeta, sectorOptions, type SectorCounts } from '../../utils/commerceSectors'

const counts = (over: Partial<SectorCounts> = {}): SectorCounts => ({
  FOOD: 13, GROCERY: 5, HARDWARE: 8, PHARMACY: 0, AGRO: 0, HOME_FASHION: 0, OTHER: 0, all: 26, ...over,
})

describe('ramos de negocio', () => {
  it('tiene los siete ramos acordados, con «Otros» al final', () => {
    expect(COMMERCE_SECTORS.map(s => s.value)).toEqual([
      'FOOD', 'GROCERY', 'HARDWARE', 'PHARMACY', 'AGRO', 'HOME_FASHION', 'OTHER',
    ])
  })

  it('reconoce solo valores válidos', () => {
    expect(isCommerceSector('HARDWARE')).toBe(true)
    expect(isCommerceSector('prepared')).toBe(false)
    expect(isCommerceSector(null)).toBe(false)
    expect(sectorMeta('AGRO')?.label).toBe('Agro y pesca')
    expect(sectorMeta('nada')).toBeUndefined()
  })

  it('el selector muestra Todo y solo los ramos con productos', () => {
    const opts = sectorOptions(counts(), '')
    expect(opts.map(o => o.value)).toEqual(['', 'FOOD', 'GROCERY', 'HARDWARE'])
  })

  it('conserva el ramo activo aunque se quede sin productos', () => {
    const opts = sectorOptions(counts({ AGRO: 0 }), 'AGRO')
    expect(opts.map(o => o.value)).toContain('AGRO')
  })

  it('sin conteos todavía muestra todos los ramos', () => {
    expect(sectorOptions(null, '')).toHaveLength(COMMERCE_SECTORS.length + 1)
  })
})
