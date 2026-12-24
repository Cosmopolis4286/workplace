<template>
  <div>
    <PageHeader
      title="Configuración"
      description="Tus avisos, tu seguridad y, si vendes, tu negocio"
      :icon="CogIcon"
    />

    <SectionTabs v-model="activeTab" :tabs="tabs" label="Secciones de configuración" />

    <!-- Error de guardado: queda fijo (y descartable) hasta que se resuelva. -->
    <div
      v-if="error"
      class="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center gap-3 text-red-700"
      role="alert"
    >
      <ExclamationTriangleIcon class="h-5 w-5 flex-shrink-0" />
      <span class="text-sm font-medium">{{ error }}</span>
      <button class="ml-auto text-red-400 hover:text-red-600" aria-label="Cerrar aviso" @click="error = null">
        <XMarkIcon class="h-4 w-4" />
      </button>
    </div>

    <!-- ═══ Cuenta y avisos: toda cuenta ═══════════════════════════════════ -->
    <section v-show="activeTab === 'cuenta'" role="tabpanel" aria-labelledby="tab-cuenta" class="space-y-6">
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <NotificationPreferencesCard :is-seller="isSeller" />

        <div id="telegram" class="scroll-mt-24">
          <TelegramAlertsCard />
        </div>

        <!-- Avisos del negocio (pedidos, stock bajo, reseñas): se guardan en
             los settings del comercio / profesional. -->
        <BusinessNotificationsCard
          v-if="isSeller && !loading"
          :commerce-settings="commerceSettings"
          :freelancer-settings="freelancerSettings"
          :show-commerce="hasCommerce"
          :show-freelancer="showFreelancerNotifications"
          @save="saveNotificationSettings"
        />
      </div>

    </section>

    <!-- ═══ Seguridad: toda cuenta ═════════════════════════════════════════ -->
    <section v-if="seen.has('seguridad')" v-show="activeTab === 'seguridad'" role="tabpanel" aria-labelledby="tab-seguridad" class="space-y-6">
      <SecurityChecklistCard :input="securityInput" anchor-base="/profile?seccion=seguridad" />

      <!-- 2FA (todos los roles) y bloqueo de la app (app nativa). -->
      <div id="two-factor" class="scroll-mt-24 space-y-3">
        <p
          v-if="route.query.activar === '2fa' && !user?.twoFactorEnabled"
          class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
        >
          Para usar el panel de administración la plataforma exige la verificación en dos pasos. Actívala aquí y vuelve a
          entrar.
        </p>
        <TwoFactorSettings />
      </div>
      <AppLockCard @toggled="showToast" />

      <div class="card-premium p-6 flex items-center justify-between gap-4">
        <div class="min-w-0">
          <h3 class="font-bold text-gray-900">Contraseña, sesiones y alertas</h3>
          <p class="text-sm text-gray-500">Cambia tu contraseña, revisa dónde tienes la sesión abierta y mira las alertas de tu cuenta.</p>
        </div>
        <NuxtLink to="/profile?seccion=seguridad" class="flex-shrink-0 text-sm font-semibold text-workplace-red hover:underline">
          Abrir
        </NuxtLink>
      </div>
    </section>

    <!-- ═══ Privacidad: toda cuenta ════════════════════════════════════════ -->
    <section v-if="seen.has('privacidad')" v-show="activeTab === 'privacidad'" role="tabpanel" aria-labelledby="tab-privacidad">
      <PrivacyCard :user="user" :store="hasCommerce ? commerce : null" />
    </section>

    <!-- ═══ Mi negocio: quien vende ═══════════════════════════════════════ -->
    <section v-if="isSeller && seen.has('negocio')" v-show="activeTab === 'negocio'" role="tabpanel" aria-labelledby="tab-negocio">
      <div v-if="loading" class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div v-for="i in 4" :key="i" class="card-premium p-6 animate-pulse">
          <div class="h-6 bg-gray-200 rounded-lg w-1/2 mb-6" />
          <div class="space-y-4">
            <div class="h-10 bg-gray-200 rounded-xl" />
            <div class="h-10 bg-gray-200 rounded-xl" />
          </div>
        </div>
      </div>
      <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <CommerceInfoCard
          v-if="hasCommerce && commerce"
          :commerce="commerce"
          :saving="saving === 'commerce'"
          @save="saveCommerceInfo"
        />

        <StoreSlugCard
          v-if="hasCommerce && commerce"
          :slug-owner="commerce"
          :saving="saving === 'slug'"
          :check-slug-availability="checkSlugAvailability"
          @save="saveCommerceSlug"
        />

        <!-- Perfil = quién eres, tienda = dónde compras: una sola dirección de
             perfil por persona (/p/tu-usuario), aparte de la de la tienda. -->
        <section v-if="showProfessionalSlug" class="card-premium p-6">
          <h3 class="text-base font-bold text-gray-900">Tu perfil público</h3>
          <p class="mt-1 text-sm text-gray-600">
            Es quién eres: tu presentación, servicios, publicaciones y reseñas. Tiene una sola dirección, la de tu nombre de usuario.
          </p>
          <p v-if="user?.username" class="mt-3 break-all rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-800">
            /p/{{ user.username }}
          </p>
          <div class="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <NuxtLink v-if="user?.username" :to="`/p/${user.username}`" class="font-semibold text-workplace-red hover:underline">Ver mi perfil</NuxtLink>
            <NuxtLink to="/profile" class="font-semibold text-workplace-red hover:underline">
              {{ user?.username ? 'Cambiar mi nombre de usuario' : 'Elegir mi nombre de usuario' }}
            </NuxtLink>
          </div>
          <p v-if="hasCommerce" class="mt-3 text-xs text-gray-500">
            Tu tienda (dónde compras) tiene su propia dirección, más abajo.
          </p>
        </section>

        <FreelancerProfileCard
          v-if="showProfessionalSlug"
          :settings="freelancerSettings"
          :saving="saving === 'freelancerProfile'"
          @save="saveFreelancerProfile"
        />

        <LocationSettingsCard
          :latitude="locationOwner?.latitude"
          :longitude="locationOwner?.longitude"
          :saving="saving === 'location'"
          @save="saveLocation"
        />
      </div>
    </section>

    <!-- ═══ Ventas y cobros: quien vende ══════════════════════════════════ -->
    <section v-if="isSeller && seen.has('ventas')" v-show="activeTab === 'ventas'" role="tabpanel" aria-labelledby="tab-ventas">
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <!-- Cuentas donde sus clientes le pagan directo (pago móvil,
             transferencia, Zelle): todo vendedor, con o sin Commerce. -->
        <SellerPaymentAccountsCard @saved="showToast" />

        <template v-if="!loading && hasCommerce">
          <!-- Moneda, impuesto y métodos de pago: todo comercio. La propina
               sugerida solo se pide en comida. -->
          <PaymentSettingsCard
            :settings="settings"
            :saving="saving === 'payment'"
            :show-tip="isComidaCategory"
            @save="savePaymentSettings"
          />

          <!-- Zonas de envío, envío gratis y retiro: todo comercio (una
               bodega también reparte). Los tiempos de cocina, solo comida. -->
          <OperationsSettingsCard
            :settings="commerceSettings"
            :saving="saving === 'operations'"
            :show-times="isComidaCategory"
            @save="saveOperationSettings"
          />
        </template>

        <!-- Financiamiento (Cashea / Krece) — /bnpl/settings exige HAS_COMMERCE -->
        <BnplSettingsSection v-if="hasCommerce && bnplEnabled" />
      </div>
    </section>

    <!-- ═══ Protección del negocio: comercio ══════════════════════════════ -->
    <section v-if="hasCommerce && seen.has('proteccion')" v-show="activeTab === 'proteccion'" role="tabpanel" aria-labelledby="tab-proteccion">
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <PriceGuardSettingsCard
          v-if="!loading"
          :settings="commerceSettings"
          :saving="saving === 'priceGuard'"
          @save="savePriceGuardSettings"
        />
        <!-- Carga sus propios datos (/alert-rules, exige HAS_COMMERCE) -->
        <AlertRulesSettingsCard />
      </div>
    </section>

    <!-- ═══ Este dispositivo: preferencias locales ════════════════════════ -->
    <section v-if="seen.has('dispositivo')" v-show="activeTab === 'dispositivo'" role="tabpanel" aria-labelledby="tab-dispositivo">
      <p class="mb-4 text-sm text-gray-500">
        Estas opciones se guardan en este dispositivo y no cambian tu cuenta.
      </p>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <UserPreferencesCard @saved="showToast" />
        <DataSaverCard />
        <HapticsCard />
        <LocationPreferenceCard @saved="showToast" />
        <LocalDataCard @cleared="showToast" />
        <AboutCard :email="user?.email" :role-label="roleLabel" />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { ref, reactive, computed, watch, onMounted, nextTick } from 'vue'
