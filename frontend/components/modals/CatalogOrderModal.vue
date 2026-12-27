<template>
  <Teleport to="body">
    <Transition
      enter-active-class="duration-300 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="duration-200 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div v-if="modelValue" class="fixed inset-0 z-[250] flex items-end sm:items-center justify-center p-0 sm:p-4" @click.self="$emit('update:modelValue', false)">
        <div class="absolute inset-0 bg-black/50 backdrop-blur-sm" @click="$emit('update:modelValue', false)" />

        <Transition
          enter-active-class="duration-300 ease-out"
          enter-from-class="opacity-0 translate-y-full sm:translate-y-4 sm:scale-95"
          enter-to-class="opacity-100 translate-y-0 sm:scale-100"
          leave-active-class="duration-200 ease-in"
          leave-from-class="opacity-100 translate-y-0 sm:scale-100"
          leave-to-class="opacity-0 translate-y-full sm:translate-y-4 sm:scale-95"
        >
          <div v-if="modelValue" class="relative w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] overflow-y-auto">

            <!-- Handle mobile -->
            <div class="flex justify-center pt-3 pb-1 sm:hidden">
              <div class="w-10 h-1 rounded-full bg-gray-200" />
            </div>

            <!-- Header -->
            <div class="px-5 pt-4 pb-3 border-b border-gray-100">
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-center gap-3">
                  <!-- Imagen producto mini -->
                  <div class="w-12 h-12 rounded-xl overflow-hidden bg-gray-100 flex-shrink-0">
                    <img v-if="headerImage" :src="headerImage" :alt="headerTitle" class="w-full h-full object-cover" />
                    <div v-else class="w-full h-full bg-gradient-to-br from-red-100 to-orange-100 flex items-center justify-center">
                      <svg class="w-6 h-6 text-red-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                      </svg>
                    </div>
                  </div>
                  <div>
                    <div class="flex items-center gap-1.5">
                      <h2 class="text-base font-black text-gray-900 leading-tight">{{ headerTitle }}</h2>
                      <span v-if="!cartMode && product?.isBundle" class="inline-flex items-center px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-purple-100 text-purple-700">📦 Pack</span>
                    </div>
                    <p class="text-xs text-gray-400 mt-0.5">{{ cartMode ? commerceName : product?.commerce?.name }}</p>
                  </div>
                </div>
                <button class="w-8 h-8 rounded-xl bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors flex-shrink-0" @click="$emit('update:modelValue', false)">
                  <svg class="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M6 18L18 6M6 6l12 12"/>
                  </svg>
                </button>
              </div>
            </div>

            <!-- ─── Formulario ─────────────────────────────────────────── -->
            <form class="px-5 py-4 space-y-4" @submit.prevent="submit">

              <!-- Carrito: una línea por producto, con cantidad y quitar -->
              <div v-if="cartMode">
                <label class="block text-xs font-bold text-gray-700 mb-2">
                  Tu pedido · {{ cartUnits }} {{ cartUnits === 1 ? 'unidad' : 'unidades' }}
                </label>
                <ul class="divide-y divide-gray-100 rounded-xl border border-gray-100">
                  <li v-for="l in lines" :key="l.productId" class="flex items-center gap-3 px-3 py-2.5">
                    <div class="min-w-0 flex-1">
                      <p class="truncate text-sm font-semibold text-gray-900">{{ l.name }}</p>
                      <p class="text-xs text-gray-500">{{ primaryPrice(l.price, currency) }} c/u</p>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <button type="button" class="w-7 h-7 rounded-lg bg-gray-100 font-bold text-gray-700 hover:bg-gray-200"
                        :aria-label="`Quitar una unidad de ${l.name}`" @click="$emit('set-quantity', l.productId, l.quantity - 1)">−</button>
                      <span class="w-7 text-center text-sm font-black text-gray-900">{{ l.quantity }}</span>
                      <button type="button" class="w-7 h-7 rounded-lg bg-gray-100 font-bold text-gray-700 hover:bg-gray-200 disabled:opacity-40"
                        :disabled="l.quantity >= 99" :aria-label="`Agregar una unidad de ${l.name}`" @click="$emit('set-quantity', l.productId, l.quantity + 1)">+</button>
                    </div>
                    <button type="button" class="text-gray-300 hover:text-red-500" :aria-label="`Quitar ${l.name} del pedido`" @click="$emit('remove-line', l.productId)">
                      <XMarkIcon class="h-4 w-4" />
                    </button>
                  </li>
                </ul>
                <div class="mt-2 text-right">
                  <span class="text-2xl font-black text-red-600">{{ primaryPrice(grandTotal, currency) }}</span>
                  <p class="text-[11px] text-gray-400">
                    <template v-if="deliveryFee !== null">{{ deliveryFee > 0 ? `incluye envío ${primaryPrice(deliveryFee, currency)}` : 'envío gratis' }} · </template>
                    <template v-if="secondaryPrice(grandTotal, currency)">{{ secondaryPrice(grandTotal, currency) }} · </template>estimado
                  </p>
                </div>
              </div>

              <!-- Cantidad -->
              <div v-else>
                <label class="block text-xs font-bold text-gray-700 mb-2">Cantidad</label>
                <div class="flex items-center gap-3">
                  <button type="button" class="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors font-bold text-gray-700 text-lg disabled:opacity-40"
                    :disabled="form.quantity <= 1" @click="form.quantity--">−</button>
                  <span class="w-10 text-center font-black text-xl text-gray-900">{{ form.quantity }}</span>
                  <button type="button" class="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors font-bold text-gray-700 text-lg disabled:opacity-40"
                    :disabled="form.quantity >= 99" @click="form.quantity++">+</button>
                  <div class="ml-auto">
                    <span class="text-2xl font-black text-red-600">{{ primaryPrice(grandTotal, currency) }}</span>
                    <p class="text-[11px] text-gray-400 text-right">
                      <template v-if="deliveryFee !== null">{{ deliveryFee > 0 ? `incluye envío ${primaryPrice(deliveryFee, currency)}` : 'envío gratis' }} · </template>
                      <template v-if="secondaryPrice(grandTotal, currency)">{{ secondaryPrice(grandTotal, currency) }} · </template>estimado
                    </p>
                  </div>
                </div>
              </div>

              <!-- Tipo de entrega -->
              <div>
                <label class="block text-xs font-bold text-gray-700 mb-2">Tipo de entrega</label>
                <div class="grid gap-2" :class="visibleDeliveryOptions.length === 3 ? 'grid-cols-3' : 'grid-cols-2'">
                  <button
                    v-for="opt in visibleDeliveryOptions" :key="opt.value"
                    type="button"
                    class="flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl border-2 text-xs font-semibold transition-all duration-200"
                    :class="form.deliveryType === opt.value
                      ? 'border-red-500 bg-red-50 text-red-700'
                      : 'border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50'"
                    @click="form.deliveryType = opt.value"
                  >
                    <span class="text-xl">{{ opt.emoji }}</span>
                    {{ opt.label }}
                  </button>
                </div>
              </div>

              <!-- Franja de retiro (solo recoger) -->
              <div v-if="form.deliveryType === 'PICKUP'">
                <label class="block text-xs font-bold text-gray-700 mb-2">¿Cuándo pasas a recogerlo? <span class="font-normal text-gray-400">(opcional)</span></label>
                <div class="flex flex-wrap gap-2">
                  <button
                    v-for="w in PICKUP_WINDOWS" :key="w.value"
                    type="button"
                    class="px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors"
                    :class="form.pickupWindow === w.value
                      ? 'border-red-500 bg-red-50 text-red-700'
                      : 'border-gray-200 text-gray-600 hover:bg-gray-50'"
                    @click="form.pickupWindow = form.pickupWindow === w.value ? '' : w.value"
                  >{{ w.label }}</button>
                </div>
                <p class="text-[11px] text-gray-400 mt-1.5">Así el comercio te lo deja listo para cuando llegues.</p>
              </div>

              <!-- Dirección (solo domicilio) -->
              <Transition
                enter-active-class="duration-200 ease-out"
                enter-from-class="opacity-0 -translate-y-2"
                enter-to-class="opacity-100 translate-y-0"
                leave-active-class="duration-150 ease-in"
                leave-from-class="opacity-100 translate-y-0"
                leave-to-class="opacity-0 -translate-y-2"
              >
                <div v-if="form.deliveryType === 'HOME_DELIVERY'" class="space-y-3">
                  <!-- Zonas del comercio: fijan el costo de envío. -->
                  <div v-if="zones.length">
                    <label class="block text-xs font-bold text-gray-700 mb-1.5">Zona de entrega <span class="text-red-500">*</span></label>
                    <select
                      v-model="form.deliveryZone"
                      class="w-full px-3 py-2.5 text-sm border-2 border-gray-200 rounded-xl bg-white focus:outline-none focus:border-red-400"
                    >
                      <option value="" disabled>Elige tu zona</option>
                      <option v-for="z in zones" :key="z.name" :value="z.name">
                        {{ z.name }} · {{ freeDelivery ? 'gratis' : primaryPrice(z.fee, currency) }}
                      </option>
                    </select>
                    <p v-if="freeDeliveryMinimum > 0" class="text-[11px] text-gray-500 mt-1">
                      Envío gratis desde {{ primaryPrice(freeDeliveryMinimum, currency) }}.
                    </p>
                  </div>
                  <div>
                    <label class="block text-xs font-bold text-gray-700 mb-1.5">Dirección o punto de referencia <span class="text-red-500">*</span></label>
                    <input
                      v-model="form.address"
                      type="text"
                      placeholder="Sector, calle o referencia (ej. frente a la plaza)"
                      required
                      class="w-full px-3 py-2.5 text-sm border-2 border-gray-200 rounded-xl focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100 transition-all"
                    />
                  </div>
                  <div>
                    <label class="block text-xs font-bold text-gray-700 mb-1.5">Ciudad</label>
                    <input
                      v-model="form.city"
                      type="text"
                      placeholder="Ciudad"
                      class="w-full px-3 py-2.5 text-sm border-2 border-gray-200 rounded-xl focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100 transition-all"
                    />
                  </div>
                </div>
              </Transition>

              <!-- Datos de contacto -->
              <div>
                <label class="block text-xs font-bold text-gray-700 mb-2">Tus datos de contacto</label>
                <div class="space-y-2.5">
                  <input
                    v-model="form.buyerName"
                    type="text"
                    placeholder="Nombre completo *"
                    required
                    maxlength="100"
                    class="w-full px-3 py-2.5 text-sm border-2 border-gray-200 rounded-xl focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100 transition-all"
                  />
                  <input
                    v-model="form.buyerPhone"
                    type="tel"
                    placeholder="Teléfono / WhatsApp *"
                    required
                    maxlength="30"
                    class="w-full px-3 py-2.5 text-sm border-2 border-gray-200 rounded-xl focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100 transition-all"
                  />
                  <input
                    v-model="form.buyerEmail"
                    type="email"
                    placeholder="Correo electrónico (opcional)"
                    class="w-full px-3 py-2.5 text-sm border-2 border-gray-200 rounded-xl focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100 transition-all"
                  />
                </div>
              </div>

              <!-- Notas -->
              <div>
                <label class="block text-xs font-bold text-gray-700 mb-1.5">Notas del pedido</label>
                <textarea
                  v-model="form.notes"
                  placeholder="Sin cebolla, extra salsa, instrucciones especiales..."
                  maxlength="500"
                  rows="2"
                  class="w-full px-3 py-2.5 text-sm border-2 border-gray-200 rounded-xl focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100 transition-all resize-none"
                />
              </div>

              <!-- Tarjeta de sellos de la tienda -->
              <div v-if="loyalty" class="rounded-xl border border-green-200 bg-green-50 px-3 py-2.5 text-xs text-green-900">
                <p class="font-semibold">🎟️ Tarjeta de sellos · {{ loyaltyProgressText(loyalty) }}</p>
                <label v-if="loyalty.canRedeem" class="mt-1.5 flex items-start gap-2 cursor-pointer">
                  <input v-model="form.redeemLoyalty" type="checkbox" class="mt-0.5 rounded border-green-300 text-green-600 focus:ring-green-500">
                  <span><strong>Usar mi premio en este pedido:</strong> {{ loyalty.reward }}</span>
                </label>
                <p v-else class="mt-0.5 text-green-800">Cada pedido completado suma un sello. Al completarla: {{ loyalty.reward }}.</p>
              </div>

              <!-- KYC banner -->
              <p v-if="kycStatus && kycStatus !== 'APPROVED'" class="text-xs text-gray-600 bg-gray-50 px-3 py-2 rounded-xl">
                Puedes pedir sin verificar tu identidad. Para pagos grandes te la pediremos:
                <NuxtLink to="/verification" class="font-semibold underline" @click="$emit('update:modelValue', false)">Verifícate ahora</NuxtLink> y ahorra tiempo.
              </p>

              <!-- Error -->
              <p v-if="errorMsg" class="text-xs text-red-600 font-medium bg-red-50 px-3 py-2 rounded-xl">{{ errorMsg }}</p>

              <!-- Seguir comprando: suma este producto al pedido sin enviarlo todavía -->
              <button
                v-if="!cartMode"
                type="button"
                class="w-full py-3 border-2 border-red-200 text-red-700 font-bold text-sm rounded-2xl hover:bg-red-50 transition-colors"
                @click="addCurrentToCart"
              >
                Agregar al pedido y seguir comprando
              </button>

              <!-- Submit -->
              <button
                type="submit"
                :disabled="sending"
                class="w-full py-3.5 bg-red-600 text-white font-black text-sm rounded-2xl hover:bg-red-700 active:scale-[0.98] transition-all duration-200 shadow-sm shadow-red-200 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                <span v-if="sending" class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>{{ sending ? 'Enviando pedido...' : '¡Confirmar pedido!' }}</span>
              </button>

              <p class="text-center text-[11px] text-gray-400">
                El comercio recibirá tu solicitud y te contactará para coordinar el pago y entrega.
              </p>
            </form>

          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useDualPrice } from '~/composables/catalog/useDualPrice'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { useKyc } from '~/composables/kyc/useKyc'
