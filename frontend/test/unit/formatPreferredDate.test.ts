import { describe, expect, it } from 'vitest'
import { useDateFormat } from '../../composables/core/useDateFormat'

// El servidor guarda la fecha pedida en hora de Caracas (UTC-4). Se debe ver
// igual sin importar la zona horaria del dispositivo.
const { formatPreferredDate } = useDateFormat()

describe('formatPreferredDate (hora de Caracas)', () => {
  it('sin hora: solo el día pedido, no el anterior', () => {
    // 10-dic a la medianoche de Caracas.
    const text = formatPreferredDate('2026-12-10T04:00:00.000Z')
    expect(text).toMatch(/^10 dic/)
    expect(text).not.toContain('·')
  })

  it('con hora: la hora pedida, no la de UTC', () => {
    // 9:00 a. m. en Caracas.
    const text = formatPreferredDate('2026-12-10T13:00:00.000Z')
    expect(text).toMatch(/^10 dic/)
    expect(text).toMatch(/(9:00|09:00)/)
  })

  it('una cita de la noche sigue en su día', () => {
    // 8:00 p. m. en Caracas = 00:00Z del día siguiente.
    const text = formatPreferredDate('2026-12-11T00:00:00.000Z')
    expect(text).toMatch(/^10 dic/)
    expect(text).toMatch(/(8:00|20:00)/)
  })
})