import {
  CogIcon,
  ExclamationTriangleIcon,
  XMarkIcon,
  BellAlertIcon,
  BuildingStorefrontIcon,
  BanknotesIcon,
  ShieldCheckIcon,
  DevicePhoneMobileIcon,
  LockClosedIcon,
  EyeIcon,
} from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import SectionTabs, { type SectionTab } from '~/components/ui/SectionTabs.vue'
import TwoFactorSettings from '~/components/settings/TwoFactorSettings.vue'
import BnplSettingsSection from '~/components/settings/BnplSettingsSection.vue'
import NotificationPreferencesCard from '~/components/settings/NotificationPreferencesCard.vue'
import UserPreferencesCard from '~/components/settings/UserPreferencesCard.vue'
import DataSaverCard from '~/components/settings/DataSaverCard.vue'
import HapticsCard from '~/components/settings/HapticsCard.vue'
import TelegramAlertsCard from '~/components/settings/TelegramAlertsCard.vue'
import LocationPreferenceCard from '~/components/settings/LocationPreferenceCard.vue'
import LocalDataCard from '~/components/settings/LocalDataCard.vue'
import AboutCard from '~/components/settings/AboutCard.vue'
import CommerceInfoCard, { type CommerceInfoForm } from '~/components/settings/CommerceInfoCard.vue'
import StoreSlugCard from '~/components/settings/StoreSlugCard.vue'
import FreelancerProfileCard, { type FreelancerProfileForm } from '~/components/settings/FreelancerProfileCard.vue'
import BusinessNotificationsCard from '~/components/settings/BusinessNotificationsCard.vue'
import PaymentSettingsCard from '~/components/settings/PaymentSettingsCard.vue'
import OperationsSettingsCard from '~/components/settings/OperationsSettingsCard.vue'
import PriceGuardSettingsCard from '~/components/settings/PriceGuardSettingsCard.vue'
import LocationSettingsCard from '~/components/settings/LocationSettingsCard.vue'
import AlertRulesSettingsCard from '~/components/settings/AlertRulesSettingsCard.vue'
import AppLockCard from '~/components/settings/AppLockCard.vue'
import PrivacyCard from '~/components/settings/PrivacyCard.vue'
import SecurityChecklistCard from '~/components/profile/SecurityChecklistCard.vue'
import SellerPaymentAccountsCard from '~/components/settings/SellerPaymentAccountsCard.vue'
import { useSettings, type CommerceSettings, type FreelancerSettingsData } from '~/composables/commerce/useSettings'
import { useAuth } from '~/composables/auth/useAuth'
import { usePermissions } from '~/composables/users/usePermissions'
import { useProfileContext } from '~/composables/users/useProfileContext'
import { useFeatures } from '~/composables/core/useFeatures'
import { useToast } from '~/composables/ui/useToast'