import { useCheckoutResume } from '~/composables/catalog/useCheckoutResume'
import { loyaltyProgressText, type LoyaltyCard } from '~/utils/loyalty'
import { cartCount, cartToOrderItems, cartTotal, type CartLine } from '~/utils/storeCart'
import { PICKUP_WINDOWS, pickupWindowFor, type PickupWindow } from '~/utils/pickupWindows'

const props = defineProps<{
  modelValue: boolean
  product: CatalogProduct | null
  // Modo carrito: pedido con varios productos de una misma tienda. Sin `lines`
  // el modal funciona como siempre, con un solo `product`.
  lines?: CartLine[] | null
  commerceId?: string
  commerceName?: string
  // Moneda de los precios del comercio (USD o VES); por defecto USD.
  currency?: string | null
  // Entrega del comercio: zonas con costo, retiro y mínimo para envío gratis.
  delivery?: {
    zones: { name: string; fee: number }[]
    pickupEnabled: boolean
    freeDeliveryMinimum: number
  } | null
}>()
const { loadRate, primary: primaryPrice, secondary: secondaryPrice } = useDualPrice()
loadRate()

const emit = defineEmits<{
  'update:modelValue': [val: boolean]
  'success': []
  'add-to-cart': [product: CatalogProduct, quantity: number]
  'set-quantity': [productId: string, quantity: number]
  'remove-line': [productId: string]
}>()

