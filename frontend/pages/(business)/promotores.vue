<template>
  <div>
    <PageHeader
      title="Ayuda de promotores"
      description="Quién te ayuda con tu negocio y qué ha cambiado. Tú decides: puedes quitarles el acceso o deshacer un cambio cuando quieras."
      :icon="UserGroupIcon"
    />

    <div v-if="loading" class="text-center text-gray-400 py-16">Cargando…</div>

    <template v-else>
      <!-- Quién registró el comercio (dato histórico, no depende del acceso actual) -->
      <div v-if="registered.length" class="card-premium p-6 mb-8 !transform-none">
        <h3 class="text-lg font-bold text-gray-900 mb-1">Quién registró tu negocio</h3>
        <p class="text-sm text-gray-500 mb-3">Estas personas dieron de alta tu comercio en Workplace. Si tienes dudas sobre cómo quedó, pregúntales a ellas.</p>
        <ul class="divide-y divide-gray-100">
          <li v-for="r in registered" :key="r.commerceId" class="py-3">
            <p class="font-semibold text-gray-900">{{ r.commerceName }}</p>
            <p class="text-xs text-gray-500">Registrado por {{ r.promoterName }} · {{ r.locality }} · {{ formatDay(r.registeredAt) }}</p>
          </li>
        </ul>
      </div>

      <!-- Autorizaciones -->
      <div class="card-premium p-6 mb-8 !transform-none">
        <h3 class="text-lg font-bold text-gray-900 mb-4">Autorizaciones</h3>
        <p v-if="!links.length" class="text-gray-400 text-center py-6">Ningún promotor ha pedido ayudarte con tu negocio.</p>
        <ul class="divide-y divide-gray-100">
          <li v-for="l in links" :key="l.id" class="py-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div class="min-w-0 flex-1">
              <p class="font-semibold text-gray-900">{{ l.promoterName }} <span class="font-normal text-gray-500">· {{ l.locality }}</span></p>
              <p class="text-xs text-gray-500">
                {{ l.commerceName }}
                <template v-if="l.status === 'ACTIVE'"> · {{ linkExpiryLabel(l.expiresAt) }}</template>
              </p>
              <p v-if="l.status === 'PENDING'" class="text-xs text-amber-700 mt-1">
                Pide ayudarte. Acepta solo si lo conoces y confías en él.
              </p>
            </div>
            <span class="self-start px-3 py-1 rounded-full text-xs font-bold" :class="linkStatusInfo(l.status).tone">
              {{ l.status === 'PENDING' ? 'Espera tu respuesta' : linkStatusInfo(l.status).label }}
            </span>
            <div class="flex gap-3">
              <button v-if="l.status === 'PENDING'" class="btn-primary !py-2 !px-4" :disabled="busy" @click="accept(l)">Aceptar</button>
              <button v-if="l.status === 'PENDING' || l.status === 'ACTIVE'" class="text-sm font-semibold text-red-600 hover:underline" :disabled="busy" @click="askRevoke(l)">
                {{ l.status === 'ACTIVE' ? 'Quitar acceso' : 'Rechazar' }}
              </button>
            </div>
          </li>
        </ul>
      </div>

      <!-- Línea de tiempo -->
      <div class="card-premium p-6 !transform-none">
        <h3 class="text-lg font-bold text-gray-900 mb-1">Cambios hechos por promotores</h3>
        <p class="text-sm text-gray-500 mb-4">Si algo no te cuadra, puedes deshacerlo. Si el producto ya cambió después (por ventas o ediciones tuyas), no se toca.</p>
        <p v-if="!activity.length" class="text-gray-400 text-center py-6">Todavía no hay cambios.</p>
        <ul class="divide-y divide-gray-100">
          <li v-for="a in activity" :key="a.id" class="py-3 flex flex-col sm:flex-row sm:items-center gap-2">
            <div class="min-w-0 flex-1">
              <p class="text-sm font-semibold text-gray-900">{{ a.summary }}</p>
              <p class="text-xs text-gray-500">
                {{ a.promoterName }} · {{ formatWhen(a.at) }}
                <template v-if="detail(a)"> · {{ detail(a) }}</template>
              </p>
            </div>
            <span v-if="activityState(a) === 'reverted'" class="text-xs font-bold text-gray-500">Deshecho</span>
            <button v-else-if="activityState(a) === 'revertible'" class="text-sm font-semibold text-red-600 hover:underline whitespace-nowrap" :disabled="busy" @click="askRevert(a)">
              Deshacer
            </button>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { onMounted, ref } from 'vue'
import { UserGroupIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { useApi } from '~/composables/core/useApi'
import { useToast } from '~/composables/ui/useToast'
import { useConfirm } from '~/composables/ui/useConfirm'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { activityState, linkExpiryLabel, linkStatusInfo, type LinkStatus } from '~/utils/promoter'

interface OwnerLink {
  id: string
  status: LinkStatus
  commerceName: string
  promoterName: string
  locality: string
  expiresAt: string | null
}
interface RegisteredBy {
  commerceId: string
  commerceName: string
  registeredAt: string
  promoterName: string
  locality: string
}
interface Snap { name?: string; price?: number | string; stock?: number; status?: string }
interface Activity {
  id: string
  at: string
  summary: string
  promoterName: string
  before: Snap | null
  after: Snap | null
  reverted: boolean
  revertible: boolean
}

const { get, post, del } = useApi()
const toast = useToast()
const { confirm } = useConfirm()

const loading = ref(true)
const busy = ref(false)
const links = ref<OwnerLink[]>([])
const activity = ref<Activity[]>([])
const registered = ref<RegisteredBy[]>([])

const formatDay = (iso: string) => new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// "precio 2.5 → 3", "existencias 10 → 30": lo justo para reconocer el cambio.
function detail(a: Activity): string {
  const b = a.before
  const n = a.after
  if (!n) return ''
  if (!b) return n.price !== undefined ? `precio ${n.price}, existencias ${n.stock}` : ''
  const parts: string[] = []
  if (b.price !== undefined && Number(b.price) !== Number(n.price)) parts.push(`precio ${Number(b.price)} → ${Number(n.price)}`)
  if (b.stock !== n.stock) parts.push(`existencias ${b.stock} → ${n.stock}`)
  if (b.status !== n.status) parts.push(`estado ${b.status} → ${n.status}`)
  if (b.name !== n.name) parts.push(`nombre "${b.name}" → "${n.name}"`)
  return parts.join(', ')
}

async function load() {
  try {
    const [l, a, r] = await Promise.all([
      get<OwnerLink[]>('/promoters/mine'),
      get<Activity[]>('/promoters/mine/activity'),
      get<RegisteredBy[]>('/promoters/mine/registered-by'),
    ])
    registered.value = r
    links.value = l.filter((x) => x.status === 'PENDING' || x.status === 'ACTIVE')
    activity.value = a
  } catch (err) {
    toast.error('No pudimos cargar la información', getApiErrorMessage(err, 'Inténtalo de nuevo'))
  } finally {
    loading.value = false
  }
}

async function accept(l: OwnerLink) {
  if (busy.value) return
  busy.value = true
  try {
    await post(`/promoters/mine/${l.id}/accept`, {})
    toast.success('Autorización aceptada', `${l.promoterName} ya puede ayudarte con ${l.commerceName}.`)
  } catch (err) {
    toast.error('No pudimos aceptar', getApiErrorMessage(err, 'Inténtalo de nuevo'))
  } finally {
    busy.value = false
    await load()
  }
}

function askRevoke(l: OwnerLink) {
  confirm({
    title: l.status === 'ACTIVE' ? 'Quitar el acceso a este promotor' : 'Rechazar la solicitud',
    message:
      l.status === 'ACTIVE'
        ? `${l.promoterName} ya no podrá cambiar nada en ${l.commerceName}. Lo ya hecho se queda, y puedes deshacerlo abajo.`
        : `${l.promoterName} no recibirá acceso a ${l.commerceName}.`,
    confirmText: l.status === 'ACTIVE' ? 'Quitar acceso' : 'Rechazar',
    cancelText: 'Volver',
    variant: 'danger',
    onConfirm: async () => {
      try {
        await del(`/promoters/links/${l.id}`, {})
        await load()
      } catch (err) {
        return getApiErrorMessage(err, 'No pudimos quitar el acceso')
      }
    },
  })
}

function askRevert(a: Activity) {
  confirm({
    title: 'Deshacer este cambio',
    message: `${a.summary}. Volverá a como estaba antes.`,
    confirmText: 'Deshacer',
    cancelText: 'Volver',
    variant: 'warning',
    onConfirm: async () => {
      try {
        await post(`/promoters/mine/activity/${a.id}/revert`, {})
        toast.success('Cambio deshecho')
        await load()
      } catch (err) {
        return getApiErrorMessage(err, 'No pudimos deshacer el cambio')
      }
    },
  })
}

onMounted(load)
</script>