const toast = useToast()
const { features: platformFeatures } = useFeatures()
const bnplEnabled = computed(() => platformFeatures.value.bnpl)

const { user } = useAuth()
// Resumen de seguridad (pestaña Seguridad).
const securityInput = computed(() => ({
  emailVerified: user.value?.emailVerified,
  phoneVerified: !!user.value?.phoneVerifiedAt,
  twoFactorEnabled: user.value?.twoFactorEnabled,
}))
const route = useRoute()
const router = useRouter()
const { userCategory } = usePermissions()
const role = computed(() => user.value?.role ?? 'NORMAL')
const { hasCapability } = useProfileContext()

// La configuración de negocio se carga para cualquier PROFESIONAL (el backend
// decide qué le devuelve según sus capacidades); el resto de cuentas solo
// tiene la parte personal.
const isProfesional = computed(() => role.value === 'PROFESIONAL')
// HAS_COMMERCE — mismo hecho que exige el backend (CapabilityGuard) en
// /settings/commerce, /settings/price-guard, /alert-rules…
const hasCommerce = computed(() => hasCapability('HAS_COMMERCE'))
// Perfil público (/p/:username) y bio/redes: perfil profesional, con o sin Commerce.
const showProfessionalSlug = computed(() => hasCapability('HAS_PROFESSIONAL_PROFILE'))
// Vende algo (productos o servicios): ve las secciones de negocio.
const isSeller = computed(() => isProfesional.value && (hasCommerce.value || hasCapability('HAS_PROFESSIONAL_PROFILE')))
// Sin Commerce los settings son siempre FreelancerSettings; con Commerce,
// solo si además tiene perfil profesional (híbrido).
const showFreelancerNotifications = computed(() => !hasCommerce.value || hasCapability('HAS_PROFESSIONAL_PROFILE'))
// Tiempos de cocina y propina: solo comida.
const isComidaCategory = computed(() => userCategory.value === 'Comida')
const roleLabel = computed(() => ({
  SUPERADMIN: 'Super Administrador',
  ADMIN: 'Administrador',
  PROFESIONAL: 'Profesional',
  NORMAL: 'Usuario',
} as Record<string, string>)[role.value] ?? role.value)

// ─── Pestañas ────────────────────────────────────────────────────────────────
type TabId = 'cuenta' | 'seguridad' | 'privacidad' | 'negocio' | 'ventas' | 'proteccion' | 'dispositivo'

