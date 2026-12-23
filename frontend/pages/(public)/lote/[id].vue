<template>
  <NuxtLayout :name="layout">
    <div class="max-w-xl mx-auto px-4 py-6">
      <div v-if="loading" class="card-premium p-6 animate-pulse space-y-3">
        <div class="h-6 bg-gray-200 rounded w-2/3" />
        <div class="h-24 bg-gray-200 rounded" />
      </div>

      <div v-else-if="!lot" class="card-premium p-10 text-center">
        <div class="text-5xl mb-3">🐟</div>
        <h2 class="text-xl font-bold text-gray-800 mb-1">Este lote ya no está disponible</h2>
        <p class="text-gray-500 text-sm">Se cerró, se canceló o el enlace no es correcto. Pregúntale a quien te lo envió si hay otro.</p>
      </div>

      <article v-else class="card-premium p-6 space-y-5">
        <header>
          <p class="text-xs font-semibold text-gray-400 uppercase">Lote de {{ lot.organizerName }}</p>
          <h1 class="text-xl font-bold text-gray-900 mt-0.5">{{ lot.title }}</h1>
          <p class="text-sm text-gray-500">Desde {{ lot.origin }}</p>
          <p v-if="lot.description" class="text-sm text-gray-600 mt-2 whitespace-pre-line">{{ lot.description }}</p>
        </header>

        <div>
          <div class="flex justify-between text-xs text-gray-600 mb-1">
            <span>{{ formatKg(lot.reservedKg) }} reservados de {{ formatKg(lot.minKg) }} mínimos</span>
            <span>{{ minProgressPct(lot.reservedKg, lot.minKg) }} %</span>
          </div>
          <div class="h-2 rounded-full bg-gray-100 overflow-hidden">
            <div class="h-full bg-green-500" :style="{ width: minProgressPct(lot.reservedKg, lot.minKg) + '%' }" />
          </div>
          <p class="mt-1 text-xs text-gray-500">Si no se junta el mínimo, el viaje no sale y no pagas nada.</p>
        </div>

        <dl class="grid grid-cols-2 gap-2 text-xs text-gray-600">
          <div><dt class="text-gray-400">Reserva hasta</dt><dd class="font-medium">{{ shortDate(lot.cutoffAt) }} ({{ cutoffCountdown(lot.cutoffAt) }})</dd></div>
          <div><dt class="text-gray-400">Entrega estimada</dt><dd class="font-medium">{{ shortDate(lot.deliveryAt) }}</dd></div>
          <div v-if="lot.pickupPoint"><dt class="text-gray-400">Retiro</dt><dd class="font-medium">{{ lot.pickupPoint }}</dd></div>
          <div v-if="lot.depositPct > 0"><dt class="text-gray-400">Adelanto</dt><dd class="font-medium">{{ lot.depositPct }} % directo al organizador</dd></div>
        </dl>
        <p v-if="lot.requiresColdChain" class="text-xs text-sky-700 bg-sky-50 rounded-lg px-2 py-1">
          Viaja en cadena de frío (máx. {{ lot.maxTempC }} °C) y se registra la temperatura.
        </p>

        <div v-if="myToken" class="rounded-xl bg-green-50 text-green-800 p-4 text-sm">
          Ya reservaste en este lote desde este teléfono.
          <NuxtLink :to="`/reserva/${myToken}`" class="font-semibold underline">Ver mi reserva</NuxtLink>
        </div>

        <form v-else-if="lot.open" class="space-y-3" @submit.prevent="submit">
          <div v-for="p in lot.products" :key="p.id" class="rounded-xl border border-gray-200 p-3">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <p class="font-medium text-gray-900 truncate">{{ p.name }}</p>
                <p class="text-xs text-gray-500">{{ PRESENTATION_LABEL[p.presentation as Presentation] }} · mínimo {{ formatKg(p.minOrderKg) }}</p>
              </div>
              <p class="font-bold text-gray-900 whitespace-nowrap">{{ money(p.pricePerKg, p.currencyCode) }}/kg</p>
            </div>
            <input v-model="kg[p.id]" inputmode="decimal" class="input-field mt-2" :aria-label="`Kilos de ${p.name}`" placeholder="Kilos que quieres (vacío = ninguno)">
          </div>

          <div class="grid sm:grid-cols-2 gap-3">
            <label class="text-xs font-semibold text-gray-600">
              <span class="block mb-1">Tu nombre</span>
              <input v-model="name" class="input-field" maxlength="80" autocomplete="name" placeholder="Ej. Luis Pérez">
            </label>
            <label class="text-xs font-semibold text-gray-600">
              <span class="block mb-1">Tu WhatsApp</span>
              <input v-model="phone" class="input-field" inputmode="tel" autocomplete="tel" maxlength="25" placeholder="0414 123 4567">
            </label>
          </div>
          <input v-model="notes" class="input-field" maxlength="300" placeholder="Nota para el organizador (opcional)">

          <div class="rounded-xl bg-gray-50 p-3 text-sm space-y-1">
            <p class="flex justify-between"><span class="text-gray-500">Total</span><strong>{{ money(total, currency) }}</strong></p>
            <p v-if="lot.depositPct > 0" class="flex justify-between">
              <span class="text-gray-500">Adelanto ({{ lot.depositPct }} %)</span><strong>{{ money(deposit, currency) }}</strong>
            </p>
          </div>
          <p class="text-xs text-gray-500">
            Reservar no cobra nada aquí. El adelanto y el saldo se pagan directo al organizador (Pago Móvil o transferencia);
            él te escribirá por WhatsApp con tu número.
          </p>
          <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
          <button type="submit" class="btn-primary w-full" :disabled="!canSubmit || saving">{{ saving ? 'Reservando…' : 'Confirmar reserva' }}</button>
        </form>

        <p v-else class="rounded-xl bg-gray-100 text-gray-700 p-4 text-sm">Las reservas de este lote ya cerraron.</p>
      </article>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