const config = useRuntimeConfig()
const apiUrl = config.public.apiUrl as string
const route = useRoute()
const { user } = useAuth()
const { myStatus: myKycStatus, fetchMyStatus: fetchMyKycStatus } = useKyc()
const kycStatus = computed(() => myKycStatus.value?.kycStatus)
const { saveCheckoutDraft } = useCheckoutResume()

// Tarjeta de sellos de la tienda (solo con sesión): avance y, si está completa,
// la opción de canjear el premio en este pedido.
const loyalty = ref<(LoyaltyCard & { enabled: true }) | null>(null)
async function loadLoyalty() {
  loyalty.value = null
  const commerceId = cartMode.value ? props.commerceId : props.product?.commerce.id
  if (!user.value || !commerceId) return
  try {
    const { get } = useApi()
    const res = await get<{ enabled: boolean } & Partial<LoyaltyCard>>(`/catalog/loyalty/store/${commerceId}`)
    loyalty.value = res.enabled ? (res as LoyaltyCard & { enabled: true }) : null
  } catch {
    loyalty.value = null
  }
}

watch(() => props.modelValue, (open) => {
  if (open) {
    fetchMyKycStatus()
    loadLoyalty()
  }
})

const deliveryOptions: { value: 'HOME_DELIVERY' | 'PICKUP' | 'DIGITAL'; label: string; emoji: string }[] = [
  { value: 'HOME_DELIVERY', label: 'Domicilio', emoji: '🛵' },
  { value: 'PICKUP', label: 'Recoger', emoji: '🏪' },
  { value: 'DIGITAL', label: 'Digital', emoji: '💻' },
]

