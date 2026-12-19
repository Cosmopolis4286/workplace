<template>
  <div class="p-6 max-w-6xl mx-auto space-y-6">
    <PageHeader
      title="Promotores"
      description="Quién ayuda a los negocios del piloto, qué ha hecho y dónde conviene mirar. Suspender a un promotor le quita el acceso a todo al instante."
      :icon="UserGroupIcon"
      :breadcrumb="[{ label: 'Personas' }]"
    />

    <!-- Estado del SMS de consentimiento -->
    <section
      v-if="sms"
      class="rounded-2xl border p-4 space-y-2"
      :class="sms.configured ? 'border-green-200 bg-green-50' : 'border-amber-200 bg-amber-50'"
    >
      <p class="text-sm font-bold" :class="sms.configured ? 'text-green-900' : 'text-amber-900'">
        {{ sms.configured ? 'El SMS de consentimiento está activo' : 'El SMS de consentimiento no está activo' }}
      </p>
      <p class="text-xs" :class="sms.configured ? 'text-green-800' : 'text-amber-800'">
        <template v-if="sms.configured">
          Antes de salir a campo manda una prueba a tu teléfono: confirmar que llega es lo único que demuestra que la entrega funciona.
        </template>
        <template v-else>
          Los dueños solo podrán autorizar aceptando dentro de la app. Pide activar el proveedor (variables <code>MESSANGI_*</code>) antes de trabajar con negocios sin cuenta.
        </template>
      </p>
      <button v-if="sms.configured" type="button" class="text-sm font-semibold text-green-900 underline" :disabled="testingSms" @click="sendSmsTest">
        {{ testingSms ? 'Enviando…' : 'Enviar SMS de prueba a mi teléfono' }}
      </button>
    </section>

    <!-- Designar -->
    <form class="bg-white rounded-2xl border border-gray-200 p-5 space-y-3" @submit.prevent="appoint">
      <h3 class="text-sm font-bold text-gray-900">Designar un promotor</h3>
      <p class="text-xs text-gray-500">La persona debe tener una cuenta. No abre ningún módulo: solo puede ayudar a negocios que la autoricen.</p>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input v-model="form.email" type="email" class="input-field" placeholder="Correo de la persona" required>
        <input v-model="form.locality" class="input-field" placeholder="Localidad, p. ej. El Triunfo" maxlength="80" required>
        <input v-model="form.notes" class="input-field" placeholder="Nota (opcional)" maxlength="300">
      </div>
      <button class="btn-primary !py-2 !px-5" :disabled="saving">Designar</button>
    </form>

    <p v-if="error" class="text-sm text-red-600">{{ error }}</p>

    <!-- Promotores -->
    <div class="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
      <div v-if="loading" class="p-6 text-sm text-gray-400">Cargando…</div>
      <p v-else-if="!promoters.length" class="p-8 text-center text-sm text-gray-500">Todavía no hay promotores.</p>
      <div v-for="p in promoters" :key="p.id" class="px-5 py-4 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="text-sm font-bold text-gray-900 truncate">{{ p.user.firstName }} {{ p.user.lastName }} · {{ p.locality }}</p>
            <p class="text-xs text-gray-500 truncate">{{ p.user.email }}</p>
          </div>
          <div class="flex items-center gap-3">
            <span class="px-3 py-1 rounded-full text-xs font-bold" :class="p.status === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'">
              {{ p.status === 'ACTIVE' ? 'Activo' : 'Suspendido' }}
            </span>
            <button class="text-sm font-semibold hover:underline" :class="p.status === 'ACTIVE' ? 'text-red-600' : 'text-green-700'" :disabled="saving" @click="askStatus(p)">
              {{ p.status === 'ACTIVE' ? 'Suspender' : 'Reactivar' }}
            </button>
            <button class="text-sm font-semibold text-gray-600 hover:underline" @click="filterPromoter = filterPromoter === p.id ? '' : p.id; page = 1; loadActivity()">
              {{ filterPromoter === p.id ? 'Quitar filtro' : 'Ver actividad' }}
            </button>
          </div>
        </div>
        <p class="text-xs text-gray-500">
          {{ p.stats.commercesCreated }} negocio{{ p.stats.commercesCreated === 1 ? '' : 's' }} creado{{ p.stats.commercesCreated === 1 ? '' : 's' }}
          · {{ p.stats.activeLinks }} autorizado{{ p.stats.activeLinks === 1 ? '' : 's' }}
          · {{ p.stats.pendingLinks }} pendiente{{ p.stats.pendingLinks === 1 ? '' : 's' }}
          · {{ p.stats.actionsLast30d }} cambios en 30 días
        </p>
        <ul v-if="p.alerts.length" class="flex flex-wrap gap-2">
          <li v-for="a in p.alerts" :key="a.code" class="px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold" :title="alertHint(a.code)">
            ⚠ {{ a.label }}
          </li>
        </ul>
      </div>
    </div>

    <!-- Actividad -->
    <div class="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
      <div class="flex flex-wrap items-center gap-3">
        <h3 class="text-sm font-bold text-gray-900 mr-auto">Actividad</h3>
        <select v-model="filterPromoter" class="input-field !w-auto !py-2" @change="page = 1; loadActivity()">
          <option value="">Todos los promotores</option>
          <option v-for="p in promoters" :key="p.id" :value="p.id">{{ p.user.firstName }} {{ p.user.lastName }}</option>
        </select>
        <input v-model="filterLocality" class="input-field !w-48 !py-2" placeholder="Localidad" @keyup.enter="page = 1; loadActivity()" @blur="page = 1; loadActivity()">
      </div>
      <p v-if="!activity.length" class="text-sm text-gray-400 text-center py-6">Sin actividad con esos filtros.</p>
      <ul class="divide-y divide-gray-100">
        <li v-for="a in activity" :key="a.id" class="py-3">
          <p class="text-sm font-semibold text-gray-900">
            <span v-if="a.type === 'REVERTED'" class="text-xs font-bold text-gray-500 mr-1">DESHECHO POR EL DUEÑO ·</span>{{ a.summary }}
          </p>
          <p class="text-xs text-gray-500">
            {{ a.promoterName }}<template v-if="a.locality"> ({{ a.locality }})</template>
            <template v-if="a.commerceName"> · {{ a.commerceName }}</template>
            · {{ formatWhen(a.at) }}
          </p>
        </li>
      </ul>
      <div v-if="total > limit" class="flex items-center justify-between pt-2">
        <button class="text-sm font-semibold text-gray-600 disabled:opacity-40" :disabled="page <= 1" @click="page--; loadActivity()">← Anteriores</button>
        <span class="text-xs text-gray-400">Página {{ page }} de {{ Math.ceil(total / limit) }}</span>
        <button class="text-sm font-semibold text-gray-600 disabled:opacity-40" :disabled="page * limit >= total" @click="page++; loadActivity()">Siguientes →</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { onMounted, reactive, ref } from 'vue'
import { UserGroupIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { useApi } from '~/composables/core/useApi'
import { useToast } from '~/composables/ui/useToast'
import { useConfirm } from '~/composables/ui/useConfirm'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { alertHint } from '~/utils/promoter'

interface AdminPromoter {
  id: string
  status: 'ACTIVE' | 'SUSPENDED'
  locality: string
  user: { firstName: string; lastName: string; email: string }
  alerts: { code: string; label: string }[]
  stats: { commercesCreated: number; activeLinks: number; pendingLinks: number; actionsLast30d: number }
}
interface AdminActivity {
  id: string
  at: string
  type: 'ACTION' | 'REVERTED'
  summary: string
  promoterName: string
  locality: string | null
  commerceName: string | null
}

const { get, post, patch } = useApi()
const toast = useToast()
const { confirm } = useConfirm()

const loading = ref(true)
const saving = ref(false)
const error = ref('')
const promoters = ref<AdminPromoter[]>([])
const activity = ref<AdminActivity[]>([])
const total = ref(0)
const limit = ref(50)
const page = ref(1)
const filterPromoter = ref('')
const filterLocality = ref('')
const form = reactive({ email: '', locality: '', notes: '' })

const formatWhen = (iso: string) => new Date(iso).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

async function loadPromoters() {
  try {
    promoters.value = await get<AdminPromoter[]>('/promoters/admin')
  } catch (err) {
    error.value = getApiErrorMessage(err, 'No pudimos cargar los promotores')
  } finally {
    loading.value = false
  }
}

async function loadActivity() {
  const q = new URLSearchParams({ page: String(page.value) })
  if (filterPromoter.value) q.set('promoterId', filterPromoter.value)
  if (filterLocality.value.trim()) q.set('locality', filterLocality.value.trim())
  try {
    const res = await get<{ data: AdminActivity[]; total: number; limit: number }>(`/promoters/admin/activity?${q}`)
    activity.value = res.data
    total.value = res.total
    limit.value = res.limit
  } catch (err) {
    error.value = getApiErrorMessage(err, 'No pudimos cargar la actividad')
  }
}

async function appoint() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    await post('/promoters/admin', {
      email: form.email.trim(),
      locality: form.locality.trim(),
      ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
    })
    toast.success('Promotor designado')
    Object.assign(form, { email: '', locality: '', notes: '' })
    await loadPromoters()
  } catch (err) {
    toast.error('No pudimos designarlo', getApiErrorMessage(err, 'Revisa el correo: debe tener una cuenta activa'))
  } finally {
    saving.value = false
  }
}

