<template>
  <!-- Botón flotante -->
  <div v-if="isAvailable" class="fixed bottom-4 right-4 z-50">
    <div class="relative group">
      <div
        v-show="!isOpen"
        class="absolute bottom-full right-0 mb-2 px-3 py-2 bg-gray-900 text-white text-sm rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap pointer-events-none"
      >
        Cuentas demo <kbd class="ml-1 px-1.5 py-0.5 bg-white/20 rounded text-xs font-mono">Ctrl+D</kbd>
        <div class="absolute top-full right-4 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900" />
      </div>

      <button
        type="button"
        :aria-label="isOpen ? 'Cerrar cuentas demo' : 'Abrir cuentas demo'"
        :aria-expanded="isOpen"
        class="relative bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-full p-3 hover:scale-110"
        @click="toggleModal"
      >
        <SharedIcon :name="isOpen ? 'x-mark' : 'key'" class="w-5 h-5" />
        <div class="absolute -top-1 -right-1 w-3 h-3 bg-green-500 rounded-full animate-pulse border-2 border-white" />
      </button>
    </div>
  </div>

  <!-- Modal -->
  <Teleport to="body">
    <Transition
      enter-active-class="duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="isAvailable && isOpen"
        class="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4"
        @click="closeModal"
      >
        <div class="absolute inset-0 bg-black/30 backdrop-blur-sm" />

        <Transition
          enter-active-class="duration-200 ease-out"
          enter-from-class="opacity-0 scale-95 translate-y-4"
          enter-to-class="opacity-100 scale-100 translate-y-0"
          leave-active-class="duration-150 ease-in"
          leave-from-class="opacity-100 scale-100 translate-y-0"
          leave-to-class="opacity-0 scale-95 translate-y-4"
        >
          <div
            v-if="isOpen"
            role="dialog"
            aria-modal="true"
            aria-labelledby="demo-credentials-title"
            class="relative bg-white rounded-2xl shadow-2xl border border-gray-100 w-full max-w-md flex flex-col max-h-[85vh]"
            @click.stop
          >
            <!-- Encabezado -->
            <div class="flex items-center justify-between p-5 border-b border-gray-100 bg-gradient-to-r from-amber-50 to-orange-50 rounded-t-2xl">
              <div class="flex items-center gap-3">
                <div class="p-2 bg-gradient-to-br from-amber-400 to-orange-500 rounded-xl shadow">
                  <SharedIcon name="key" class="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 id="demo-credentials-title" class="font-bold text-gray-900 text-sm">Cuentas demo</h3>
                  <p class="text-xs text-gray-500">
                    {{ credentials.length }} cuentas de prueba · no existen en producción
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                class="p-1.5 hover:bg-white/70 rounded-lg transition-colors text-gray-500 hover:text-gray-700"
                @click="closeModal"
              >
                <SharedIcon name="x-mark" class="w-4 h-4" />
              </button>
            </div>

            <!-- Contenido -->
            <div class="flex-1 p-4 space-y-3 overflow-y-auto min-h-0 scrollbar-custom">
              <!-- Cargando -->
              <div v-if="isLoading" class="flex items-center justify-center py-8" role="status" aria-label="Cargando cuentas">
                <div class="w-7 h-7 border-4 border-orange-200 border-t-orange-500 rounded-full animate-spin" />
              </div>

              <!-- Error -->
              <div v-else-if="error" class="text-center py-4">
                <SharedIcon name="exclamation-triangle" class="w-6 h-6 text-red-400 mx-auto mb-2" />
                <p class="text-sm text-red-600 mb-3">{{ error }}</p>
                <button type="button" class="text-xs text-red-600 underline hover:no-underline" @click="refresh">
                  Reintentar
                </button>
              </div>

              <template v-else-if="credentials.length">
                <!-- Leyenda (plegada): qué es cada tipo de cuenta que hay en la lista -->
                <details class="px-1 text-[11px] text-gray-400">
                  <summary class="cursor-pointer select-none text-gray-500 hover:text-gray-700">¿Qué es cada tipo de cuenta?</summary>
                  <ul class="mt-1.5 space-y-1">
                    <li v-for="kind in legendKinds" :key="kind.key" class="flex items-center gap-1.5">
                      <span class="w-2 h-2 rounded-full flex-shrink-0" :class="kind.dot" />
                      <span><strong class="font-semibold text-gray-500">{{ kind.label }}:</strong> {{ kind.hint }}</span>
                    </li>
                  </ul>
                </details>

                <!-- Grupos -->
                <section v-for="group in groups" :key="group.key" :aria-label="group.label" class="space-y-2">
                  <h4 class="px-1 pt-1 text-[11px] font-bold uppercase tracking-wider text-gray-400">{{ group.label }}</h4>

                  <div
                    v-for="{ cred, kind } in group.items"
                    :key="cred.email"
                    class="group relative border border-gray-200/70 rounded-xl transition-all duration-200"
                    :class="hasDemoPassword(cred) ? 'hover:shadow-md hover:border-gray-300' : 'opacity-60'"
                  >
                    <div class="flex items-center justify-between gap-2 p-3.5">
                      <!-- Cuenta: entrar (o rellenar) con un clic -->
                      <button
                        type="button"
                        class="flex items-center gap-3 min-w-0 flex-1 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                        :disabled="!hasDemoPassword(cred) || fillingEmail !== null"
                        :aria-label="`${autoLogin ? 'Entrar como' : 'Rellenar con'} ${cred.label}, ${kind.label}`"
                        @click="handleFill(cred)"
                      >
                        <span
                          class="w-9 h-9 bg-gradient-to-br rounded-xl flex items-center justify-center shadow flex-shrink-0"
                          :class="kind.color"
                        >
                          <SharedIcon :name="kind.icon" class="w-4 h-4 text-white" />
                        </span>
                        <span class="min-w-0">
                          <span class="flex items-center gap-2 flex-wrap">
                            <span class="font-semibold text-sm text-gray-900">{{ cred.label }}</span>
                            <span
                              class="text-[10px] font-bold px-1.5 py-0.5 rounded-full uppercase tracking-wide"
                              :class="kind.badge"
                            >
                              {{ kind.label }}
                            </span>
                          </span>
                          <span class="block text-xs text-gray-500 truncate">{{ cred.email }}</span>
                          <span class="block text-xs text-gray-400 line-clamp-2">{{ cred.description }}</span>
                          <span v-if="cred.categoryName" class="block text-xs text-emerald-600 truncate font-medium" :title="categoryText(cred)">
                            {{ categoryText(cred) }}
                          </span>
                          <span v-if="!hasDemoPassword(cred)" class="block text-xs text-red-500 font-medium">
                            Sin contraseña: vuelve a correr el seed
                          </span>
                        </span>
                      </button>

                      <!-- Acciones -->
                      <div class="flex items-center gap-0.5 flex-shrink-0">
                        <button
                          type="button"
                          :disabled="!hasDemoPassword(cred)"
                          :title="showPasswordFor === cred.email ? 'Ocultar contraseña' : 'Mostrar contraseña'"
                          :aria-label="showPasswordFor === cred.email ? 'Ocultar contraseña' : 'Mostrar contraseña'"
                          class="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-all disabled:opacity-40"
                          @click="togglePassword(cred.email)"
                        >
                          <SharedIcon :name="showPasswordFor === cred.email ? 'eye-slash' : 'eye'" class="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          :disabled="!hasDemoPassword(cred)"
                          title="Copiar correo y contraseña"
                          :aria-label="`Copiar correo y contraseña de ${cred.label}`"
                          class="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-all disabled:opacity-40"
                          @click="copyCredential(cred)"
                        >
                          <SharedIcon :name="copiedEmail === cred.email ? 'check' : 'clipboard-document'" class="w-4 h-4" :class="copiedEmail === cred.email ? 'text-green-600' : ''" />
                        </button>
                        <button
                          type="button"
                          :disabled="!hasDemoPassword(cred) || fillingEmail !== null"
                          :title="autoLogin ? 'Iniciar sesión' : 'Rellenar formulario'"
                          :aria-label="autoLogin ? `Iniciar sesión como ${cred.label}` : `Rellenar el formulario con ${cred.label}`"
                          class="p-1.5 rounded-lg text-orange-500 hover:text-orange-700 hover:bg-orange-100 transition-all disabled:opacity-40"
                          @click="handleFill(cred)"
                        >
                          <svg v-if="fillingEmail === cred.email" class="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
                            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                          </svg>
                          <SharedIcon v-else :name="autoLogin ? 'bolt' : 'arrow-right-on-rectangle'" class="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <Transition
                      enter-active-class="duration-200 ease-out"
                      enter-from-class="opacity-0 -translate-y-1"
                      enter-to-class="opacity-100 translate-y-0"
                    >
                      <div
                        v-if="showPasswordFor === cred.email"
                        class="mx-3.5 mb-3 text-xs font-mono text-orange-700 bg-orange-50 border border-orange-200 rounded px-2 py-1 select-all"
                      >
                        🔑 {{ cred.password }}
                      </div>
                    </Transition>
                  </div>
                </section>
              </template>
            </div>

            <!-- Pie -->
            <div class="flex items-center justify-between gap-3 text-xs text-gray-400 p-4 pt-2 border-t border-gray-100 bg-gray-50 rounded-b-2xl">
              <span class="text-gray-500">
                {{ autoLogin ? 'Click en una cuenta para iniciar sesión con ella' : 'Click en una cuenta para rellenar el formulario' }}
              </span>
              <kbd class="px-2 py-1 bg-white border border-gray-200 rounded-md font-mono text-gray-600 shadow-sm flex-shrink-0">Ctrl+D</kbd>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useDemoCredentials, type DemoCredential } from '~/composables/auth/useDemoCredentials'