const defaultForm = () => ({
  quantity: 1,
  deliveryType: 'HOME_DELIVERY' as 'HOME_DELIVERY' | 'PICKUP' | 'DIGITAL',
  deliveryZone: '',
  address: '',
  city: '',
  buyerName: user.value ? `${user.value.firstName} ${user.value.lastName}`.trim() : '',
  buyerPhone: user.value?.phone ?? '',
  buyerEmail: user.value?.email ?? '',
  notes: '',
  pickupWindow: '' as PickupWindow | '',
  redeemLoyalty: false,
})

const form = ref(defaultForm())
const sending = ref(false)
const errorMsg = ref('')

// Reset when product changes
watch(() => props.product, () => {
  form.value = defaultForm()
  errorMsg.value = ''
})

// Pre-fill user data
watch(() => user.value, (u) => {
  if (u) {
    form.value.buyerName = `${u.firstName} ${u.lastName}`.trim()
    form.value.buyerEmail = u.email ?? ''
    form.value.buyerPhone = (u as any).phone ?? ''
  }
}, { immediate: true })

const cartMode = computed(() => !!props.lines)
const cartUnits = computed(() => cartCount(props.lines ?? []))
const headerTitle = computed(() =>
  cartMode.value ? 'Tu pedido' : (props.product?.name ?? ''),
)
const headerImage = computed(() =>
  cartMode.value ? (props.lines?.find(l => l.image)?.image ?? null) : (props.product?.image ?? null),
)

