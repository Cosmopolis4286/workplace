<template>
  <div class="space-y-6">
    <PageHeader
      title="Ajustes de la plataforma"
      description="Configura los requisitos de identidad por operación sin desplegar código."
      :icon="AdjustmentsHorizontalIcon"
      :breadcrumb="[{ label: 'Ajustes de la plataforma' }]"
    />

    <p v-if="error" class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{{ error }}</p>
    <p v-if="success" class="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">{{ success }}</p>

    <section class="card-premium space-y-5 p-6">
      <div>
        <h2 class="font-semibold text-gray-900">Identidad y restricciones</h2>
        <p class="mt-1 text-sm text-gray-500">
          Define el nivel mínimo requerido para cada operación. Los mínimos de seguridad del backend no se pueden reducir.
        </p>
        <p v-if="!isSuperAdmin" class="mt-2 text-xs text-amber-700">Puedes consultar la política; solo SUPERADMIN puede modificarla.</p>
        <p v-if="phoneLevelWithoutSms" class="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Hay operaciones que exigen teléfono verificado, pero el envío de SMS no está activo en el servidor: nadie puede
          verificar su teléfono y esas operaciones quedan bloqueadas. Bájalas a «Cuenta autenticada» o activa Messangi.
        </p>
      </div>

      <div v-for="item in operations" :key="item.key" class="grid gap-2 border-b border-gray-100 pb-4 sm:grid-cols-[minmax(0,1fr)_220px] sm:items-center">
        <div>
          <label :for="item.key" class="text-sm font-medium text-gray-800">{{ item.label }}</label>
          <p class="text-xs text-gray-500">Mínimo de seguridad: {{ levelLabel(item.minimum) }}</p>
          <p v-if="item.key === 'provider.contact'" class="text-xs text-gray-500">
            «Teléfono verificado» pide un código por SMS antes de la primera consulta.
            <span v-if="!phoneVerificationAvailable" class="text-amber-700">Requiere activar el envío de SMS (Messangi).</span>
          </p>
        </div>
        <select
          :id="item.key"
          v-model="policy.operations[item.key]"
          :disabled="!isSuperAdmin || saving"
          class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:bg-gray-100"
        >
          <option
            v-for="level in levels.filter(level => rank[level] >= rank[item.minimum])"
            :key="level"
            :value="level"
            :disabled="level === 'PHONE_VERIFIED' && !phoneVerificationAvailable && policy.operations[item.key] !== level"
          >
            {{ levelLabel(level) }}{{ level === 'PHONE_VERIFIED' && !phoneVerificationAvailable ? ' (requiere SMS)' : '' }}
          </option>
        </select>
      </div>

      <div v-if="isSuperAdmin" class="space-y-2">
        <label for="policy-reason" class="text-sm font-medium text-gray-700">Motivo del cambio (obligatorio)</label>
        <textarea id="policy-reason" v-model="reason" rows="3" maxlength="500" class="w-full rounded-lg border border-gray-300 p-3 text-sm" placeholder="Explica por qué se modifica esta política (mínimo 10 caracteres)." />
        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="text-xs text-gray-500">Cada modificación queda registrada con actor, fecha, valores anterior/nuevo y motivo.</p>
          <button type="button" class="btn-primary" :disabled="saving || reason.trim().length < 10 || phoneLevelWithoutSms" @click="savePolicy">
            {{ saving ? 'Guardando…' : 'Guardar política' }}
          </button>
        </div>
      </div>
    </section>

    <section class="card-premium space-y-4 p-6">
      <div>
        <h2 class="font-semibold text-gray-900">Seguridad del equipo</h2>
        <p class="mt-1 text-sm text-gray-500">
          Exige la verificación en dos pasos (2FA) a administradores y superadministradores para usar el panel. Quien no
          la tenga activa no entra a la administración hasta activarla en Configuración.
        </p>
      </div>
      <div class="flex items-center justify-between gap-4">
        <span class="text-sm text-gray-700">{{ staffTwoFactor ? 'Obligatoria para el equipo' : 'Opcional' }}</span>
        <button
          type="button"
          role="switch"
          aria-label="Exigir 2FA al equipo"
          :aria-checked="staffTwoFactor"
          :disabled="!isSuperAdmin || saving || (!staffTwoFactor && !user?.twoFactorEnabled)"
          class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-50"
          :class="staffTwoFactor ? 'bg-blue-600' : 'bg-gray-300'"
          @click="toggleStaffTwoFactor"
        >
          <span class="inline-block h-4 w-4 transform rounded-full bg-white transition-transform" :class="staffTwoFactor ? 'translate-x-6' : 'translate-x-1'" />
        </button>
      </div>
      <p v-if="isSuperAdmin && !staffTwoFactor && !user?.twoFactorEnabled" class="text-xs text-amber-700">
        Para activarla primero activa tu propia verificación en dos pasos en
        <NuxtLink to="/settings?activar=2fa" class="underline font-semibold">Configuración</NuxtLink>: así no te quedas fuera.
      </p>
    </section>

    <section class="card-premium space-y-4 p-6">
      <div>
        <h2 class="font-semibold text-gray-900">Nexo Comunidad</h2>
        <p class="mt-1 text-sm text-gray-500">
          Red de utilidad por zona (pedidos, ofertas, ventas, avisos y perdidos). Enciéndela cuando haya alguien que
          revise la cola en <NuxtLink to="/community-moderation" class="underline font-semibold">Moderación de Nexo</NuxtLink>.
        </p>
      </div>
      <div class="flex items-center justify-between gap-4">
        <span class="text-sm text-gray-700">{{ communityEnabled ? 'Activa' : 'Apagada' }}</span>
        <button
          type="button"
          role="switch"
          aria-label="Activar Nexo Comunidad"
          :aria-checked="communityEnabled"
          :disabled="!isSuperAdmin || saving"
          class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-50"
          :class="communityEnabled ? 'bg-blue-600' : 'bg-gray-300'"
          @click="toggleCommunity"
        >
          <span class="inline-block h-4 w-4 transform rounded-full bg-white transition-transform" :class="communityEnabled ? 'translate-x-6' : 'translate-x-1'" />
        </button>
      </div>
    </section>

    <section class="card-premium space-y-3 p-6">
      <div>
        <h2 class="font-semibold text-gray-900">Enlace a VTP en Nexo</h2>
        <p class="mt-1 text-sm text-gray-500">
          Dirección https de VTP (transporte). Si la dejas vacía, Nexo no muestra el acceso. Solo se enlaza: no se comparten datos.
        </p>
      </div>
      <form class="flex flex-col gap-2 sm:flex-row" @submit.prevent="saveVtpUrl">
        <input
          v-model="vtpUrl"
          type="url"
          inputmode="url"
          placeholder="https://…"
          aria-label="Enlace a VTP"
          :disabled="!isSuperAdmin || saving"
          class="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm disabled:opacity-50"
        />
        <button type="submit" :disabled="!isSuperAdmin || saving" class="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-700 disabled:opacity-50">Guardar</button>
      </form>
    </section>

    <section class="card-premium space-y-4 p-6">
      <div>
        <h2 class="font-semibold text-gray-900">Contacto público de tiendas</h2>
        <p class="mt-1 text-sm text-gray-500">Control global de teléfono, correo y WhatsApp en páginas públicas.</p>
      </div>
      <div class="flex items-center justify-between gap-4">
        <span class="text-sm text-gray-700">{{ publicContact ? 'Visible' : 'Oculto' }}</span>
        <button
          type="button"
          role="switch"
          :aria-checked="publicContact"
          :disabled="!isSuperAdmin || saving"
          class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-50"
          :class="publicContact ? 'bg-blue-600' : 'bg-gray-300'"
          @click="togglePublicContact"
        >
          <span class="inline-block h-4 w-4 transform rounded-full bg-white transition-transform" :class="publicContact ? 'translate-x-6' : 'translate-x-1'" />
        </button>
      </div>
    </section>

    <section class="card-premium space-y-4 p-6">
      <div>
        <h2 class="font-semibold text-gray-900">App Android (aviso de versión nueva)</h2>
        <p class="mt-1 text-sm text-gray-500">
          Al publicar una APK nueva, escribe aquí su código de versión: la app instalada con un código menor muestra un
          aviso con el botón «Actualizar». El código es el <code>versionCode</code> que imprime el workflow
          «Android Release». Con 0 no se avisa a nadie.
        </p>
      </div>
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="text-sm text-gray-700">
          Último código de versión
          <input v-model.number="androidRelease.latestVersionCode" type="number" min="0" step="1" class="input-field mt-1 w-full" :disabled="!isSuperAdmin || saving" />
        </label>
        <label class="text-sm text-gray-700">
          Nombre que ve el usuario
          <input v-model="androidRelease.latestVersionName" type="text" maxlength="40" placeholder="1.0.20" class="input-field mt-1 w-full" :disabled="!isSuperAdmin || saving" />
        </label>
        <label class="text-sm text-gray-700">
          Mínimo compatible (obligatoria bajo este código)
          <input v-model.number="androidRelease.minVersionCode" type="number" min="0" step="1" class="input-field mt-1 w-full" :disabled="!isSuperAdmin || saving" />
        </label>
        <label class="text-sm text-gray-700">
          Enlace de descarga (https o ruta del sitio)
          <input v-model="androidRelease.downloadUrl" type="text" maxlength="500" class="input-field mt-1 w-full" :disabled="!isSuperAdmin || saving" />
        </label>
      </div>
      <div class="flex justify-end">
        <button type="button" class="btn-primary text-sm" :disabled="!isSuperAdmin || saving || !androidReleaseValid" @click="saveAndroidRelease">
          Guardar versión
        </button>
      </div>
      <p v-if="isSuperAdmin && !androidReleaseValid" class="text-xs text-amber-700">
        Revisa los datos: los códigos son enteros, el mínimo no puede superar al último y el enlace es https o empieza con «/».
      </p>
    </section>

    <section class="card-premium space-y-4 p-6">
      <div>
        <h2 class="font-semibold text-gray-900">App Android (actualización en vivo)</h2>
        <p class="mt-1 text-sm text-gray-500">
          Corrige la web de la app instalada sin reinstalar la APK: el teléfono descarga un paquete, comprueba su suma
          SHA-256 y lo activa en el <strong>siguiente arranque</strong>. Si el paquete nuevo no llega a arrancar, vuelve solo
          al anterior. El workflow «Android Release» genera el paquete y te da estos datos. No cambia código nativo: eso
          sigue necesitando una APK nueva.
        </p>
      </div>
      <label class="flex items-center gap-2 text-sm font-medium text-gray-800">
        <input v-model="androidOta.enabled" type="checkbox" class="h-4 w-4 rounded border-gray-300" :disabled="!isSuperAdmin || saving" />
        Activar actualizaciones en vivo
      </label>
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="text-sm text-gray-700">
          Versión del paquete
          <input v-model="androidOta.version" type="text" maxlength="40" placeholder="1.0.20-ota.7" class="input-field mt-1 w-full" :disabled="!isSuperAdmin || saving" />
        </label>
        <label class="text-sm text-gray-700">
          Enlace del .zip (https o ruta del sitio)
          <input v-model="androidOta.url" type="text" maxlength="500" placeholder="/ota/bundle-1.0.20-ota.7.zip" class="input-field mt-1 w-full" :disabled="!isSuperAdmin || saving" />
        </label>
        <label class="text-sm text-gray-700 sm:col-span-2">
          Suma SHA-256 del .zip (64 caracteres)
          <input v-model="androidOta.checksum" type="text" maxlength="64" class="input-field mt-1 w-full font-mono text-xs" :disabled="!isSuperAdmin || saving" />
        </label>
        <label class="text-sm text-gray-700">
          APK mínima que lo recibe (versionCode)
          <input v-model.number="androidOta.minVersionCode" type="number" min="0" step="1" class="input-field mt-1 w-full" :disabled="!isSuperAdmin || saving" />
        </label>
        <label class="text-sm text-gray-700">
          Porcentaje de teléfonos que lo reciben
          <input v-model.number="androidOta.rolloutPercent" type="number" min="0" max="100" step="1" class="input-field mt-1 w-full" :disabled="!isSuperAdmin || saving" />
        </label>
      </div>
      <p class="text-xs text-gray-500">
        Recomendado: publica primero con 10 %, mira Sentry unas horas y sube a 100 %. Desactivar el interruptor o bajar el
        porcentaje solo frena a quien aún no lo recibió. Para revertir una publicación mala en los teléfonos que ya la
        instalaron, vuelve a publicar el paquete anterior con un nombre de versión nuevo; si el paquete malo ni siquiera
        arranca, el teléfono vuelve solo al anterior.
      </p>
      <div class="flex justify-end">
        <button type="button" class="btn-primary text-sm" :disabled="!isSuperAdmin || saving || !androidOtaValid" @click="saveAndroidOta">
          Guardar actualización en vivo
        </button>
      </div>
      <p v-if="isSuperAdmin && !androidOtaValid" class="text-xs text-amber-700">
        Revisa los datos: con la función activa hacen falta versión, enlace (https o «/») y una suma SHA-256 de 64 caracteres en minúsculas; el porcentaje va de 0 a 100.
      </p>
    </section>

    <section class="card-premium space-y-4 p-6">
      <div>
        <h2 class="font-semibold text-gray-900">Verificación de identidad de compradores</h2>
        <p class="mt-1 text-sm text-gray-500">
          Los compradores pueden pedir y pagar sin verificar su identidad hasta este monto (en dólares; los pagos
          en bolívares se convierten con la tasa del día). Por encima se les pide la verificación. 0 = siempre.
          Vender y retirar dinero siempre la exigen.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <span class="text-sm text-gray-600">USD</span>
        <input
          v-model.number="buyerThreshold"
          type="number"
          min="0"
          step="1"
          class="input-field w-32"
          :disabled="!isSuperAdmin || saving"
        />
        <button
          type="button"
          class="btn-primary text-sm"
          :disabled="!isSuperAdmin || saving || !(buyerThreshold >= 0)"
          @click="saveThreshold"
        >
          Guardar
        </button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { AdjustmentsHorizontalIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'

definePageMeta({ middleware: 'auth' })
useHead({ title: 'Ajustes de la plataforma — WorkPlace' })

type Level = 'PUBLIC' | 'AUTHENTICATED' | 'PHONE_VERIFIED' | 'KYC_APPROVED' | 'ENHANCED_REVIEW'
type Operation = 'marketplace.explore' | 'provider.contact' | 'service.request' | 'catalog.order' | 'service.publish' | 'work.accept' | 'ride.create' | 'ride.accept' | 'wallet.withdraw' | 'delivery.create' | 'job.publish' | 'job.apply' | 'usage-credits.purchase' | 'payment-account.manage'
interface Policy { version: 1; operations: Record<Operation, Level> }

const { get, patch } = useApi()
const { user } = useAuth()
const isSuperAdmin = computed(() => user.value?.role === 'SUPERADMIN')
const levels: Level[] = ['PUBLIC', 'AUTHENTICATED', 'PHONE_VERIFIED', 'KYC_APPROVED', 'ENHANCED_REVIEW']
const rank: Record<Level, number> = { PUBLIC: 0, AUTHENTICATED: 1, PHONE_VERIFIED: 2, KYC_APPROVED: 3, ENHANCED_REVIEW: 4 }
const operations: Array<{ key: Operation; label: string; minimum: Level }> = [
  { key: 'marketplace.explore', label: 'Explorar el marketplace', minimum: 'PUBLIC' },
  { key: 'provider.contact', label: 'Contactar a un proveedor', minimum: 'AUTHENTICATED' },
  { key: 'service.request', label: 'Crear una solicitud formal de servicio', minimum: 'AUTHENTICATED' },
  { key: 'catalog.order', label: 'Crear un pedido de catálogo', minimum: 'AUTHENTICATED' },
  { key: 'service.publish', label: 'Publicar servicios o productos', minimum: 'KYC_APPROVED' },
  { key: 'work.accept', label: 'Aceptar trabajos remunerados', minimum: 'KYC_APPROVED' },
  { key: 'ride.create', label: 'Crear o solicitar corridas', minimum: 'KYC_APPROVED' },
  { key: 'ride.accept', label: 'Aceptar corridas', minimum: 'KYC_APPROVED' },
  { key: 'wallet.withdraw', label: 'Solicitar retiros', minimum: 'KYC_APPROVED' },
  { key: 'delivery.create', label: 'Crear entregas', minimum: 'KYC_APPROVED' },
  { key: 'job.publish', label: 'Publicar vacantes', minimum: 'KYC_APPROVED' },
  { key: 'job.apply', label: 'Postular a empleos', minimum: 'KYC_APPROVED' },
  { key: 'usage-credits.purchase', label: 'Comprar créditos de uso', minimum: 'KYC_APPROVED' },
  { key: 'payment-account.manage', label: 'Registrar o modificar cuentas de cobro', minimum: 'KYC_APPROVED' },
]
const policy = reactive<Policy>({
  version: 1,
  operations: {
    'marketplace.explore': 'PUBLIC',
    'provider.contact': 'AUTHENTICATED',
    'service.request': 'AUTHENTICATED',
    'catalog.order': 'AUTHENTICATED',
    'service.publish': 'KYC_APPROVED',
    'work.accept': 'KYC_APPROVED',
    'ride.create': 'KYC_APPROVED',
    'ride.accept': 'KYC_APPROVED',
    'wallet.withdraw': 'KYC_APPROVED',
    'delivery.create': 'KYC_APPROVED',
    'job.publish': 'KYC_APPROVED',
    'job.apply': 'KYC_APPROVED',
    'usage-credits.purchase': 'KYC_APPROVED',
    'payment-account.manage': 'KYC_APPROVED',
  },
})
const publicContact = ref(true)
const communityEnabled = ref(false)
const vtpUrl = ref('')
const staffTwoFactor = ref(false)
const reason = ref('')
const buyerThreshold = ref(50)
const androidRelease = reactive({
  latestVersionCode: 0,
  latestVersionName: '',
  minVersionCode: 0,
  downloadUrl: '/downloads/workplace-manager.apk',
})
// Misma regla que el backend: enteros, mínimo <= último, enlace https o ruta del sitio.
const androidReleaseValid = computed(() => {
  const { latestVersionCode: latest, minVersionCode: min, latestVersionName: name, downloadUrl } = androidRelease
  return (
    Number.isInteger(latest) && latest >= 0 &&
    Number.isInteger(min) && min >= 0 && min <= latest &&
    /^[0-9A-Za-z.+_-]{0,40}$/.test(name) &&
    ((downloadUrl.startsWith('/') && !downloadUrl.startsWith('//')) || downloadUrl.startsWith('https://'))
  )
})
const androidOta = reactive({
  enabled: false,
  version: '',
  url: '',
  checksum: '',
  minVersionCode: 0,
  rolloutPercent: 100,
})
// Misma regla que el backend (validateAndroidOtaBundle).
const androidOtaValid = computed(() => {
  const { enabled, version, url, checksum, minVersionCode, rolloutPercent } = androidOta
  if (!Number.isInteger(minVersionCode) || minVersionCode < 0) return false
  if (!Number.isInteger(rolloutPercent) || rolloutPercent < 0 || rolloutPercent > 100) return false
  if (!enabled && !version && !url && !checksum) return true
  return (
    /^[0-9A-Za-z.+_-]{1,40}$/.test(version) &&
    ((url.startsWith('/') && !url.startsWith('//')) || url.startsWith('https://')) &&
    /^[0-9a-f]{64}$/.test(checksum)
  )
})
// Si el servidor puede enviar SMS (Messangi activo). Sin eso, nadie llega a
// «Teléfono verificado» y exigirlo bloquearía la operación.
const phoneVerificationAvailable = ref(false)
const phoneLevelWithoutSms = computed(
  () => !phoneVerificationAvailable.value && Object.values(policy.operations).includes('PHONE_VERIFIED'),
)
const saving = ref(false)
const error = ref<string | null>(null)
const success = ref<string | null>(null)

function levelLabel(level: Level) {
  return ({ PUBLIC: 'Público', AUTHENTICATED: 'Cuenta autenticada', PHONE_VERIFIED: 'Teléfono verificado', KYC_APPROVED: 'KYC aprobado', ENHANCED_REVIEW: 'Revisión reforzada' })[level]
}

async function load() {
  try {
    const [settings, capabilities] = await Promise.all([
      get<Record<string, unknown>>('/platform-settings'),
      get<{ phoneVerificationAvailable: boolean }>('/platform-settings/capabilities').catch(() => null),
    ])
    phoneVerificationAvailable.value = capabilities?.phoneVerificationAvailable === true
    const stored = settings['identity.kycPolicy'] as Policy | undefined
    if (stored?.version === 1 && stored.operations) Object.assign(policy.operations, stored.operations)
    publicContact.value = settings['store.publicContact'] !== false
    communityEnabled.value = settings['community.enabled'] === true
    vtpUrl.value = typeof settings['community.vtpUrl'] === 'string' ? settings['community.vtpUrl'] : ''
    staffTwoFactor.value = settings['security.staffTwoFactorRequired'] === true
    const storedRelease = settings['app.android'] as Partial<typeof androidRelease> | undefined
    if (storedRelease) Object.assign(androidRelease, storedRelease)
    const storedOta = settings['app.ota'] as Partial<typeof androidOta> | undefined
    if (storedOta) Object.assign(androidOta, storedOta)
    if (typeof settings['kyc.buyerThresholdUsd'] === 'number') {
      buyerThreshold.value = settings['kyc.buyerThresholdUsd'] as number
    }
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudieron cargar los ajustes')
  }
}

async function savePolicy() {
  if (!isSuperAdmin.value || saving.value || reason.value.trim().length < 10) return
  saving.value = true
  error.value = null
  success.value = null
  try {
    const settings = await patch<Record<string, unknown>>('/platform-settings/identity.kycPolicy', {
      value: { version: 1, operations: { ...policy.operations } },
      reason: reason.value.trim(),
    })
    const saved = settings['identity.kycPolicy'] as Policy
    Object.assign(policy.operations, saved.operations)
    reason.value = ''
    success.value = 'Política KYC guardada y auditada correctamente.'
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo guardar la política KYC')
  } finally {
    saving.value = false
  }
}

async function toggleStaffTwoFactor() {
  if (!isSuperAdmin.value || saving.value) return
  saving.value = true
  error.value = null
  success.value = null
  try {
    const settings = await patch<Record<string, unknown>>('/platform-settings/security.staffTwoFactorRequired', {
      value: !staffTwoFactor.value,
    })
    staffTwoFactor.value = settings['security.staffTwoFactorRequired'] === true
    success.value = staffTwoFactor.value
      ? 'Desde ahora el equipo necesita 2FA para usar el panel.'
      : 'La verificación en dos pasos vuelve a ser opcional para el equipo.'
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo guardar el ajuste')
  } finally {
    saving.value = false
  }
}

async function toggleCommunity() {
  if (!isSuperAdmin.value || saving.value) return
  saving.value = true
  error.value = null
  try {
    const settings = await patch<Record<string, unknown>>('/platform-settings/community.enabled', {
      value: !communityEnabled.value,
    })
    communityEnabled.value = settings['community.enabled'] === true
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo guardar el ajuste')
  } finally {
    saving.value = false
  }
}

async function saveVtpUrl() {
  if (!isSuperAdmin.value || saving.value) return
  saving.value = true
  error.value = null
  try {
    const settings = await patch<Record<string, unknown>>('/platform-settings/community.vtpUrl', {
      value: vtpUrl.value.trim(),
    })
    vtpUrl.value = typeof settings['community.vtpUrl'] === 'string' ? settings['community.vtpUrl'] : ''
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo guardar el enlace')
  } finally {
    saving.value = false
  }
}

async function togglePublicContact() {
  if (!isSuperAdmin.value || saving.value) return
  saving.value = true
  error.value = null
  try {
    const settings = await patch<Record<string, unknown>>('/platform-settings/store.publicContact', {
      value: !publicContact.value,
    })
    publicContact.value = settings['store.publicContact'] !== false
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo guardar el ajuste')
  } finally {
    saving.value = false
  }
}

async function saveAndroidRelease() {
  if (!isSuperAdmin.value || saving.value || !androidReleaseValid.value) return
  saving.value = true
  error.value = null
  success.value = null
  try {
    const settings = await patch<Record<string, unknown>>('/platform-settings/app.android', {
      value: { ...androidRelease },
    })
    Object.assign(androidRelease, settings['app.android'] as typeof androidRelease)
    success.value = androidRelease.latestVersionCode > 0
      ? `Versión ${androidRelease.latestVersionName || androidRelease.latestVersionCode} publicada: las apps con un código menor mostrarán el aviso.`
      : 'Aviso de versión desactivado.'
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo guardar la versión de la app')
  } finally {
    saving.value = false
  }
}

async function saveAndroidOta() {
  if (!isSuperAdmin.value || saving.value || !androidOtaValid.value) return
  saving.value = true
  error.value = null
  success.value = null
  try {
    const settings = await patch<Record<string, unknown>>('/platform-settings/app.ota', {
      value: { ...androidOta, checksum: androidOta.checksum.trim(), version: androidOta.version.trim(), url: androidOta.url.trim() },
    })
    Object.assign(androidOta, settings['app.ota'] as typeof androidOta)
    success.value = androidOta.enabled
      ? `Paquete ${androidOta.version} publicado para el ${androidOta.rolloutPercent} % de los teléfonos: lo activan en su siguiente arranque.`
      : 'Actualización en vivo desactivada.'
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo guardar la actualización en vivo')
  } finally {
    saving.value = false
  }
}

async function saveThreshold() {
  if (!isSuperAdmin.value || saving.value) return
  saving.value = true
  error.value = null
  try {
    const settings = await patch<Record<string, unknown>>('/platform-settings/kyc.buyerThresholdUsd', {
      value: Math.max(0, Math.round(buyerThreshold.value)),
    })
    buyerThreshold.value = settings['kyc.buyerThresholdUsd'] as number
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo guardar el ajuste')
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>
