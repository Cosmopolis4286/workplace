<template>
  <div>
    <PageHeader
      title="Mi Perfil"
      description="Tus datos, tu seguridad y cómo te ven los demás"
      :icon="UserCircleIcon"
    >
      <template #actions>
        <NuxtLink
          to="/settings"
          class="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-gray-200 text-gray-700 font-semibold rounded-xl shadow-sm hover:shadow-md hover:border-workplace-red/30 hover:text-workplace-red transition-all duration-200"
        >
          <Cog6ToothIcon class="h-5 w-5" />
          Configuración
        </NuxtLink>
      </template>
    </PageHeader>

    <!-- Loading skeleton -->
    <div v-if="loadingProfile" class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div class="card-premium p-6 animate-pulse">
        <div class="flex flex-col items-center space-y-4">
          <div class="h-32 w-32 bg-gray-200 rounded-full" />
          <div class="h-6 w-40 bg-gray-200 rounded" />
          <div class="h-4 w-32 bg-gray-200 rounded" />
        </div>
      </div>
      <div class="lg:col-span-2 space-y-6">
        <div class="card-premium p-6 animate-pulse space-y-4">
          <div class="h-6 w-48 bg-gray-200 rounded" />
          <div class="grid grid-cols-2 gap-4">
            <div v-for="i in 4" :key="i" class="h-12 bg-gray-200 rounded-xl" />
          </div>
        </div>
      </div>
    </div>

    <div v-else class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <!-- Lateral: quién soy y qué me falta -->
      <div class="lg:col-span-1 space-y-6">
        <ProfileAvatarCard
          :user="auth.user.value"
          :commerce-name="auth.commerce.value?.name"
          :avatar-url="avatarUrl"
          :user-initials="userInitials"
          :full-name="fullName"
          :uploading-avatar="uploadingAvatar"
          :is-commerce="isCommerce"
          :role-style="roleStyle"
          :kyc-badge="kycBadge"
          @upload-avatar="triggerAvatarInput"
        />
        <ProfileCompletenessCard :user="completenessInput" @step="onStep" />
      </div>

      <!-- Contenido por secciones -->
      <div class="lg:col-span-2 min-w-0">
        <SectionTabs v-model="activeTab" :tabs="tabs" label="Secciones del perfil" />

        <!-- Avisos de guardado: fijos arriba para que se vean desde cualquier tarjeta -->
        <div class="space-y-3 mb-6 empty:hidden" aria-live="polite">
          <transition name="fade">
            <div v-if="successMsg" class="flex items-center gap-3 px-4 py-3 bg-green-50 border border-green-200 rounded-xl text-green-800 text-sm font-medium">
              <CheckCircleIcon class="h-5 w-5 flex-shrink-0" />
              {{ successMsg }}
            </div>
          </transition>
          <transition name="fade">
            <div v-if="errorMsg" class="flex items-center gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm font-medium" role="alert">
              <ExclamationCircleIcon class="h-5 w-5 flex-shrink-0" />
              {{ errorMsg }}
            </div>
          </transition>
        </div>

        <section v-show="activeTab === 'datos'" role="tabpanel" aria-labelledby="tab-datos" class="space-y-6">
          <ProfilePersonalInfoCard @success="showSuccess" @error="showError" />
        </section>

        <section v-if="seen.has('seguridad')" v-show="activeTab === 'seguridad'" role="tabpanel" aria-labelledby="tab-seguridad" class="space-y-6">
          <SecurityChecklistCard :input="securityInput" />
          <ProfileEmailVerificationCard id="email-verification" class="scroll-mt-24" @success="showSuccess" @error="showError" />
          <ProfilePasswordCard @success="showSuccess" @error="showError" />
          <ProfilePhoneVerificationCard id="phone-verification" @success="showSuccess" @error="showError" />

          <!-- 2FA se gestiona en Configuración; aquí solo su estado. -->
          <div class="card-premium p-6">
            <div class="flex items-center justify-between gap-4">
              <div class="flex items-center min-w-0">
                <div class="p-3 bg-gradient-to-br from-emerald-500 to-emerald-600 rounded-xl shadow-lg mr-3">
                  <ShieldCheckIcon class="h-6 w-6 text-white" />
                </div>
                <div class="min-w-0">
                  <h3 class="text-xl font-bold text-gray-900">Verificación en dos pasos</h3>
                  <p class="text-sm" :class="auth.user.value?.twoFactorEnabled ? 'text-green-700' : 'text-gray-500'">
                    {{ auth.user.value?.twoFactorEnabled ? 'Activada: tu cuenta tiene una protección extra.' : 'Desactivada. Actívala para proteger tu cuenta.' }}
                  </p>
                </div>
              </div>
              <NuxtLink to="/settings#two-factor" class="flex-shrink-0 text-sm font-semibold text-workplace-red hover:underline">
                {{ auth.user.value?.twoFactorEnabled ? 'Administrar' : 'Activar' }}
              </NuxtLink>
            </div>
          </div>

          <ProfileSessionsCard @success="showSuccess" @error="showError" />
          <SecurityAlertsCard @success="showSuccess" @error="showError" />
        </section>

        <section v-if="seen.has('perfiles')" v-show="activeTab === 'perfiles'" role="tabpanel" aria-labelledby="tab-perfiles" class="space-y-6">
          <ProfileActivationsCard @success="showSuccess" @error="showError" />
        </section>

        <section v-if="seen.has('personalizar')" v-show="activeTab === 'personalizar'" role="tabpanel" aria-labelledby="tab-personalizar" class="space-y-6">
          <ProfileQuickAccessCard />
          <ProfileQuickActionsCard />
        </section>

        <section v-if="seen.has('riesgo')" v-show="activeTab === 'riesgo'" role="tabpanel" aria-labelledby="tab-riesgo" class="space-y-6">
          <ProfileDeleteAccountCard id="delete-account" @error="showError" />
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { ref, reactive, computed, watch, onMounted, nextTick } from 'vue'
import {
  UserCircleIcon,
  CheckCircleIcon,
  CheckBadgeIcon,
  ExclamationCircleIcon,
  ClockIcon,
  ShieldExclamationIcon,
  ShieldCheckIcon,
  Cog6ToothIcon,
  IdentificationIcon,
  UsersIcon,
  SparklesIcon,
  ExclamationTriangleIcon,
} from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import SectionTabs, { type SectionTab } from '~/components/ui/SectionTabs.vue'
import ProfileCompletenessCard from '~/components/profile/ProfileCompletenessCard.vue'
import ProfileEmailVerificationCard from '~/components/profile/ProfileEmailVerificationCard.vue'
import type { CompletenessAction } from '~/utils/profileCompleteness'
import ProfileAvatarCard from '~/components/profile/ProfileAvatarCard.vue'
import ProfilePersonalInfoCard from '~/components/profile/ProfilePersonalInfoCard.vue'
import ProfilePasswordCard from '~/components/profile/ProfilePasswordCard.vue'
import ProfilePhoneVerificationCard from '~/components/profile/ProfilePhoneVerificationCard.vue'
import ProfileActivationsCard from '~/components/profile/ProfileActivationsCard.vue'
import ProfileSessionsCard from '~/components/profile/ProfileSessionsCard.vue'
import SecurityChecklistCard from '~/components/profile/SecurityChecklistCard.vue'
import SecurityAlertsCard from '~/components/profile/SecurityAlertsCard.vue'
import ProfileQuickAccessCard from '~/components/profile/ProfileQuickAccessCard.vue'
import ProfileQuickActionsCard from '~/components/profile/ProfileQuickActionsCard.vue'
import ProfileDeleteAccountCard from '~/components/profile/ProfileDeleteAccountCard.vue'
import { useAuth } from '~/composables/auth/useAuth'
import { useCamera } from '~/composables/core/useCamera'
import { useKyc } from '~/composables/kyc/useKyc'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'

