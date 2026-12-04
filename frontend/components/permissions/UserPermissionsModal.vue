<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4"
      role="dialog"
      aria-modal="true"
      @click.self="$emit('close')"
    >
      <div class="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col">
        <!-- Header -->
        <div class="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 bg-indigo-100 rounded-full flex items-center justify-center">
              <svg class="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
              </svg>
            </div>
            <div>
              <h3 class="text-lg font-semibold text-gray-900">
                Permisos de {{ user.firstName }} {{ user.lastName }}
              </h3>
              <p class="text-sm text-gray-500">{{ user.email }} • Rol: {{ ROLE_LABELS[user.role] }}</p>
            </div>
          </div>
          <div class="flex items-center gap-1">
          <NuxtLink
            v-if="showProfileLink"
            :to="`/users/${user.id}`"
            class="hidden sm:inline-flex px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg"
            @click="$emit('close')"
          >
            Ver ficha
          </NuxtLink>
          <button @click="$emit('close')" class="text-gray-400 hover:text-gray-600 p-1" aria-label="Cerrar">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
          </div>
        </div>

        <div v-if="actionError" class="px-6 py-3 bg-red-50 border-b border-red-100 text-sm text-red-700 flex items-start justify-between gap-3" role="alert">
          <span>{{ actionError }}</span>
          <button class="text-red-500 hover:text-red-700 text-xs underline flex-shrink-0" @click="actionError = null">Cerrar</button>
        </div>

        <div v-if="!canManageThisUser" class="px-6 py-3 bg-amber-50 border-b border-amber-100 text-sm text-amber-800">
          <template v-if="isOwnAccount">
            Estos son tus propios permisos: puedes revisarlos, pero no cambiarlos. Pídeselo a otro administrador; así queda en la auditoría quién los concedió.
          </template>
          <template v-else>
            No tienes permiso para modificar los permisos de este usuario (rol {{ ROLE_LABELS[user.role] }}). Puedes revisar su configuración, pero las acciones de conceder/denegar están deshabilitadas.
          </template>
        </div>

        <!-- Content -->
        <div class="flex-1 overflow-hidden flex">
          <UserPermissionsSidebar
            class="hidden md:block flex-shrink-0 overflow-y-auto"
            :role-permissions-count="rolePermissionsCount"
            :profile-permissions-count="profilePermissionsCount"
            :user-permissions-count="userPermissionsCount"
            :effective-permissions-count="effectivePermissionsCount"
            :has-custom-permissions="hasCustomPermissions"
            :resetting="resetting"
            :can-manage-this-user="canManageThisUser"
            @reset="resetPermissions"
          />

          <!-- Main: Lista de permisos -->
          <div class="flex-1 overflow-hidden flex flex-col">
            <!-- Filtros -->
            <div class="p-4 border-b border-gray-200 space-y-2">
              <!-- Resumen en móvil (la barra lateral no cabe) -->
              <div class="md:hidden flex items-center justify-between gap-2 text-xs text-gray-600">
                <span>{{ effectivePermissionsCount }} concedidos · {{ userPermissionsCount }} personalizados</span>
                <button
                  v-if="hasCustomPermissions && canManageThisUser"
                  class="text-red-600 hover:underline disabled:opacity-50"
                  :disabled="resetting"
                  @click="resetPermissions"
                >
                  Restablecer
                </button>
              </div>
              <input
                v-model="search"
                type="text"
                placeholder="Buscar permiso..."
                class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
              <div class="flex gap-2 flex-wrap">
                <button
                  v-for="filter in filters"
                  :key="filter.value"
                  @click="activeFilter = filter.value"
                  :class="[
                    'px-2 py-1 text-xs rounded-full transition-colors',
                    activeFilter === filter.value
                      ? 'bg-indigo-100 text-indigo-700 font-medium'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  ]"
                >
                  {{ filter.label }}
                  <span class="ml-0.5 opacity-70">{{ filterCounts[filter.value] }}</span>
                </button>
              </div>
            </div>

            <!-- Lista scrollable -->
            <div class="flex-1 overflow-y-auto p-4">
              <div v-if="loading" class="space-y-2">
                <div v-for="i in 5" :key="i" class="h-16 bg-gray-100 rounded-lg animate-pulse"/>
              </div>

              <div v-else-if="loadError" class="text-center py-8">
                <p class="text-sm text-red-600">{{ loadError }}</p>
                <button class="mt-3 text-sm text-indigo-600 hover:underline" @click="loadPermissions">Reintentar</button>
              </div>

              <div v-else-if="filteredPermissions.length === 0" class="text-center py-8 text-gray-400">
                No se encontraron permisos
              </div>

              <div v-else class="space-y-5">
                <section v-for="group in groupedPermissions" :key="group.module">
                <h4 class="sticky top-0 z-10 -mx-4 px-4 py-1.5 bg-white/95 backdrop-blur text-xs font-semibold uppercase tracking-wide text-gray-500 flex items-center justify-between">
                  <span>{{ group.module }}</span>
                  <span class="font-normal normal-case tracking-normal text-gray-400">{{ group.granted }}/{{ group.items.length }} concedidos</span>
                </h4>
                <div class="space-y-2">
                <UserPermissionCard
                  v-for="perm in group.items"
                  :key="perm.permissionId"
                  :perm="perm"
                  :saving="saving === perm.permissionId"
                  :can-manage-this-user="canManageThisUser"
                  :action-active="activeAction?.permissionId === perm.permissionId"
                  :action-type="activeAction?.permissionId === perm.permissionId ? activeAction.type : undefined"
                  :action-reason="actionReason"
                  :action-expires-at="actionExpiresAt"
                  :format-date="formatDate"
                  @start-action="(type) => startAction(perm, type)"
                  @cancel-action="activeAction = null"
                  @confirm-action="confirmAction"
                  @remove="removeUserPermission(perm.permissionId)"
                  @update:action-reason="actionReason = $event"
                  @update:action-expires-at="actionExpiresAt = $event"
                />
                </div>
                </section>
              </div>
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div class="flex justify-end gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50">
          <button
            @click="$emit('close')"
            class="px-4 py-2 text-sm text-gray-600 border border-gray-300 rounded-lg hover:bg-white transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  </Teleport>

  <ResetPermissionsConfirmModal
    :show="showResetConfirm"
    :resetting="resetting"
    @close="showResetConfirm = false"
    @confirm="confirmResetPermissions"
  />