definePageMeta({ layout: false })

import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { cutoffCountdown, depositOf, formatKg, linesTotal, minProgressPct, PRESENTATION_LABEL, type Presentation } from '~/utils/preorderLots'
import { parseNum } from '~/utils/tradeCalc'
import { money } from '~/utils/lotMoney'
import { readGuestOrders, saveGuestOrder } from '~/utils/lotShare'

interface PublicLot {
  id: string; title: string; description: string | null; origin: string; pickupPoint: string | null
  cutoffAt: string; deliveryAt: string; minKg: number; maxKg: number | null; reservedKg: number
  depositPct: number; requiresColdChain: boolean; maxTempC: number | null; open: boolean; organizerName: string
  products: { id: string; name: string; presentation: string; pricePerKg: number; currencyCode: string; minOrderKg: number }[]
}

const route = useRoute()
const { get, post } = useApi()
const { isAuthenticated } = useAuth()
const layout = computed(() => (isAuthenticated.value ? 'default' : 'public'))
const lotId = computed(() => encodeURIComponent(String(route.params.id)))

const lot = ref<PublicLot | null>(null)
const loading = ref(true)
const myToken = ref<string | null>(null)
const kg = reactive<Record<string, string>>({})
const name = ref('')
const phone = ref('')
const notes = ref('')
const saving = ref(false)
const error = ref<string | null>(null)

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('es-VE', { day: 'numeric', month: 'long' })

const items = computed(() => {
  const out: { productId: string; kg: number; unitPrice: number }[] = []
  for (const p of lot.value?.products ?? []) {
    const n = parseNum(kg[p.id] ?? '')
    if (n !== null && Number.isFinite(n) && n > 0) out.push({ productId: p.id, kg: n, unitPrice: p.pricePerKg })
  }
  return out
})
const currency = computed(() => lot.value?.products[0]?.currencyCode ?? 'USD')
const total = computed(() => linesTotal(items.value))
const deposit = computed(() => depositOf(total.value, lot.value?.depositPct ?? 0))
const canSubmit = computed(() => items.value.length > 0 && name.value.trim().length >= 2 && phone.value.replace(/\D/g, '').length >= 7)

async function submit() {
  if (!canSubmit.value || saving.value || !lot.value) return
  saving.value = true
  error.value = null
  try {
    const res = await post<{ token: string }>(`/public/lots/${lotId.value}/reserve`, {
      name: name.value.trim(),
      phone: phone.value.trim(),
      notes: notes.value.trim() || undefined,
      items: items.value.map(i => ({ productId: i.productId, kg: i.kg })),
    })
    saveGuestOrder(window.localStorage, lot.value.id, res.token)
    await navigateTo(`/reserva/${res.token}`)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo hacer la reserva')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  try {
    lot.value = await get<PublicLot>(`/public/lots/${lotId.value}`)
    myToken.value = readGuestOrders(window.localStorage)[lot.value.id] ?? null
  } catch {
    lot.value = null
  } finally {
    loading.value = false
  }
})

useHead({ title: () => (lot.value ? `${lot.value.title} · WorkPlace` : 'Lote · WorkPlace'), meta: [{ name: 'robots', content: 'noindex' }] })
</script>