const auth = useAuth()
const { takePhoto } = useCamera()

// ─── Estado de verificación de identidad (KYC) ────────────────────────────────
const { myStatus: kycMyStatus, fetchMyStatus: fetchKycStatus } = useKyc()
onMounted(() => { fetchKycStatus() })

const kycBadge = computed(() => {
  const status = kycMyStatus.value?.kycStatus ?? 'NONE'
  return ({
    NONE: { label: 'Identidad sin verificar', icon: ShieldExclamationIcon, class: 'bg-gray-100 text-gray-500 hover:bg-gray-200' },
    PENDING: { label: 'Verificación en revisión', icon: ClockIcon, class: 'bg-amber-100 text-amber-700 hover:bg-amber-200' },
    APPROVED: { label: 'Identidad verificada', icon: CheckBadgeIcon, class: 'bg-green-100 text-green-700 hover:bg-green-200' },
    REJECTED: { label: 'Verificación rechazada', icon: ExclamationCircleIcon, class: 'bg-red-100 text-red-600 hover:bg-red-200' },
  })[status]
})

// ─── Estado de seguridad (resumen de la pestaña Seguridad) ────────────────────
const securityInput = computed(() => ({
  emailVerified: auth.user.value?.emailVerified,
  phoneVerified: !!auth.user.value?.phoneVerifiedAt,
  twoFactorEnabled: auth.user.value?.twoFactorEnabled,
}))