</template>

<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import type { PermissionsUser, UserPermission } from '~/composables/users/useUserPermissions'
import { ROLE_LABELS } from '~/config/roles.config'
import UserPermissionsSidebar from '~/components/permissions/UserPermissionsSidebar.vue'
import UserPermissionCard from '~/components/permissions/UserPermissionCard.vue'
import ResetPermissionsConfirmModal from '~/components/permissions/ResetPermissionsConfirmModal.vue'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'

interface Props {
  // Solo se usan estos campos: el modal se abre desde el listado de
  // permisos, la tabla de usuarios o la ficha, cada uno con su propio tipo.
  user: Pick<PermissionsUser, 'id' | 'firstName' | 'lastName' | 'email' | 'role'>
  isOpen: boolean
  // Ocultar "Ver ficha" cuando el modal ya se abre desde la ficha.
  showProfileLink?: boolean
}

const props = withDefaults(defineProps<Props>(), { showProfileLink: true })
const emit = defineEmits<{
  close: []
  saved: []
}>()

const { getUserPermissions, updateUserPermission, removeUserPermission: apiRemoveUserPermission, resetUserPermissions: apiResetUserPermissions } = useUserPermissions()
const { canManage } = useRoleHierarchy()
// El backend (PermissionsService.validateUserAccess) ya rechaza esto con
// 403 — replicado aquí solo para no ofrecer una acción que sabemos que
// será rechazada (ver FRONTEND_AUDIT.md).
const canManageThisUser = computed(() => canManage(props.user))
const { user: currentUser } = useAuth()
const isOwnAccount = computed(() => props.user.id === currentUser.value?.id)

const loading = ref(false)
const loadError = ref<string | null>(null)
const actionError = ref<string | null>(null)
const saving = ref<string | null>(null)
const resetting = ref(false)
const showResetConfirm = ref(false)
const permissions = ref<UserPermission[]>([])
const search = ref('')
const activeFilter = ref<'all' | 'granted' | 'denied' | 'role' | 'profile' | 'custom'>('all')

const activeAction = ref<{ permissionId: string; type: 'grant' | 'deny' } | null>(null)
const actionReason = ref('')
const actionExpiresAt = ref('')

const filters: { value: typeof activeFilter.value; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'granted', label: 'Concedidos' },
  { value: 'denied', label: 'Denegados' },
  { value: 'role', label: 'Del rol' },
  { value: 'profile', label: 'Del perfil' },
  { value: 'custom', label: 'Personalizados' },
]

const hasCustomPermissions = computed(() =>
  permissions.value.some(p => p.userGranted !== null)
)

const rolePermissionsCount = computed(() =>
  permissions.value.filter(p => p.roleGranted && p.userGranted === null).length
)

const profilePermissionsCount = computed(() =>
  permissions.value.filter(p => p.profileGranted && p.userGranted === null).length
)

