<template>
  <div class="p-6 max-w-4xl mx-auto space-y-4">
    <PageHeader
      title="Presupuestos"
      description="Arma un presupuesto, compártelo por WhatsApp y el cliente lo acepta desde el enlace, sin crear cuenta."
      :icon="DocumentTextIcon"
      :breadcrumb="[{ label: 'Mi negocio' }]"
    >
      <template #actions>
        <HeaderActionButton variant="primary" :icon="PlusIcon" @click="showForm = !showForm">Nuevo presupuesto</HeaderActionButton>
      </template>
    </PageHeader>

    <form v-if="showForm" class="card p-5 space-y-4" @submit.prevent="create">
      <div class="grid sm:grid-cols-2 gap-3">
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Qué es</span>
          <input v-model="form.title" class="input-field" maxlength="120" placeholder="Ej. Instalación eléctrica" required>
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Para quién <span class="font-normal text-gray-400">(opcional)</span></span>
          <input v-model="form.clientName" class="input-field" maxlength="80" placeholder="Ej. Luis Pérez">
        </label>
      </div>

      <div v-for="(line, i) in form.items" :key="i" class="grid grid-cols-12 gap-2 items-end">
        <label class="col-span-12 sm:col-span-6 text-xs font-semibold text-gray-600">
          <span class="block mb-1">{{ i === 0 ? 'Concepto' : `Concepto ${i + 1}` }}</span>
          <input v-model="line.name" class="input-field" maxlength="120" placeholder="Ej. Mano de obra">
        </label>
        <label class="col-span-5 sm:col-span-2 text-xs font-semibold text-gray-600">
          <span class="block mb-1">Cantidad</span>
          <input v-model="line.quantity" class="input-field" inputmode="decimal" placeholder="1">
        </label>
        <label class="col-span-5 sm:col-span-3 text-xs font-semibold text-gray-600">
          <span class="block mb-1">Precio c/u ($)</span>
          <input v-model="line.unitPrice" class="input-field" inputmode="decimal" placeholder="0.00">
        </label>
        <button v-if="form.items.length > 1" type="button" class="col-span-2 sm:col-span-1 pb-2 text-sm font-semibold text-red-600 hover:underline" @click="form.items.splice(i, 1)">Quitar</button>
      </div>
      <button v-if="form.items.length < 20" type="button" class="text-sm font-semibold text-primary-700 hover:underline" @click="addLine">+ Agregar otro concepto</button>

      <div class="grid sm:grid-cols-2 gap-3">
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Válido por (días)</span>
          <input v-model="form.validDays" class="input-field" inputmode="numeric" placeholder="7">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Nota <span class="font-normal text-gray-400">(opcional)</span></span>
          <input v-model="form.note" class="input-field" maxlength="500" placeholder="Ej. Incluye materiales">
        </label>
      </div>

      <div class="flex items-center justify-between">
        <p class="text-sm text-gray-600">Total: <strong class="text-gray-900">{{ usd(previewTotal) }}</strong></p>
        <button type="submit" class="btn-primary" :disabled="!canCreate || saving">{{ saving ? 'Creando…' : 'Crear y obtener enlace' }}</button>
      </div>
      <p v-if="formError" class="text-sm text-red-600">{{ formError }}</p>
    </form>

    <p v-if="error" class="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{{ error }}</p>
    <div v-if="loading" class="space-y-3"><div v-for="i in 3" :key="i" class="skeleton h-24 rounded-xl" /></div>
    <div v-else-if="!quotes.length" class="card p-10 text-center">
      <DocumentTextIcon class="h-12 w-12 text-gray-300 mx-auto mb-3" />
      <p class="font-medium text-gray-800">Todavía no has hecho presupuestos</p>
      <p class="text-sm text-gray-500 mt-1">Crea uno y mándalo por WhatsApp: verás aquí cuándo lo aceptan.</p>
    </div>

    <ul v-else class="space-y-3">
      <li v-for="q in quotes" :key="q.id" class="card p-4">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p class="font-semibold text-gray-900">{{ q.title }}</p>
            <p class="text-xs text-gray-500">{{ q.clientName || 'Sin nombre' }} · {{ usd(q.total) }}</p>
          </div>
          <span class="text-xs font-semibold px-2 py-0.5 rounded-full" :class="badge(q.status)">{{ STATUS_LABEL[q.status] }}</span>
        </div>
        <p v-if="q.status === 'PENDING'" class="text-xs text-gray-400 mt-1">{{ expiresText(q) }}</p>
        <p v-if="q.respondedAt" class="text-xs text-gray-600 mt-1">
          {{ q.responderName }} respondió el {{ new Date(q.respondedAt).toLocaleDateString('es-VE', { day: 'numeric', month: 'long' }) }}<span v-if="q.responseNote">: «{{ q.responseNote }}»</span>
        </p>
        <div v-if="q.status === 'PENDING'" class="mt-3 flex flex-wrap gap-2">
          <a :href="whatsapp(q)" target="_blank" rel="noopener" class="btn-secondary text-sm">Enviar por WhatsApp</a>
          <button class="btn-secondary text-sm" @click="copy(q)">{{ copiedId === q.id ? 'Copiado' : 'Copiar enlace' }}</button>
          <button class="text-sm font-semibold text-red-600 hover:underline px-2" @click="cancel(q)">Cancelar</button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { computed, onMounted, reactive, ref } from 'vue'
