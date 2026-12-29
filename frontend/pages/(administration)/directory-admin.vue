<template>
  <div>
    <PageHeader
      title="Directorio útil"
      description="Farmacias de turno, emergencias y servicios de la zona. Lo que actives aquí lo ve cualquiera en /directorio."
      :icon="PhoneIcon"
      :breadcrumb="[{ label: 'Directorio útil' }]"
    />

    <p v-if="error" class="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{{ error }}</p>

    <form class="card p-5 mb-5 grid grid-cols-1 sm:grid-cols-2 gap-3" @submit.prevent="save">
      <p class="sm:col-span-2 text-sm font-semibold text-gray-800">{{ editingId ? 'Editar lugar' : 'Nuevo lugar' }}</p>
      <input v-model="form.name" required minlength="2" maxlength="120" placeholder="Nombre *" class="input-field" />
      <select v-model="form.category" class="input-field">
        <option v-for="c in PLACE_CATEGORIES" :key="c.value" :value="c.value">{{ c.emoji }} {{ c.label }}</option>
      </select>
      <input v-model="form.phone" placeholder="Teléfono (0287-1234567)" maxlength="25" class="input-field" />
      <input v-model="form.whatsapp" placeholder="WhatsApp (0412-1234567)" maxlength="25" class="input-field" />
      <input v-model="form.area" placeholder="Zona (Curiapo, Casacoima centro…)" maxlength="80" class="input-field" />
      <input v-model="form.address" placeholder="Dirección" maxlength="200" class="input-field" />
      <input v-model="form.hours" placeholder="Horario (Lun–Sáb 8:00–18:00)" maxlength="160" class="input-field sm:col-span-2" />
      <input v-model="form.notes" placeholder="Notas" maxlength="300" class="input-field sm:col-span-2" />
      <label class="text-xs text-gray-600">
        De turno hasta (hora de Caracas)
        <input v-model="form.onDutyUntil" type="datetime-local" class="input-field mt-1" />
      </label>
      <label class="text-xs text-gray-600">
        Orden (menor sale primero)
        <input v-model.number="form.sortOrder" type="number" min="0" max="9999" class="input-field mt-1" />
      </label>
      <label class="sm:col-span-2 flex items-center gap-2 text-sm text-gray-700">
        <input v-model="form.isActive" type="checkbox" class="rounded border-gray-300" /> Visible en el directorio
      </label>
      <div class="sm:col-span-2 flex gap-2">
        <button type="submit" :disabled="saving" class="rounded-lg bg-red-600 text-white text-sm font-semibold px-4 py-2 disabled:opacity-50">{{ editingId ? 'Guardar cambios' : 'Agregar' }}</button>
        <button v-if="editingId" type="button" class="rounded-lg border border-gray-300 text-sm px-4 py-2" @click="reset">Cancelar</button>
      </div>
    </form>

    <label v-if="places.length" class="mb-3 flex items-center gap-2 text-sm text-gray-700">
      <input v-model="onlyToReview" type="checkbox" class="rounded border-gray-300" />
      Solo lo que hay que revisar ({{ toReviewCount }})
    </label>

    <p v-if="loading" class="text-sm text-gray-500">Cargando…</p>
    <ul v-else class="space-y-2">
      <li v-for="p in shownPlaces" :key="p.id" class="card p-3 flex items-center justify-between gap-3" :class="p.isActive ? '' : 'opacity-60'">
        <div class="min-w-0">
          <p class="text-sm font-semibold text-gray-900 truncate">{{ p.name }}
            <span v-if="p.onDuty" class="ml-1 text-[11px] text-green-700 bg-green-50 rounded-full px-2 py-0.5">{{ onDutyLabel(p.onDutyUntil) }}</span>
            <span v-if="!p.isActive" class="ml-1 text-[11px] text-gray-500 bg-gray-100 rounded-full px-2 py-0.5">Oculto</span>
            <span v-if="p.stale" class="ml-1 text-[11px] text-amber-700 bg-amber-50 rounded-full px-2 py-0.5">Por revisar</span>
            <span v-if="p.openReportsCount" class="ml-1 text-[11px] text-red-700 bg-red-50 rounded-full px-2 py-0.5">{{ p.openReportsCount }} {{ p.openReportsCount === 1 ? 'aviso' : 'avisos' }}</span>
          </p>
          <p class="text-xs text-gray-500 truncate">{{ categoryLabel(p.category) }}<template v-if="p.phone"> · {{ p.phone }}</template><template v-if="p.area"> · {{ p.area }}</template> · {{ verifiedLabel(p.lastVerifiedAt) }}</p>
          <ul v-if="p.openReports?.length" class="mt-1 text-xs text-red-700 list-disc pl-4">
            <li v-for="r in p.openReports" :key="r.id">{{ reportReasonLabel(r.reason) }}<template v-if="r.comment"> — «{{ r.comment }}»</template></li>
          </ul>
        </div>
        <div class="flex gap-2 flex-shrink-0">
          <button v-if="p.stale || p.openReportsCount" class="text-xs font-semibold text-green-700" @click="verify(p)">Marcar verificado</button>
          <button class="text-xs font-semibold text-blue-600" @click="edit(p)">Editar</button>
          <button class="text-xs font-semibold text-red-600" @click="remove(p)">Borrar</button>
        </div>
      </li>
      <li v-if="!places.length" class="text-sm text-gray-500">Aún no hay lugares. Agrega el primero arriba.</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { computed, onMounted, ref } from 'vue'
import { PhoneIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { PLACE_CATEGORIES, caracasInputToIso, categoryLabel, isoToCaracasInput, onDutyLabel, reportReasonLabel, verifiedLabel, type PlaceCategory, type UsefulPlace } from '~/utils/directory'

const { get, post, patch, del } = useApi()
const places = ref<UsefulPlace[]>([])
const loading = ref(true)
const saving = ref(false)
const error = ref<string | null>(null)
const editingId = ref<string | null>(null)

const emptyForm = () => ({
  name: '',
  category: 'PHARMACY' as PlaceCategory,
  phone: '',
  whatsapp: '',
  area: '',
  address: '',
  hours: '',
  notes: '',
  onDutyUntil: '',
  sortOrder: 0,
  isActive: true,
})
const form = ref(emptyForm())

async function load() {
  loading.value = true
  try {
    const res = await get<{ data: UsefulPlace[] }>('/directory/admin/all')
    places.value = res.data
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No pudimos cargar el directorio')
  } finally {
    loading.value = false
  }
}

function reset() {
  editingId.value = null
  form.value = emptyForm()
}

function edit(p: UsefulPlace) {
  editingId.value = p.id
  form.value = {
    name: p.name,
    category: p.category,
    phone: p.phone ?? '',
    whatsapp: p.whatsapp ?? '',
    area: p.area ?? '',
    address: p.address ?? '',
    hours: p.hours ?? '',
    notes: p.notes ?? '',
    onDutyUntil: isoToCaracasInput(p.onDutyUntil),
    sortOrder: p.sortOrder,
    isActive: p.isActive,
  }
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function save() {
  saving.value = true
  error.value = null
  const f = form.value
  const body = {
    name: f.name,
    category: f.category,
    phone: f.phone || null,
    whatsapp: f.whatsapp || null,
    area: f.area || null,
    address: f.address || null,
    hours: f.hours || null,
    notes: f.notes || null,
    onDutyUntil: caracasInputToIso(f.onDutyUntil),
    sortOrder: Number(f.sortOrder) || 0,
    isActive: f.isActive,
  }
  try {
    if (editingId.value) await patch(`/directory/${editingId.value}`, body)
    else await post('/directory', body)
    reset()
    await load()
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No pudimos guardar el lugar')
  } finally {
    saving.value = false
  }
}

async function remove(p: UsefulPlace) {
  if (!window.confirm(`¿Borrar «${p.name}» del directorio?`)) return
  try {
    await del(`/directory/${p.id}`)
    if (editingId.value === p.id) reset()
    await load()
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No pudimos borrar el lugar')
  }
}

// ─── Verificación ───
const onlyToReview = ref(false)
const needsReview = (p: UsefulPlace) => p.stale || !!p.openReportsCount
const toReviewCount = computed(() => places.value.filter(needsReview).length)
const shownPlaces = computed(() => (onlyToReview.value ? places.value.filter(needsReview) : places.value))

async function verify(p: UsefulPlace) {
  try {
    await post(`/directory/${p.id}/verify`, {})
    await load()
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No pudimos marcar el lugar como verificado')
  }
}

onMounted(load)
</script>