// ─── Completitud del perfil ───────────────────────────────────────────────────
const completenessInput = computed(() => ({
  avatar: auth.user.value?.avatar,
  phone: auth.user.value?.phone,
  emailVerified: auth.user.value?.emailVerified,
  state: auth.user.value?.state,
  city: auth.user.value?.city,
  username: (auth.user.value as { username?: string } | null)?.username,
  role: auth.user.value?.role,
  kycStatus: kycMyStatus.value?.kycStatus ?? 'NONE',
}))

// ─── Secciones ────────────────────────────────────────────────────────────────
type TabId = 'datos' | 'seguridad' | 'perfiles' | 'personalizar' | 'riesgo'
const route = useRoute()
const router = useRouter()

const tabs = computed<SectionTab[]>(() => [
  { id: 'datos', label: 'Datos', icon: IdentificationIcon },
  { id: 'seguridad', label: 'Seguridad', icon: ShieldCheckIcon, badge: auth.user.value && !auth.user.value.emailVerified ? '!' : undefined },
  { id: 'perfiles', label: 'Perfiles', icon: UsersIcon },
  { id: 'personalizar', label: 'Personalizar', icon: SparklesIcon },
  { id: 'riesgo', label: 'Zona de riesgo', icon: ExclamationTriangleIcon, danger: true },
])
const TAB_IDS: TabId[] = ['datos', 'seguridad', 'perfiles', 'personalizar', 'riesgo']
const one = (v: unknown) => (Array.isArray(v) ? v[0] : v)

// Enlaces de otras pantallas: ?seccion= (nuevo), ?tab= (quick-access, quick-actions,
// delete-account) y #phone-verification siguen llevando al lugar correcto.
function initialTab(): TabId {
  const seccion = one(route.query.seccion)
  if (TAB_IDS.includes(seccion as TabId)) return seccion as TabId
  const legacy = one(route.query.tab)
  if (legacy === 'quick-access' || legacy === 'quick-actions') return 'personalizar'
  if (legacy === 'delete-account') return 'riesgo'
  if (route.hash === '#phone-verification') return 'seguridad'
  return 'datos'
}
const activeTab = ref<TabId>(initialTab())
// Cada sección se monta al visitarla y queda montada: no se pierde lo escrito.
const seen = reactive(new Set<TabId>([activeTab.value]))
watch(activeTab, (id) => {
  seen.add(id)
  router.replace({ query: { ...route.query, tab: undefined, seccion: id === 'datos' ? undefined : id } })
})