function askStatus(p: AdminPromoter) {
  const suspending = p.status === 'ACTIVE'
  confirm({
    title: suspending ? 'Suspender a este promotor' : 'Reactivar a este promotor',
    message: suspending
      ? `${p.user.firstName} ${p.user.lastName} pierde el acceso a todos los negocios al instante y sus autorizaciones se cierran. Para volver a operar, cada dueño tendrá que autorizarlo de nuevo.`
      : `${p.user.firstName} ${p.user.lastName} vuelve a ser promotor. No recupera autorizaciones: cada dueño debe autorizarlo otra vez.`,
    confirmText: suspending ? 'Suspender' : 'Reactivar',
    cancelText: 'Volver',
    variant: suspending ? 'danger' : 'primary',
    onConfirm: async () => {
      try {
        await patch(`/promoters/admin/${p.id}/status`, { status: suspending ? 'SUSPENDED' : 'ACTIVE' })
        await Promise.all([loadPromoters(), loadActivity()])
      } catch (err) {
        return getApiErrorMessage(err, 'No pudimos cambiar el estado')
      }
    },
  })
}

const sms = ref<{ configured: boolean } | null>(null)
const testingSms = ref(false)

async function loadSmsStatus() {
  try {
    sms.value = await get<{ configured: boolean }>('/promoters/admin/sms-status')
  } catch {
    sms.value = null
  }
}

async function sendSmsTest() {
  testingSms.value = true
  try {
    const res = await post<{ sent: boolean; reason: string | null }>('/promoters/admin/sms-test', {})
    if (res.sent) toast.success('Prueba enviada', 'Revisa tu teléfono. Si no llega en un par de minutos, la entrega falla.')
    else toast.warning('No se pudo enviar la prueba', res.reason === 'NOT_CONFIGURED' ? 'El proveedor no está configurado.' : 'El proveedor rechazó el envío.')
  } catch (err) {
    toast.error('No se pudo enviar la prueba', getApiErrorMessage(err, 'Inténtalo de nuevo'))
  } finally {
    testingSms.value = false
  }
}

onMounted(async () => {
  await Promise.all([loadPromoters(), loadActivity(), loadSmsStatus()])
})
</script>
