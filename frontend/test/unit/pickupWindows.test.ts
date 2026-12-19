import { describe, it, expect } from 'vitest'
import { PICKUP_WINDOWS, pickupWindowLabel, pickupWindowFor } from '../../utils/pickupWindows'

describe('franjas de retiro', () => {
  it('describe cada franja y tolera valores desconocidos', () => {
    expect(pickupWindowLabel('TODAY_EVENING')).toBe('Hoy en la noche')
    expect(pickupWindowLabel('OTRA')).toBeNull()
    expect(pickupWindowLabel(null)).toBeNull()
    expect(PICKUP_WINDOWS.map(w => w.value)).toHaveLength(5)
  })

  it('solo se envía con retiro en local', () => {
    expect(pickupWindowFor('PICKUP', 'TODAY_MORNING')).toBe('TODAY_MORNING')
    expect(pickupWindowFor('HOME_DELIVERY', 'TODAY_MORNING')).toBeUndefined()
    expect(pickupWindowFor('PICKUP', '')).toBeUndefined()
  })
})
