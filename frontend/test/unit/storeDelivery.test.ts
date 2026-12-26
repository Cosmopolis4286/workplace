import { describe, it, expect } from 'vitest'
import { buildDeliveryChips } from '../../utils/storeDelivery'

const money = (n: number) => `$${n.toFixed(2)}`
const texts = (s: Parameters<typeof buildDeliveryChips>[0]) => buildDeliveryChips(s, money).map(c => c.text)

describe('buildDeliveryChips', () => {
  it('sin ajustes no muestra nada', () => {
    expect(buildDeliveryChips(null, money)).toEqual([])
    expect(buildDeliveryChips(undefined, money)).toEqual([])
  })

  it('una sola zona con costo: precio fijo, tiempo y retiro', () => {
    expect(texts({
      deliveryZones: [{ name: 'Centro', fee: 2 }],
      avgDeliveryTime: 30,
      avgPrepTime: 20,
      pickupEnabled: true,
    })).toEqual(['Envío $2.00', 'Entrega ~30 min', 'Retiro en el local', 'Listo en ~20 min'])
  })

  it('varias zonas: "desde" el menor costo y cantidad de zonas', () => {
    expect(texts({
      deliveryZones: [{ name: 'A', fee: 3 }, { name: 'B', fee: 1 }],
      pickupEnabled: false,
    })).toEqual(['Envío desde $1.00 · 2 zonas'])
  })

  it('envío gratis cuando todas las zonas cuestan 0, sin etiqueta de mínimo', () => {
    expect(texts({
      deliveryZones: [{ name: 'A', fee: 0 }],
      freeDeliveryMinimum: 20,
      pickupEnabled: false,
    })).toEqual(['Envío gratis'])
  })

  it('mínimo para envío gratis solo si el envío tiene costo', () => {
    expect(texts({
      deliveryZones: [{ name: 'A', fee: 2 }],
      freeDeliveryMinimum: 25,
      pickupEnabled: false,
    })).toEqual(['Envío $2.00', 'Envío gratis desde $25.00'])
  })

  it('sin zonas no se anuncia envío ni tiempo de entrega; el retiro se asume activo', () => {
    expect(texts({ avgDeliveryTime: 30, deliveryZones: [] })).toEqual(['Retiro en el local'])
    expect(texts({ pickupEnabled: false, deliveryZones: [] })).toEqual([])
  })

  it('marca el reparto de WorkPlace cuando el comercio no tiene repartidor propio', () => {
    expect(texts({
      deliveryZones: [{ name: 'Centro', fee: 2 }],
      platformDelivery: true,
      pickupEnabled: false,
    })).toEqual(['Envío $2.00', 'Reparto por WorkPlace'])
  })
})