const totalEstimate = computed(() => {
  if (cartMode.value) return cartTotal(props.lines ?? [])
  if (!props.product) return 0
  return props.product.price * form.value.quantity
})

function addCurrentToCart() {
  if (!props.product) return
  emit('add-to-cart', props.product, form.value.quantity)
  emit('update:modelValue', false)
}

// Mismo cálculo que el backend (resolveCatalogDelivery): el servidor manda.
const zones = computed(() => props.delivery?.zones ?? [])
const freeDeliveryMinimum = computed(() => Number(props.delivery?.freeDeliveryMinimum ?? 0))
const freeDelivery = computed(() => freeDeliveryMinimum.value > 0 && totalEstimate.value >= freeDeliveryMinimum.value)
const visibleDeliveryOptions = computed(() =>
  deliveryOptions.filter(o => o.value !== 'PICKUP' || props.delivery?.pickupEnabled !== false),
)
const deliveryFee = computed<number | null>(() => {
  if (form.value.deliveryType !== 'HOME_DELIVERY' || !zones.value.length) return null
  const zone = zones.value.find(z => z.name === form.value.deliveryZone)
  if (!zone) return null
  return freeDelivery.value ? 0 : Number(zone.fee)
})
const grandTotal = computed(() => totalEstimate.value + (deliveryFee.value ?? 0))