function goToSection(section: 'datos' | 'seguridad' | 'perfiles') {
  activeTab.value = section
  nextTick(() => document.getElementById(`tab-${section}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
}

async function onStep(action: CompletenessAction) {
  if (action.type === 'avatar') return triggerAvatarInput()
  if (action.type === 'section') return goToSection(action.section)
  await navigateTo(action.to)
}

// ─── State ────────────────────────────────────────────────────────────────────
const loadingProfile = ref(false)
const uploadingAvatar = ref(false)
const avatarPreview = ref<string | null>(null)
const successMsg = ref('')
const errorMsg = ref('')
let successTimer: ReturnType<typeof setTimeout> | null = null

const roleStyle = computed(() => {
  const ROLE_STYLES: Record<string, { label: string; badge: string }> = {
    SUPERADMIN: { label: 'Super Administrador', badge: 'bg-red-100 text-red-800' },
    ADMIN: { label: 'Administrador', badge: 'bg-purple-100 text-purple-800' },
    PROFESIONAL: { label: 'Profesional', badge: 'bg-blue-100 text-blue-800' },
    NORMAL: { label: 'Usuario', badge: 'bg-gray-100 text-gray-700' },
  }
  return ROLE_STYLES[auth.user.value?.role ?? 'NORMAL'] ?? ROLE_STYLES.NORMAL
})
// "Freelancer" acá = PROFESIONAL SIN Commerce: misma condición con la que el
// backend elige la estrategia de datos (HAS_COMMERCE). Un profesional que
// vende producto ("opción 2") tiene Commerce y recibe datos de pedidos.
const { hasCapability } = useProfileContext()
const isCommerce = computed(() => hasCapability('HAS_COMMERCE'))

const fullName = computed(() => {
  const u = auth.user.value
  if (!u) return ''
  return `${u.firstName} ${u.lastName}`.trim()
})

const userInitials = computed(() => {
  const u = auth.user.value
  if (!u) return '?'
  return `${u.firstName?.[0] ?? ''}${u.lastName?.[0] ?? ''}`.toUpperCase()
})

const { getAssetUrl } = useAssetUrl()
const avatarUrl = computed(() => {
  if (avatarPreview.value) return avatarPreview.value
  return getAssetUrl(auth.user.value?.avatar)
})

// ─── Helpers ──────────────────────────────────────────────────────────────────
function showSuccess(msg: string) {
  errorMsg.value = ''
  successMsg.value = msg
  if (successTimer) clearTimeout(successTimer)
  successTimer = setTimeout(() => { successMsg.value = '' }, 4000)
}

function showError(err: unknown) {
  successMsg.value = ''
  errorMsg.value = getApiErrorMessage(err, 'Ocurrió un error inesperado')
  if (successTimer) clearTimeout(successTimer)
  successTimer = setTimeout(() => { errorMsg.value = '' }, 6000)
}

// ─── Avatar ───────────────────────────────────────────────────────────────────
async function triggerAvatarInput() {
  const file = await takePhoto()
  if (!file) return

  // Preview local
  const reader = new FileReader()
  reader.onload = (e) => { avatarPreview.value = e.target?.result as string }
  reader.readAsDataURL(file)

  uploadingAvatar.value = true
  try {
    await auth.uploadAvatar(file)
    avatarPreview.value = null // usar la URL del servidor ya persistida
    showSuccess('Foto de perfil actualizada')
  } catch (err) {
    avatarPreview.value = null
    showError(err)
  } finally {
    uploadingAvatar.value = false
  }
}

// ─── Lifecycle ────────────────────────────────────────────────────────────────
onMounted(async () => {
  if (!auth.user.value) {
    loadingProfile.value = true
    await auth.fetchProfile()
    loadingProfile.value = false
  }

  // Enlaces ?tab=quick-access|quick-actions|delete-account: ya abrieron su
  // sección (initialTab); falta bajar hasta la tarjeta.
  const legacy = one(route.query.tab)
  const target = legacy === 'quick-access' || legacy === 'quick-actions' || legacy === 'delete-account'
    ? (legacy as string)
    : route.hash === '#phone-verification' ? 'phone-verification' : null
  if (target) {
    nextTick(() => setTimeout(() => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150))
  }
})
</script>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
