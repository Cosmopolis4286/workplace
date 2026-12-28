<template>
  <NuxtLayout :name="layout">
    <div class="max-w-xl mx-auto px-4 py-6">
      <div v-if="loading" class="card-premium p-6 animate-pulse space-y-3">
        <div class="h-6 bg-gray-200 rounded w-2/3" />
        <div class="h-24 bg-gray-200 rounded" />
      </div>

      <div v-else-if="!data" class="card-premium p-10 text-center">
        <div class="text-5xl mb-3">🧾</div>
        <h2 class="text-xl font-bold text-gray-800 mb-1">Reserva no encontrada</h2>
        <p class="text-gray-500 text-sm">El enlace no es correcto. Busca el que te dimos al reservar o escríbele al organizador.</p>
      </div>

      <article v-else class="card-premium p-6 space-y-5">
        <header class="flex items-start justify-between gap-3">
          <div>
            <p class="text-xs font-semibold text-gray-400 uppercase">Tu reserva</p>
            <h1 class="text-xl font-bold text-gray-900 mt-0.5">{{ data.lot.title }}</h1>
            <p class="text-sm text-gray-500">Organiza {{ data.lot.organizerName }}</p>
          </div>
          <span class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusTone(data.order.status)">{{ ORDER_STATUS_LABEL[data.order.status] }}</span>
        </header>

        <p v-if="data.lot.status === 'CANCELLED'" class="rounded-xl bg-red-50 text-red-800 p-3 text-sm">
          El organizador canceló este lote.<span v-if="data.lot.cancelReason"> Motivo: {{ data.lot.cancelReason }}</span>
        </p>
        <p v-else class="rounded-xl bg-gray-50 text-gray-700 p-3 text-sm">{{ lotStatusText }}</p>

        <ul class="text-sm divide-y divide-gray-100">
          <li v-for="i in data.order.items" :key="i.id" class="flex justify-between py-1.5">
            <span class="text-gray-700">{{ i.name }} · {{ formatKg(i.finalKg ?? i.requestedKg) }}<span v-if="i.finalKg !== null && i.finalKg !== i.requestedKg" class="text-xs text-amber-700"> (pediste {{ formatKg(i.requestedKg) }})</span></span>
            <strong>{{ money(roundMoney((i.finalKg ?? i.requestedKg) * i.unitPrice), i.currencyCode) }}</strong>
          </li>
        </ul>
        <div class="rounded-xl bg-gray-50 p-3 text-sm space-y-1">
          <p class="flex justify-between"><span class="text-gray-500">Total</span><strong>{{ money(data.order.total, currency) }}</strong></p>
          <p v-if="data.lot.depositPct > 0" class="flex justify-between">
            <span class="text-gray-500">Adelanto ({{ data.lot.depositPct }} %)</span>
            <strong>{{ money(data.order.depositDue, currency) }} <span v-if="data.order.depositConfirmed" class="text-green-700 font-medium">· recibido</span></strong>
          </p>
        </div>

        <dl class="grid grid-cols-2 gap-2 text-xs text-gray-600">
          <div><dt class="text-gray-400">Entrega estimada</dt><dd class="font-medium">{{ shortDate(data.lot.deliveryAt) }}</dd></div>
          <div v-if="data.lot.pickupPoint"><dt class="text-gray-400">Retiro</dt><dd class="font-medium">{{ data.lot.pickupPoint }}</dd></div>
        </dl>

        <div v-if="data.order.status !== 'CANCELLED' && data.lot.status !== 'CANCELLED'" class="space-y-2">
          <a :href="organizerWhatsapp" target="_blank" rel="noopener" class="btn-primary w-full text-center block">
            Escribirle al organizador por WhatsApp
          </a>
          <p v-if="!data.lot.organizerPhone" class="text-xs text-gray-500">El organizador te escribirá por WhatsApp al número que dejaste.</p>
        </div>

        <div class="border-t border-gray-100 pt-3 space-y-2">
          <p class="text-xs text-gray-500">Guarda este enlace: es la única forma de ver o cancelar tu reserva.</p>
          <button class="btn-secondary text-sm" @click="copyLink">{{ copied ? 'Copiado' : 'Copiar enlace de mi reserva' }}</button>
          <button v-if="data.lot.canCancel" class="text-sm font-semibold text-red-600 hover:underline px-2" @click="cancel">Cancelar mi reserva</button>
        </div>
      </article>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
