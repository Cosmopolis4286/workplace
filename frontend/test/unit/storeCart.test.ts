import { describe, it, expect } from 'vitest'
import {
  MAX_CART_LINES,
  MAX_LINE_QUANTITY,
  addToCart,
  cartCount,
  cartToOrderItems,
  cartTotal,
  parseStoredCart,
  removeLine,
  setLineQuantity,
  type CartLine,
} from '../../utils/storeCart'

const arepa = { id: 'p1', name: 'Arepa', price: 2.5 }
const jugo = { id: 'p2', name: 'Jugo', price: '1.50' }

describe('storeCart', () => {
  it('agrega productos y suma la cantidad si ya estaban', () => {
    let cart: CartLine[] = []
    cart = addToCart(cart, arepa)
    cart = addToCart(cart, jugo, 2)
    cart = addToCart(cart, arepa, 2)
    expect(cart).toHaveLength(2)
    expect(cart.find(l => l.productId === 'p1')?.quantity).toBe(3)
    expect(cart.find(l => l.productId === 'p2')?.price).toBe(1.5)
  })

  it('calcula total y unidades', () => {
    const cart = addToCart(addToCart([], arepa, 2), jugo, 3)
    expect(cartTotal(cart)).toBeCloseTo(2.5 * 2 + 1.5 * 3)
    expect(cartCount(cart)).toBe(5)
  })

  it('respeta los topes del backend (99 por línea, 30 líneas)', () => {
    let cart = addToCart([], arepa, 90)
    cart = addToCart(cart, arepa, 90)
    expect(cart[0].quantity).toBe(MAX_LINE_QUANTITY)

    let many: CartLine[] = []
    for (let i = 0; i < MAX_CART_LINES + 5; i++) many = addToCart(many, { id: `p${i}`, name: `P${i}`, price: 1 })
    expect(many).toHaveLength(MAX_CART_LINES)
  })

  it('ignora productos con precio inválido', () => {
    expect(addToCart([], { id: 'x', name: 'X', price: 'abc' })).toEqual([])
    expect(addToCart([], { id: 'x', name: 'X', price: -1 })).toEqual([])
  })

  it('cambia la cantidad y quita la línea al bajar de 1', () => {
    const cart = addToCart([], arepa, 2)
    expect(setLineQuantity(cart, 'p1', 5)[0].quantity).toBe(5)
    expect(setLineQuantity(cart, 'p1', 500)[0].quantity).toBe(MAX_LINE_QUANTITY)
    expect(setLineQuantity(cart, 'p1', 0)).toEqual([])
    expect(setLineQuantity(cart, 'p1', Number.NaN)).toEqual([])
    expect(removeLine(cart, 'p1')).toEqual([])
  })

  it('convierte a los items que espera POST /catalog/orders', () => {
    const cart = addToCart(addToCart([], arepa, 2), jugo)
    expect(cartToOrderItems(cart)).toEqual([
      { productId: 'p1', quantity: 2 },
      { productId: 'p2', quantity: 1 },
    ])
  })
})

describe('parseStoredCart', () => {
  it('devuelve vacío ante datos corruptos', () => {
    expect(parseStoredCart(null)).toEqual([])
    expect(parseStoredCart('')).toEqual([])
    expect(parseStoredCart('{no json')).toEqual([])
    expect(parseStoredCart('{"a":1}')).toEqual([])
  })

  it('descarta líneas inválidas y duplicadas, y acota cantidades', () => {
    const raw = JSON.stringify([
      { productId: 'p1', name: 'Arepa', price: 2, quantity: 500 },
      { productId: 'p1', name: 'Arepa otra vez', price: 2, quantity: 1 },
      { productId: '', name: 'Sin id', price: 1, quantity: 1 },
      { productId: 'p3', name: 'Precio malo', price: 'x', quantity: 1 },
      { productId: 'p4', name: 'Negativo', price: -3, quantity: 1 },
      null,
      'texto',
      { productId: 'p5', name: 'Bien', price: 4, quantity: 0 },
    ])
    const cart = parseStoredCart(raw)
    expect(cart.map(l => l.productId)).toEqual(['p1', 'p5'])
    expect(cart[0].quantity).toBe(MAX_LINE_QUANTITY)
    expect(cart[1].quantity).toBe(1)
  })

  it('recupera lo que se guardó', () => {
    const cart = addToCart(addToCart([], arepa, 2), jugo)
    expect(parseStoredCart(JSON.stringify(cart))).toEqual(cart)
  })
})
