<template>
  <div class="p-6 max-w-6xl mx-auto space-y-4">
    <PageHeader
      title="Lotes"
      description="Reserva kilos de lo que se trae de otros lugares (pescado, mariscos, mercado) y paga directo al organizador cuando se junta el mínimo."
      :icon="TruckIcon"
      :breadcrumb="[{ label: 'Mi actividad' }]"
    >
      <template v-if="canOrganize" #actions>
        <HeaderActionButton variant="primary" :icon="PlusIcon" @click="showForm = true">Nuevo lote</HeaderActionButton>
      </template>
    </PageHeader>

    <SectionTabs v-model="tab" :tabs="tabs" label="Lotes" />

    <p v-if="error" class="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{{ error }}</p>
    <div v-if="loading && !hasData" class="space-y-3">
      <div v-for="i in 3" :key="i" class="skeleton h-40 rounded-xl" />
    </div>

    <!-- Lotes abiertos -->
    <template v-else-if="tab === 'open'">
      <div v-if="!open.length" class="card p-10 text-center">
        <TruckIcon class="h-12 w-12 text-gray-300 mx-auto mb-3" />
        <p class="font-medium text-gray-800">No hay lotes abiertos por ahora</p>
        <p class="text-sm text-gray-500 mt-1">Cuando alguien publique uno, lo verás aquí con su fecha de corte y el precio por kilo.</p>
      </div>
      <div v-else class="grid gap-4 md:grid-cols-2">
        <LotCard v-for="lot in open" :key="lot.id" :lot="lot" reservable @reserve="startReserve" />
      </div>
    </template>

    <!-- Mis reservas -->
    <template v-else-if="tab === 'orders'">
      <p v-if="!myOrders.length" class="card p-10 text-center text-sm text-gray-500">Todavía no has reservado en ningún lote.</p>
      <div v-else class="grid gap-4 md:grid-cols-2">
        <MyOrderCard v-for="o in myOrders" :key="o.id" :order="o" @cancel="cancelReservation" @claim="startClaim" />
      </div>
    </template>

    <!-- Organizar -->
    <template v-else>
      <div v-if="!mine.length" class="card p-10 text-center">
        <p class="font-medium text-gray-800">Aún no has publicado lotes</p>
        <p class="text-sm text-gray-500 mt-1">Calcula primero cuántos kilos necesitas para que el viaje valga la pena.</p>
        <div class="mt-4 flex justify-center gap-3">
          <NuxtLink to="/calculators?tab=trip" class="btn-secondary text-sm">Calcular mi viaje</NuxtLink>
          <button class="btn-primary text-sm" @click="showForm = true">Publicar un lote</button>
        </div>
      </div>
      <div v-else class="grid gap-4 lg:grid-cols-2">
        <LotManagePanel v-for="lot in mine" :key="lot.id" :lot="lot" @changed="loadMine" />
      </div>
    </template>

    <LotReserveModal :is-open="showReserve" :lot="selectedLot" @close="showReserve = false" @reserved="afterReserve" />
    <LotClaimModal :is-open="showClaim" :order-id="claimOrderId" @close="showClaim = false" @sent="loadMyOrders" />
    <LotFormModal :is-open="showForm" @close="showForm = false" @created="afterCreate" />
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PlusIcon, TruckIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import HeaderActionButton from '~/components/ui/HeaderActionButton.vue'
import SectionTabs, { type SectionTab } from '~/components/ui/SectionTabs.vue'
import LotCard from '~/components/lots/LotCard.vue'
import MyOrderCard from '~/components/lots/MyOrderCard.vue'
import LotManagePanel from '~/components/lots/LotManagePanel.vue'
import LotReserveModal from '~/components/lots/LotReserveModal.vue'
import LotClaimModal from '~/components/lots/LotClaimModal.vue'
import LotFormModal from '~/components/lots/LotFormModal.vue'
import { usePreorderLots, type Lot, type MyOrder } from '~/composables/commerce/usePreorderLots'
import { useProfileContext } from '~/composables/users/useProfileContext'
import { useConfirm } from '~/composables/ui/useConfirm'
import { useToast } from '~/composables/ui/useToast'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'

type TabId = 'open' | 'orders' | 'manage'

const { open, mine, myOrders, loading, error, loadOpen, loadMine, loadMyOrders, getLot, cancelOrder } = usePreorderLots()
const { hasCapability } = useProfileContext()
const { confirm } = useConfirm()
const toast = useToast()
const route = useRoute()
const router = useRouter()

// Organizar exige comercio; la API lo valida también (aquí solo se oculta).
const canOrganize = computed(() => hasCapability('HAS_COMMERCE'))
const tabs = computed<SectionTab[]>(() => {
  const t: SectionTab[] = [
    { id: 'open', label: 'Abiertos' },
    { id: 'orders', label: 'Mis reservas' },
  ]
  if (canOrganize.value) t.push({ id: 'manage', label: 'Mis lotes' })
  return t
})

const initial = String(route.query.tab ?? '')
const tab = ref<TabId>((['open', 'orders', 'manage'] as string[]).includes(initial) ? (initial as TabId) : 'open')
watch(tab, id => router.replace({ query: { ...route.query, tab: id } }))

const hasData = computed(() => open.value.length || myOrders.value.length || mine.value.length)

const showReserve = ref(false)
const showClaim = ref(false)
const showForm = ref(false)
const selectedLot = ref<Lot | null>(null)
const claimOrderId = ref<string | null>(null)

function load(id: TabId) {
  if (id === 'open') return loadOpen()
  if (id === 'orders') return loadMyOrders()
  return canOrganize.value ? loadMine() : undefined
}
watch(tab, load)
onMounted(() => {
  // Un enlace con ?tab=manage sin comercio vuelve a la lista abierta.
  if (tab.value === 'manage' && !canOrganize.value) tab.value = 'open'
  else load(tab.value)
})

// El detalle trae mi pedido (kilos ya reservados) para precargar el formulario.
async function startReserve(lot: Lot) {
  try {
    selectedLot.value = await getLot(lot.id)
  } catch {
    selectedLot.value = lot
  }
  showReserve.value = true
}

async function afterReserve() {
  toast.success('Reserva guardada', 'El organizador te avisará cuándo y cómo pagar.')
  await loadOpen()
}

async function afterCreate() {
  toast.success('Lote publicado')
  tab.value = 'manage'
  await loadMine()
}

function startClaim(order: MyOrder) {
  claimOrderId.value = order.id
  showClaim.value = true
}

async function cancelReservation(order: MyOrder) {
  await confirm({
    title: 'Cancelar tu reserva',
    message: `Se libera tu cupo en "${order.lot.title}". Si ya pagaste un adelanto, arréglalo directo con el organizador.`,
    confirmText: 'Cancelar reserva',
    variant: 'danger',
    onConfirm: async () => {
      try {
        await cancelOrder(order.id)
        await loadMyOrders()
      } catch (e) {
        return getApiErrorMessage(e, 'No se pudo cancelar la reserva')
      }
    },
  })
}
</script>
