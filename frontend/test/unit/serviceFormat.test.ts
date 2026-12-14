import { describe, it, expect } from 'vitest'
import { formatServiceDuration, serviceModalityLabels } from '../../utils/serviceFormat'

describe('formatServiceDuration', () => {
  it('formatea minutos, horas y días', () => {
    expect(formatServiceDuration(45)).toBe('45 min')
    expect(formatServiceDuration(120)).toBe('2 h')
    expect(formatServiceDuration(90)).toBe('1 h 30 min')
    expect(formatServiceDuration(4320)).toBe('3 d')
    expect(formatServiceDuration(null)).toBe('')
  })
})

describe('serviceModalityLabels', () => {
  it('traduce modalidades y trata ANY/vacío como ambas', () => {
    expect(serviceModalityLabels(['REMOTE'])).toEqual(['Remoto'])
    expect(serviceModalityLabels(['IN_PERSON', 'REMOTE'])).toEqual(['Presencial', 'Remoto'])
    expect(serviceModalityLabels(['ANY'])).toEqual(['Presencial', 'Remoto'])
    expect(serviceModalityLabels([])).toEqual(['Presencial', 'Remoto'])
  })
})