import { DocumentTextIcon, PlusIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import HeaderActionButton from '~/components/ui/HeaderActionButton.vue'
import { useApi } from '~/composables/core/useApi'
import { useToast } from '~/composables/ui/useToast'
import { useConfirm } from '~/composables/ui/useConfirm'
import { useAuth } from '~/composables/auth/useAuth'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { STATUS_LABEL, daysLeft, quoteLinesTotal, quoteShareText, quoteUrl, type Quote, type QuoteView } from '~/utils/quotes'

const { get, post, put } = useApi()
const toast = useToast()
const { confirm } = useConfirm()
const { commerce } = useAuth()

const quotes = ref<Quote[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const showForm = ref(false)
const saving = ref(false)
const formError = ref<string | null>(null)
const copiedId = ref<string | null>(null)

const emptyForm = () => ({ title: '', clientName: '', note: '', validDays: '7', items: [{ name: '', quantity: '1', unitPrice: '' }] })
const form = reactive(emptyForm())

const usd = (n: number) => '$' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const num = (v: string) => Number(String(v).replace(',', '.'))
const parsedItems = computed(() =>
  form.items.filter(i => i.name.trim()).map(i => ({ name: i.name.trim(), quantity: num(i.quantity), unitPrice: num(i.unitPrice) })),
)
const previewTotal = computed(() => quoteLinesTotal(parsedItems.value.filter(i => Number.isFinite(i.quantity) && Number.isFinite(i.unitPrice))))
const canCreate = computed(() =>
  form.title.trim().length > 0 && parsedItems.value.length > 0 &&
  parsedItems.value.every(i => i.quantity > 0 && Number.isFinite(i.unitPrice) && i.unitPrice >= 0) && previewTotal.value > 0,
)

function addLine() { form.items.push({ name: '', quantity: '1', unitPrice: '' }) }

async function load() {
  loading.value = true
  error.value = null
  try {
    quotes.value = (await get<{ data: Quote[] }>('/quotes/mine')).data
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudieron cargar los presupuestos')
  } finally {
    loading.value = false
  }
}

const link = (q: Quote) => quoteUrl(window.location.origin, q.token)
const text = (q: Quote) => quoteShareText({ title: q.title, clientName: q.clientName, total: q.total, validUntil: q.validUntil, url: link(q), from: commerce.value?.name })
const whatsapp = (q: Quote) => `https://wa.me/?text=${encodeURIComponent(text(q))}`

async function create() {
  if (!canCreate.value || saving.value) return
  saving.value = true
  formError.value = null
  try {
    const days = Math.round(num(form.validDays))
    await post('/quotes', {
      title: form.title.trim(),
      clientName: form.clientName.trim() || undefined,
      note: form.note.trim() || undefined,
      validDays: Number.isFinite(days) && days >= 1 ? Math.min(days, 30) : undefined,
      items: parsedItems.value,
    })
    Object.assign(form, emptyForm())
    showForm.value = false
    toast.success('Presupuesto creado: ya puedes enviarlo')
    await load()
  } catch (e) {
    formError.value = getApiErrorMessage(e, 'No se pudo crear el presupuesto')
  } finally {
    saving.value = false
  }
}

async function copy(q: Quote) {
  try {
    await navigator.clipboard.writeText(link(q))
    copiedId.value = q.id
    setTimeout(() => { if (copiedId.value === q.id) copiedId.value = null }, 2000)
  } catch { toast.error('No se pudo copiar el enlace') }
}

async function cancel(q: Quote) {
  await confirm({
    title: 'Cancelar presupuesto',
    message: `El enlace de «${q.title}» dejará de aceptar respuestas.`,
    confirmText: 'Cancelar presupuesto',
    variant: 'danger',
    onConfirm: async () => {
      try {
        await put(`/quotes/${q.id}/cancel`, {})
      } catch (e) {
        return getApiErrorMessage(e, 'No se pudo cancelar')
      }
      toast.success('Presupuesto cancelado')
      await load()
    },
  })
}

function expiresText(q: Quote) {
  const d = daysLeft(q.validUntil)
  if (d === null) return 'Venció'
  return d === 0 ? 'Vence hoy' : `Vence en ${d} ${d === 1 ? 'día' : 'días'}`
}

function badge(s: QuoteView) {
  return {
    PENDING: 'bg-amber-100 text-amber-800',
    ACCEPTED: 'bg-green-100 text-green-800',
    REJECTED: 'bg-red-100 text-red-800',
    CANCELLED: 'bg-gray-100 text-gray-600',
    EXPIRED: 'bg-gray-100 text-gray-600',
  }[s]
}

onMounted(load)
</script>