import { groupDemoCredentials, hasDemoPassword, kindsPresent } from '~/composables/auth/useDemoCredentialsHelpers'

interface Props {
  /** Entrar directo con la cuenta elegida (en vez de solo rellenar el formulario). */
  autoLogin?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  autoLogin: false,
})

const emit = defineEmits<{
  'fillCredentials': [{ email: string; password: string }]
  'autoLogin': [{ email: string; password: string }]
}>()

const { credentials, isLoading, error, isAvailable, lastUsedEmail, refresh, rememberUsed } = useDemoCredentials()

const isOpen = ref(false)
const showPasswordFor = ref<string | null>(null)
const fillingEmail = ref<string | null>(null)
const copiedEmail = ref<string | null>(null)

// El backend (GET /auth/demo-credentials) es la única fuente de verdad sobre
// si las cuentas demo existen: responde 403 en producción sin importar
// USE_DEMO. El botón solo aparece cuando el fetch ya trajo cuentas reales.
const groups = computed(() => groupDemoCredentials(credentials.value, lastUsedEmail.value))
const legendKinds = computed(() => kindsPresent(credentials.value))

const toggleModal = () => { isOpen.value = !isOpen.value }
const closeModal = () => { isOpen.value = false }

const togglePassword = (email: string) => {
  showPasswordFor.value = showPasswordFor.value === email ? null : email
}