const tabs = computed<SectionTab[]>(() => {
  const list: (SectionTab & { id: TabId })[] = [
    { id: 'cuenta', label: 'Avisos', icon: BellAlertIcon },
    { id: 'seguridad', label: 'Seguridad', icon: LockClosedIcon },
    { id: 'privacidad', label: 'Privacidad', icon: EyeIcon },
  ]
  if (isSeller.value) {
    list.push({ id: 'negocio', label: 'Mi negocio', icon: BuildingStorefrontIcon })
    list.push({ id: 'ventas', label: 'Ventas y cobros', icon: BanknotesIcon })
  }
  if (hasCommerce.value) list.push({ id: 'proteccion', label: 'Protección', icon: ShieldCheckIcon })
  list.push({ id: 'dispositivo', label: 'Este dispositivo', icon: DevicePhoneMobileIcon })
  return list
})

const validTab = (id: unknown): id is TabId => tabs.value.some(t => t.id === id)
const requested = Array.isArray(route.query.seccion) ? route.query.seccion[0] : route.query.seccion
// ?activar=2fa (lo manda useApi cuando el panel exige 2FA) y #two-factor abren
// Seguridad y bajan a la tarjeta; antes vivían en la pestaña de avisos.
const wantsTwoFactor = route.query.activar === '2fa' || route.hash === '#two-factor'
const activeTab = ref<TabId>(wantsTwoFactor ? 'seguridad' : validTab(requested) ? requested : 'cuenta')

// Cada sección se monta al visitarla por primera vez y queda montada: el mapa
// de ubicación (Leaflet) no se crea dentro de un contenedor oculto, y lo que se
// estaba escribiendo no se pierde al cambiar de pestaña.
const seen = reactive(new Set<TabId>([activeTab.value]))

// La URL refleja la pestaña: se puede compartir y el botón atrás funciona.
watch(activeTab, (id) => {
  seen.add(id)
  router.replace({ query: { ...route.query, seccion: id === 'cuenta' ? undefined : id } })
})
// Si el rol cambia y la pestaña ya no existe, vuelve a la primera.
watch(tabs, () => { if (!validTab(activeTab.value)) activeTab.value = 'cuenta' })

onMounted(() => {
  if (wantsTwoFactor) {
    activeTab.value = 'seguridad'
    nextTick(() => document.getElementById('two-factor')?.scrollIntoView({ behavior: 'smooth' }))
  }
})

// ─── Datos de negocio (backend) ──────────────────────────────────────────────
const {
  commerce,
  settings,
  freelancerSettings: hybridFreelancerSettings,
  loading,
  saving,
  error,
  successMsg,
  loadSettings,
  saveCommerceInfo: saveCommerceInfoApi,
  checkSlugAvailability,
  saveCommerceSlug: saveCommerceSlugApi,
  saveFreelancerProfile: saveFreelancerProfileApi,
  savePaymentSettings: savePaymentSettingsApi,
  saveOperationSettings: saveOperationSettingsApi,
  savePriceGuardSettings: savePriceGuardSettingsApi,
  saveNotificationSettings: saveNotificationSettingsApi,
  saveLocation: saveLocationApi,
} = useSettings()

// `settings` tiene la forma que decide el backend por hasCommerce: con Commerce
// es CommerceSettings; sin él, FreelancerSettingsData.
const commerceSettings = computed(() => (hasCommerce.value ? (settings.value as CommerceSettings | null) : null))
const freelancerSettings = computed(() =>
  hasCommerce.value ? hybridFreelancerSettings.value : (settings.value as FreelancerSettingsData | null)
)
// Ubicación base para el matching: la del Commerce si lo hay, si no la del perfil.
const locationOwner = computed(() => (hasCommerce.value ? commerce.value : freelancerSettings.value))

async function saveCommerceInfo(form: CommerceInfoForm) { await saveCommerceInfoApi(form) }
async function saveCommerceSlug(slug: string) { await saveCommerceSlugApi(slug) }
async function saveFreelancerProfile(form: FreelancerProfileForm) { await saveFreelancerProfileApi(form) }
async function saveLocation(data: { latitude: number; longitude: number }) { await saveLocationApi(data) }
async function savePaymentSettings(form: Record<string, unknown>) { await savePaymentSettingsApi(form) }
async function saveOperationSettings(form: Record<string, unknown>) { await saveOperationSettingsApi(form) }
async function savePriceGuardSettings(form: { targetMarginPct: number; minMarginPct: number }) { await savePriceGuardSettingsApi(form) }
async function saveNotificationSettings(form: Record<string, boolean>) { await saveNotificationSettingsApi(form) }

// ─── Avisos de guardado ──────────────────────────────────────────────────────
// Toast en vez de un banner arriba: el guardado casi siempre ocurre al fondo de
// una tarjeta larga y el mensaje quedaba fuera de pantalla.
function showToast(msg: string) { toast.success(msg) }
watch(successMsg, (msg) => { if (msg) toast.success(msg) })

onMounted(async () => {
  if (isProfesional.value) await loadSettings()
})
</script>