definePageMeta({ layout: false })

import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { useConfirm } from '~/composables/ui/useConfirm'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { formatKg, ORDER_STATUS_LABEL, statusTone, type LotStatus, type LotOrderStatus } from '~/utils/preorderLots'
import { money } from '~/utils/lotMoney'
import { guestOrderUrl, guestToOrganizerText, whatsappTo } from '~/utils/lotShare'

interface GuestOrderView {
  order: {
    id: string; status: LotOrderStatus; guestName: string | null; notes: string | null; depositConfirmed: boolean; total: number; depositDue: number
    items: { id: string; name: string; currencyCode: string; requestedKg: number; finalKg: number | null; unitPrice: number }[]
  }
  lot: {
    id: string; title: string; status: LotStatus; cancelReason: string | null; pickupPoint: string | null; deliveryAt: string
    cutoffAt: string; depositPct: number; organizerName: string; organizerPhone: string | null; canCancel: boolean
  }
}

const route = useRoute()
const { get, post } = useApi()
const { isAuthenticated } = useAuth()
const { confirm } = useConfirm()
const layout = computed(() => (isAuthenticated.value ? 'default' : 'public'))
const token = computed(() => encodeURIComponent(String(route.params.token)))

const data = ref<GuestOrderView | null>(null)
const loading = ref(true)
const copied = ref(false)

const currency = computed(() => data.value?.order.items[0]?.currencyCode ?? 'USD')
const roundMoney = (n: number) => Math.round(n * 100) / 100
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('es-VE', { day: 'numeric', month: 'long' })
const organizerWhatsapp = computed(() =>
  data.value ? whatsappTo(data.value.lot.organizerPhone, guestToOrganizerText(data.value.lot.title, data.value.order.guestName ?? '')) : '#',
)
const lotStatusText = computed(() => {
  switch (data.value?.lot.status) {
    case 'OPEN': return `El lote sigue abierto hasta el ${shortDate(data.value.lot.cutoffAt)}. Si no se junta el mínimo, el viaje no sale y no pagas nada.`
    case 'CONFIRMED': return 'Se juntó el mínimo: el viaje está confirmado.'
    case 'IN_TRANSIT': return 'El lote va en camino.'
    case 'ARRIVED': return 'El lote ya llegó. El organizador coordina la entrega.'
    case 'DELIVERED': return 'Lote entregado.'
    default: return ''
  }
})

async function load() {
  try {
    data.value = await get<GuestOrderView>(`/public/lots/orders/${token.value}`)
  } catch {
    data.value = null
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(guestOrderUrl(window.location.origin, String(route.params.token)))
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch { /* sin permiso: el enlace queda en la barra del navegador */ }
}

async function cancel() {
  await confirm({
    title: 'Cancelar tu reserva',
    message: 'Se libera tu cupo en el lote. Si ya pagaste un adelanto, arréglalo directo con el organizador.',
    confirmText: 'Cancelar reserva',
    variant: 'danger',
    onConfirm: async () => {
      try {
        await post(`/public/lots/orders/${token.value}/cancel`, {})
      } catch (e) {
        return getApiErrorMessage(e, 'No se pudo cancelar la reserva')
      }
      await load()
    },
  })
}

onMounted(async () => {
  await load()
  loading.value = false
})

useHead({ title: 'Mi reserva · WorkPlace', meta: [{ name: 'robots', content: 'noindex' }] })
</script>
