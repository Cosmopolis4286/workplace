<template>
  <Teleport to="body">
    <Transition enter-active-class="ease-out duration-200" enter-from-class="opacity-0" enter-to-class="opacity-100"
      leave-active-class="ease-in duration-150" leave-from-class="opacity-100" leave-to-class="opacity-0">
      <div
        v-if="modelValue"
        class="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
        role="dialog"
        aria-modal="true"
        :aria-label="editing ? 'Editar usuario' : 'Nuevo usuario'"
        @keydown.esc="close"
      >
        <div class="absolute inset-0 bg-black/40" @click="close" />
        <div class="relative bg-white w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[92vh]">
          <!-- Encabezado -->
          <div class="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-gray-100 flex-shrink-0">
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0"
                :class="ROLE_AVATAR_COLORS[form.role] ?? 'bg-gray-400'"
              >
                {{ initials || '+' }}
              </div>
              <div class="min-w-0">
                <h2 class="text-base font-bold text-gray-900 truncate">
                  {{ editing ? (fullName || 'Editar usuario') : 'Nuevo usuario' }}
                </h2>
                <p class="text-xs text-gray-400 mt-0.5 truncate">
                  {{ editing ? form.email : 'Completa los datos para crear la cuenta' }}
                </p>
              </div>
            </div>
            <div class="flex items-center gap-1 flex-shrink-0">
              <template v-if="editing && userId">
                <button
                  type="button"
                  class="px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg"
                  @click="$emit('open-profile')"
                >
                  Ver ficha
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded-lg"
                  @click="$emit('open-permissions')"
                >
                  Permisos
                </button>
              </template>
              <button type="button" class="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600" aria-label="Cerrar" @click="close">
                <XMarkIcon class="h-5 w-5" />
              </button>
            </div>
          </div>

          <form id="user-form" class="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6 min-h-0" @submit.prevent="submit">
            <!-- 1. Datos de la cuenta -->
            <section class="space-y-3">
              <h3 class="section-title">Datos de la cuenta</h3>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="field-label" for="uf-first">Nombre <span class="text-red-500">*</span></label>
                  <input id="uf-first" ref="firstInput" v-model="form.firstName" required maxlength="60" type="text" autocomplete="off" class="input-field" />
                </div>
                <div>
                  <label class="field-label" for="uf-last">Apellido <span class="text-red-500">*</span></label>
                  <input id="uf-last" v-model="form.lastName" required maxlength="60" type="text" autocomplete="off" class="input-field" />
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="field-label" for="uf-email">Correo electrónico <span class="text-red-500">*</span></label>
                  <input id="uf-email" v-model="form.email" required type="email" autocomplete="off" class="input-field" />
                </div>
                <div>
                  <label class="field-label" for="uf-phone">Teléfono <span class="text-gray-400 font-normal">(opcional)</span></label>
                  <input id="uf-phone" v-model="form.phone" type="tel" placeholder="0414-1234567" autocomplete="off" class="input-field" />
                </div>
              </div>
              <div v-if="!editing">
                <label class="field-label" for="uf-pass">Contraseña inicial <span class="text-red-500">*</span></label>
                <div class="relative">
                  <input
                    id="uf-pass"
                    v-model="form.password"
                    required
                    minlength="8"
                    :type="showPassword ? 'text' : 'password'"
                    autocomplete="new-password"
                    placeholder="Mínimo 8 caracteres"
                    class="input-field pr-10"
                  />
                  <button
                    type="button"
                    class="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600"
                    :aria-label="showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'"
                    @click="showPassword = !showPassword"
                  >
                    <EyeSlashIcon v-if="showPassword" class="h-4 w-4" />
                    <EyeIcon v-else class="h-4 w-4" />
                  </button>
                </div>
                <p class="field-hint" :class="form.password && form.password.length < 8 ? 'text-amber-600' : ''">
                  Compártela con la persona por un canal seguro; podrá cambiarla al entrar.
                </p>
              </div>
            </section>

            <!-- 2. Acceso -->
            <section class="space-y-3">
              <h3 class="section-title">Tipo de cuenta</h3>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo de cuenta">
                <button
                  v-for="r in creatableRoles"
                  :key="r.value"
                  type="button"
                  role="radio"
                  :aria-checked="form.role === r.value"
                  class="choice-card"
                  :class="form.role === r.value ? 'choice-card--active' : ''"
                  @click="form.role = r.value"
                >
                  <span class="flex items-center gap-2">
                    <span class="w-2 h-2 rounded-full" :class="ROLE_AVATAR_COLORS[r.value]" />
                    <span class="text-sm font-semibold text-gray-900">{{ r.label }}</span>
                  </span>
                  <span class="mt-1 block text-xs text-gray-500">{{ ROLE_HINTS[r.value] }}</span>
                </button>
              </div>
              <p v-if="editing && hadProfileOnOpen && form.role !== 'PROFESIONAL'" class="notice notice--warn">
                <ExclamationTriangleIcon class="h-4 w-4 flex-shrink-0" />
                Al guardar se quitará su perfil de negocio y dejará de operar como {{ originalKindLabel.toLowerCase() }}.
              </p>
            </section>

            <!-- 3. Perfil de negocio (solo Profesional) -->
            <section v-if="form.role === 'PROFESIONAL'" class="space-y-3">
              <h3 class="section-title">Perfil de negocio</h3>
              <p v-if="editing && !hadProfileOnOpen" class="notice notice--warn">
                <ExclamationTriangleIcon class="h-4 w-4 flex-shrink-0" />
                No tiene perfil asignado: elige uno para que pueda operar.
              </p>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Perfil de negocio">
                <button
                  v-for="k in PROFILE_KIND_OPTIONS"
                  :key="k.key"
                  type="button"
                  role="radio"
                  :aria-checked="profileKind === k.key"
                  class="choice-card"
                  :class="profileKind === k.key ? 'choice-card--active' : ''"
                  @click="profileKind = k.key"
                >
                  <span class="flex items-center gap-2">
                    <span class="w-2 h-2 rounded-full" :class="PROFILE_KIND_LABELS[k.key].dot" />
                    <span class="text-sm font-semibold text-gray-900">{{ PROFILE_KIND_LABELS[k.key].label }}</span>
                  </span>
                  <span class="mt-1 block text-xs text-gray-500">{{ k.hint }}</span>
                </button>
              </div>

              <div v-if="!editing">
                <label class="field-label" for="uf-commerce">
                  {{ profileKind === 'BUSINESS' ? 'Nombre del comercio' : 'Nombre del negocio' }}
                  <span class="text-gray-400 font-normal">(opcional)</span>
                </label>
                <input id="uf-commerce" v-model="form.commerceName" type="text" maxlength="80" placeholder="Se puede configurar después" class="input-field" />
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="field-label" for="uf-cat">Rubro</label>
                  <select id="uf-cat" v-model="form.categoryId" class="input-field" @change="form.subcategoryId = ''">
                    <option value="">Sin rubro</option>
                    <option v-for="cat in categories" :key="cat.id" :value="cat.id">
                      {{ cat.icon ? cat.icon + ' ' : '' }}{{ cat.name }}
                    </option>
                  </select>
                </div>
                <div>
                  <label class="field-label" for="uf-sub">Especialidad</label>
                  <select id="uf-sub" v-model="form.subcategoryId" :disabled="!form.categoryId || !availableSubcategories.length" class="input-field disabled:opacity-50 disabled:cursor-not-allowed">
                    <option value="">{{ form.categoryId && !availableSubcategories.length ? 'Este rubro no tiene especialidades' : 'Sin especialidad' }}</option>
                    <option v-for="sub in availableSubcategories" :key="sub.id" :value="sub.id">{{ sub.name }}</option>
                  </select>
                </div>
              </div>
              <p class="field-hint">El rubro decide qué módulos puede usar (por ejemplo, menú y pedidos o solicitudes de servicio).</p>
            </section>

            <div v-if="formError" class="notice notice--error" role="alert">
              <ExclamationCircleIcon class="h-4 w-4 flex-shrink-0" />{{ formError }}
            </div>
          </form>

          <div class="flex gap-3 px-5 sm:px-6 py-4 border-t border-gray-100 flex-shrink-0">
            <button type="button" class="btn-secondary flex-1" :disabled="saving" @click="close">Cancelar</button>
            <button type="submit" form="user-form" :disabled="saving" class="btn-primary flex-1">
              {{ saving ? 'Guardando…' : (editing ? 'Guardar cambios' : 'Crear usuario') }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { XMarkIcon, ExclamationCircleIcon, ExclamationTriangleIcon, EyeIcon, EyeSlashIcon } from '@heroicons/vue/24/outline'
import type { UserCategory, UserFormData } from '~/composables/users/useUsers'
import { ROLE_AVATAR_COLORS, PROFILE_KIND_LABELS, type ProfileKindKey, type Role } from '~/config/roles.config'

const props = defineProps<{
  modelValue: boolean
  form: UserFormData
  editing: boolean
  userId?: string | null
  // Si el usuario ya tenía un UserProfile de negocio al abrir el modal —
  // distinto de form.businessProfileType, que siempre tiene un valor por
  // los defaults de emptyUserForm(). Avisa "sin perfil" y "se quitará el
  // perfil" (ver openEdit() en users/index.vue).
  hadProfileOnOpen?: boolean
  saving: boolean
  formError: string | null
  categories: UserCategory[]
  creatableRoles: { value: Role; label: string }[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  submit: []
  'open-permissions': []
  'open-profile': []
}>()

const ROLE_HINTS: Record<Role, string> = {
  SUPERADMIN: 'Control total, incluida la gestión de otros administradores.',
  ADMIN: 'Gestiona usuarios, verificaciones y la plataforma.',
  PROFESIONAL: 'Vende productos u ofrece servicios.',
  NORMAL: 'Cliente: compra y contrata.',
}

const PROFILE_KIND_OPTIONS: { key: ProfileKindKey; hint: string }[] = [
  { key: 'BUSINESS', hint: 'Tienda o local con catálogo y pedidos.' },
  { key: 'FREELANCER', hint: 'Trabajos por proyecto.' },
  { key: 'SERVICE_PROVIDER', hint: 'Oficios y servicios a domicilio.' },
]

const showPassword = ref(false)
const firstInput = ref<HTMLInputElement | null>(null)
const originalKind = ref<ProfileKindKey>('BUSINESS')

// Una sola elección (Comercio / Freelancer / Trabajador autónomo) en vez de
// tipo + subtipo: son los mismos tres nombres que se ven en el listado.
const profileKind = computed<ProfileKindKey>({
  get: () => props.form.businessProfileType === 'BUSINESS'
    ? 'BUSINESS'
    : (props.form.professionalSubtype === 'SERVICE_PROVIDER' ? 'SERVICE_PROVIDER' : 'FREELANCER'),
  set: (k) => {
    props.form.businessProfileType = k === 'BUSINESS' ? 'BUSINESS' : 'PROFESSIONAL'
    if (k !== 'BUSINESS') props.form.professionalSubtype = k
  },
})
const originalKindLabel = computed(() => PROFILE_KIND_LABELS[originalKind.value].label)

const fullName = computed(() => `${props.form.firstName} ${props.form.lastName}`.trim())
const initials = computed(() => `${props.form.firstName?.[0] ?? ''}${props.form.lastName?.[0] ?? ''}`.toUpperCase())

const availableSubcategories = computed(() =>
  props.form.categoryId ? (props.categories.find(c => c.id === props.form.categoryId)?.subcategories ?? []) : []
)

watch(() => props.modelValue, async (open) => {
  if (!open) return
  showPassword.value = false
  originalKind.value = profileKind.value
  await nextTick()
  firstInput.value?.focus()
})

function submit() {
  if (props.saving) return
  emit('submit')
}

function close() {
  if (props.saving) return
  emit('update:modelValue', false)
}
</script>

<style scoped>
.section-title { @apply text-xs font-semibold text-gray-500 uppercase tracking-wide; }
.field-label { @apply block text-xs font-medium text-gray-700 mb-1; }
.field-hint { @apply mt-1 text-[11px] text-gray-400; }
.choice-card { @apply text-left rounded-xl border-2 border-gray-200 px-3 py-2.5 transition-colors hover:border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300; }
.choice-card--active { @apply border-indigo-500 bg-indigo-50/60 hover:border-indigo-500; }
.notice { @apply flex items-center gap-2 rounded-xl p-3 text-xs; }
.notice--warn { @apply bg-amber-50 border border-amber-100 text-amber-800; }
.notice--error { @apply bg-red-50 border border-red-100 text-red-600; }
</style>
