import { ref, computed, watch } from 'vue'
import type { CatalogProduct } from '~/composables/catalog/useCatalog'
import { haptic } from '../../utils/haptics'
import {
  SEARCH_CART_KEY,
  parseSearchCart,
  serializeSearchCart,
} from '../../utils/searchCart'

export interface CartItem {
  product: CatalogProduct
  quantity: number
}

export interface CartGroup {
  commerceId: string
  commerceName: string
  items: CartItem[]
  subtotal: number
}

// ─── Singleton state ─────────────────────────────────────────────────────────
const items = ref<CartItem[]>([])
const isOpen = ref(false)

// ─── Persistencia ────────────────────────────────────────────────────────────
// El carrito sobrevive a recargas y a cambiar de página. localStorage puede no
// existir o lanzar (modo privado, datos bloqueados): entonces sigue en memoria.
let persistenceReady = false

function initPersistence() {
  if (persistenceReady || typeof window === 'undefined') return
  persistenceReady = true
  try {
    items.value = parseSearchCart(localStorage.getItem(SEARCH_CART_KEY)) as CartItem[]
  } catch {
    // sin almacenamiento: carrito en memoria
  }
  watch(items, (list) => {
    try {
      if (list.length === 0) localStorage.removeItem(SEARCH_CART_KEY)
      else localStorage.setItem(SEARCH_CART_KEY, serializeSearchCart(list))
    } catch {
      // sin almacenamiento: no persiste
    }
  }, { deep: true })
}

// ─── Computed ────────────────────────────────────────────────────────────────
const totalItems = computed(() => items.value.reduce((sum, i) => sum + i.quantity, 0))

const totalPrice = computed(() =>
  items.value.reduce((sum, i) => sum + i.product.price * i.quantity, 0)
)

const groupedByCommerce = computed<CartGroup[]>(() => {
  const map = new Map<string, CartGroup>()
  for (const item of items.value) {
    const cid = item.product.commerce.id
    if (!map.has(cid)) {
      map.set(cid, {
        commerceId: cid,
        commerceName: item.product.commerce.name,
        items: [],
        subtotal: 0,
      })
    }
    const group = map.get(cid)!
    group.items.push(item)
    group.subtotal += item.product.price * item.quantity
  }
  return [...map.values()]
})

// ─── Actions ─────────────────────────────────────────────────────────────────
function addItem(product: CatalogProduct, qty = 1) {
  haptic('tap')
  const existing = items.value.find(i => i.product.id === product.id)
  if (existing) {
    existing.quantity = Math.min(existing.quantity + qty, 99)
  } else {
    items.value.push({ product, quantity: qty })
  }
}

function removeItem(productId: string) {
  const idx = items.value.findIndex(i => i.product.id === productId)
  if (idx !== -1) items.value.splice(idx, 1)
}

function setQuantity(productId: string, qty: number) {
  if (qty <= 0) { removeItem(productId); return }
  const item = items.value.find(i => i.product.id === productId)
  if (item) item.quantity = Math.min(qty, 99)
}

function increment(productId: string) {
  const item = items.value.find(i => i.product.id === productId)
  if (item) item.quantity = Math.min(item.quantity + 1, 99)
}

function decrement(productId: string) {
  const item = items.value.find(i => i.product.id === productId)
  if (!item) return
  if (item.quantity <= 1) removeItem(productId)
  else item.quantity--
}

function clearCommerce(commerceId: string) {
  items.value = items.value.filter(i => i.product.commerce.id !== commerceId)
}

function clearAll() {
  items.value = []
}

function getQuantity(productId: string): number {
  return items.value.find(i => i.product.id === productId)?.quantity ?? 0
}

function inCart(productId: string): boolean {
  return items.value.some(i => i.product.id === productId)
}

function openCart() { isOpen.value = true }
function closeCart() { isOpen.value = false }
function toggleCart() { isOpen.value = !isOpen.value }

export function useCart() {
  initPersistence()
  return {
    items,
    isOpen,
    totalItems,
    totalPrice,
    groupedByCommerce,
    addItem,
    removeItem,
    setQuantity,
    increment,
    decrement,
    clearCommerce,
    clearAll,
    getQuantity,
    inCart,
    openCart,
    closeCart,
    toggleCart,
  }
}