const userPermissionsCount = computed(() =>
  permissions.value.filter(p => p.userGranted !== null).length
)

const effectivePermissionsCount = computed(() =>
  permissions.value.filter(p => p.effectiveGranted).length
)

function matchesFilter(p: UserPermission, f: typeof activeFilter.value) {
  switch (f) {
    case 'granted': return p.effectiveGranted
    case 'denied': return !p.effectiveGranted && p.userGranted !== null
    case 'role': return p.source === 'role'
    case 'profile': return p.source === 'profile'
    case 'custom': return p.userGranted !== null
    default: return true
  }
}

const filterCounts = computed(() =>
  Object.fromEntries(filters.map(f => [f.value, permissions.value.filter(p => matchesFilter(p, f.value)).length])) as Record<typeof activeFilter.value, number>,
)

// Agrupado por módulo: es más fácil revisar "qué puede hacer en Pedidos"
// que una lista plana de decenas de permisos.
const groupedPermissions = computed(() => {
  const groups = new Map<string, UserPermission[]>()
  for (const p of filteredPermissions.value) {
    const list = groups.get(p.module) ?? []
    list.push(p)
    groups.set(p.module, list)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([module, items]) => ({ module, items, granted: items.filter(i => i.effectiveGranted).length }))
})

const filteredPermissions = computed(() => {
  let result = permissions.value

  // Filtrar por búsqueda
  if (search.value) {
    const q = search.value.toLowerCase()
    result = result.filter(p =>
      p.label.toLowerCase().includes(q) ||
      p.key.toLowerCase().includes(q) ||
      p.module.toLowerCase().includes(q)
    )
  }

  // Filtrar por tipo
  result = result.filter(p => matchesFilter(p, activeFilter.value))

  return result
})

function formatDate(date: string) {
  return new Date(date).toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

async function loadPermissions() {
  const userId = props.user.id
  loading.value = true
  loadError.value = null
  try {
    const result = await getUserPermissions(userId)
    if (userId === props.user.id) permissions.value = result.allPermissions
  } catch (e: unknown) {
    if (userId === props.user.id) {
      permissions.value = []
      loadError.value = getApiErrorMessage(e, 'No se pudieron cargar los permisos de este usuario')
    }
  } finally {
    if (userId === props.user.id) loading.value = false
  }
}

function startAction(perm: UserPermission, type: 'grant' | 'deny') {
  activeAction.value = { permissionId: perm.permissionId, type }
  actionReason.value = ''
  actionExpiresAt.value = ''
}

async function confirmAction() {
  if (!activeAction.value) return
  const { permissionId, type } = activeAction.value
  saving.value = permissionId
  actionError.value = null
  try {
    await updateUserPermission(props.user.id, {
      permissionId,
      granted: type === 'grant',
      reason: actionReason.value.trim() || undefined,
      expiresAt: actionExpiresAt.value || undefined,
    })
    activeAction.value = null
    await loadPermissions()
    emit('saved')
  } catch (e: unknown) {
    actionError.value = getApiErrorMessage(e, 'No se pudo guardar el permiso')
  } finally {
    saving.value = null
  }
}

async function removeUserPermission(permissionId: string) {
  saving.value = permissionId
  actionError.value = null
  try {
    await apiRemoveUserPermission(props.user.id, permissionId)
    await loadPermissions()
    emit('saved')
  } catch (e: unknown) {
    actionError.value = getApiErrorMessage(e, 'No se pudo quitar el permiso personalizado')
  } finally {
    saving.value = null
  }
}

function resetPermissions() {
  showResetConfirm.value = true
}

async function confirmResetPermissions() {
  resetting.value = true
  actionError.value = null
  try {
    await apiResetUserPermissions(props.user.id)
    await loadPermissions()
    emit('saved')
  } catch (e: unknown) {
    actionError.value = getApiErrorMessage(e, 'No se pudieron restablecer los permisos')
  } finally {
    resetting.value = false
    showResetConfirm.value = false
  }
}

// Esc cierra el modal (salvo el de confirmar restablecimiento, que va encima).
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.isOpen && !showResetConfirm.value) emit('close')
}
if (import.meta.client) document.addEventListener('keydown', onKeydown)
onBeforeUnmount(() => { if (import.meta.client) document.removeEventListener('keydown', onKeydown) })

// immediate: el modal suele montarse ya abierto (v-if + isOpen a la vez);
// sin esto no cargaba nada y mostraba "No se encontraron permisos".
watch(() => [props.isOpen, props.user.id] as const, ([open]) => {
  if (!open) return
  search.value = ''
  activeFilter.value = 'all'
  activeAction.value = null
  actionError.value = null
  loadPermissions()
}, { immediate: true })
</script>