// Guarda la selección actual y redirige a login — se retoma automáticamente
// al volver (ver checkoutResume.ts), sin perder lo que el visitante ya llenó.
function redirectToLoginAndResume() {
  if (cartMode.value) {
    // El carrito ya está guardado en el navegador; solo se conserva el formulario.
    if (!props.commerceId) return
    saveCheckoutDraft({ kind: 'catalog-cart', commerceId: props.commerceId, form: form.value })
  } else {
    if (!props.product) return
    saveCheckoutDraft({
      kind: 'catalog-order',
      productId: props.product.id,
      form: form.value,
    })
  }
  const currentPath = route.fullPath
  const target = currentPath.includes('?') ? `${currentPath}&intent=checkout` : `${currentPath}?intent=checkout`
  navigateTo(`/login?redirect=${encodeURIComponent(target)}`)
}

async function submit() {
  if (cartMode.value ? !props.lines?.length || !props.commerceId : !props.product) return
  errorMsg.value = ''

  if (!user.value) {
    redirectToLoginAndResume()
    return
  }

  if (form.value.deliveryType === 'HOME_DELIVERY' && zones.value.length && !form.value.deliveryZone) {
    errorMsg.value = 'Elige tu zona de entrega.'
    return
  }
  if (form.value.deliveryType === 'HOME_DELIVERY' && !form.value.address.trim()) {
    errorMsg.value = 'Indica una dirección o punto de referencia para la entrega.'
    return
  }

  sending.value = true
  try {
    const { post } = useApi()
    await post('/catalog/orders', {
      commerceId: cartMode.value ? props.commerceId : props.product!.commerce.id,
      items: cartMode.value
        ? cartToOrderItems(props.lines ?? [])
        : [{ productId: props.product!.id, quantity: form.value.quantity }],
      deliveryType: form.value.deliveryType,
      deliveryZone: form.value.deliveryType === 'HOME_DELIVERY' && form.value.deliveryZone ? form.value.deliveryZone : undefined,
      address: form.value.address || undefined,
      city: form.value.city || undefined,
      buyerName: form.value.buyerName,
      buyerPhone: form.value.buyerPhone,
      buyerEmail: form.value.buyerEmail || undefined,
      notes: form.value.notes || undefined,
      redeemLoyalty: loyalty.value?.canRedeem && form.value.redeemLoyalty ? true : undefined,
      pickupWindow: pickupWindowFor(form.value.deliveryType, form.value.pickupWindow),
    })
    emit('update:modelValue', false)
    emit('success')
    form.value = defaultForm()
  } catch (e: any) {
    // Un producto del pedido ya no se vende: se quita del carrito para que el
    // comprador pueda confirmar el resto sin adivinar cuál era.
    const goneId = e?.code === 'PRODUCT_UNAVAILABLE' ? e?.body?.productId : null
    const gone = goneId && cartMode.value ? props.lines?.find(l => l.productId === goneId) : null
    if (gone) {
      emit('remove-line', gone.productId)
      errorMsg.value = `«${gone.name}» ya no está disponible y se quitó de tu pedido. Revísalo y confirma de nuevo.`
    } else {
      errorMsg.value = e?.message ?? 'No se pudo enviar el pedido. Intenta de nuevo.'
    }
  } finally {
    sending.value = false
  }
}

// Llamado por la página anfitriona (loja/[slug].vue) cuando detecta un
// draft de checkout pendiente tras volver de /login — rellena el formulario
// pero deja que el usuario confirme el envío con un click, en vez de
// auto-enviar (evita un pedido duplicado por doble submit accidental).
function applyDraftForm(draftForm: Record<string, unknown>) {
  form.value = { ...form.value, ...draftForm } as typeof form.value
}

defineExpose({ applyDraftForm })
</script>
