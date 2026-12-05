import { describe, expect, it } from 'vitest'
import { unwrapData } from '../../utils/unwrapData'

describe('unwrapData', () => {
  it('saca el contenido del sobre { data }', () => {
    expect(unwrapData({ data: { id: 'j1', title: 'Plomero', tags: [] } })).toEqual({ id: 'j1', title: 'Plomero', tags: [] })
  })

  it('deja pasar un objeto que ya viene directo', () => {
    const job = { id: 'j1', title: 'Plomero', tags: [] }
    expect(unwrapData(job)).toBe(job)
  })

  it('no confunde un objeto con campo data y más campos', () => {
    const body = { data: 1, total: 3 }
    expect(unwrapData(body)).toBe(body)
  })

  it('no toca listas ni valores vacíos', () => {
    expect(unwrapData([1, 2])).toEqual([1, 2])
    expect(unwrapData(null as unknown as object)).toBeNull()
  })
})