function categoryText(cred: DemoCredential) {
  return `${cred.categoryIcon || '📦'} ${cred.categoryName}${cred.subcategoryName ? ' → ' + cred.subcategoryName : ''}`
}

async function copyCredential(cred: DemoCredential) {
  if (!hasDemoPassword(cred)) return
  try {
    await navigator.clipboard.writeText(`${cred.email} / ${cred.password}`)
    copiedEmail.value = cred.email
    setTimeout(() => { if (copiedEmail.value === cred.email) copiedEmail.value = null }, 1500)
  } catch {
    // Sin permiso de portapapeles (http, iframe): se puede mostrar y copiar a mano.
    showPasswordFor.value = cred.email
  }
}

const handleFill = async (cred: DemoCredential) => {
  // Sin contraseña no hay con qué entrar; y un solo proceso a la vez.
  if (!hasDemoPassword(cred) || fillingEmail.value) return

  fillingEmail.value = cred.email
  try {
    // Pequeña pausa para el feedback visual
    await new Promise(resolve => setTimeout(resolve, 200))

    const creds = { email: cred.email, password: cred.password as string }
    rememberUsed(cred.email)

    // En ambos modos se cierra el panel: al entrar, la página muestra su
    // propio estado de carga; si falla, el formulario ya queda rellenado.
    closeModal()
    if (props.autoLogin) emit('autoLogin', creds)
    else emit('fillCredentials', creds)
  } finally {
    fillingEmail.value = null
  }
}

const handleKeydown = (e: KeyboardEvent) => {
  if (!isAvailable.value) return
  if (e.key === 'Escape' && isOpen.value) { closeModal(); return }
  if (e.ctrlKey && e.key.toLowerCase() === 'd') {
    e.preventDefault()
    toggleModal()
  }
}

onMounted(() => { document.addEventListener('keydown', handleKeydown) })
onUnmounted(() => { document.removeEventListener('keydown', handleKeydown) })
</script>

<style scoped>
.scrollbar-custom {
  scrollbar-width: thin;
  scrollbar-color: rgb(251 146 60) rgb(254 243 199);
}

.scrollbar-custom::-webkit-scrollbar {
  width: 8px;
}

.scrollbar-custom::-webkit-scrollbar-track {
  background: rgb(254 243 199);
  border-radius: 4px;
  margin: 4px;
}

.scrollbar-custom::-webkit-scrollbar-thumb {
  background: rgb(251 146 60);
  border-radius: 4px;
  border: 1px solid rgb(254 215 170);
}

.scrollbar-custom::-webkit-scrollbar-thumb:hover {
  background: rgb(249 115 22);
}

.scrollbar-custom::-webkit-scrollbar-corner {
  background: rgb(254 243 199);
  border-radius: 4px;
}
</style>
