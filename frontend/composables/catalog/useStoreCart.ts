import { computed, ref, watch, type Ref } from 'vue'
import {
  addToCart,
  cartCount,
  cartTotal,
  parseStoredCart,
  removeLine,
  setLineQuantity,
  type CartLine,
  type CartProductInput,
} from '../../utils/storeCart'

// Carrito de una tienda. Se guarda en localStorage por comercio (un carrito por
// tienda: los pedidos del catálogo son de un solo comercio) para que no se pierda
// al recargar ni al ir a /login a iniciar sesión antes de confirmar.
//
// localStorage puede no existir o lanzar (modo privado, datos bloqueados): el
// carrito sigue funcionando en memoria y simplemente no persiste.

const KEY_PREFIX = 'workplace_cart_'

function read(commerceId: string): CartLine[] {
  try {
    return parseStoredCart(localStorage.getItem(KEY_PREFIX + commerceId))
  } catch {
    return []
  }
}

function write(commerceId: string, lines: CartLine[]) {
  try {
    if (lines.length === 0) localStorage.removeItem(KEY_PREFIX + commerceId)
    else localStorage.setItem(KEY_PREFIX + commerceId, JSON.stringify(lines))
  } catch {
    // Sin almacenamiento: el carrito vive solo en esta pestaña.
  }
}

export function useStoreCart(commerceId: Ref<string>) {
  const lines = ref<CartLine[]>([])

  // Carga el carrito de la tienda actual (y de la siguiente si cambia el comercio).
  watch(
    commerceId,
    (id) => {
      lines.value = id ? read(id) : []
    },
    { immediate: true },
  )

  function commit(next: CartLine[]) {
    lines.value = next
    if (commerceId.value) write(commerceId.value, next)
  }

  return {
    lines,
    count: computed(() => cartCount(lines.value)),
    total: computed(() => cartTotal(lines.value)),
    isEmpty: computed(() => lines.value.length === 0),
    add: (product: CartProductInput, quantity = 1) => commit(addToCart(lines.value, product, quantity)),
    setQuantity: (productId: string, quantity: number) => commit(setLineQuantity(lines.value, productId, quantity)),
    remove: (productId: string) => commit(removeLine(lines.value, productId)),
    clear: () => commit([]),
  }
}
