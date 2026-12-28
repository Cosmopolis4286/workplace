<template>
  <div>
    <PageHeader
      title="Promotor"
      :description="`Ayudas a negocios de ${me?.locality ?? 'tu localidad'} a estar en WorkPlace. Solo operas lo que su dueño te autoriza, y todo queda registrado.`"
      :icon="UserGroupIcon"
    />

    <div v-if="loading" class="text-center text-gray-400 py-16">Cargando…</div>

    <template v-else-if="me">
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <!-- Registrar negocio nuevo -->
        <form class="card-premium p-6 space-y-3 !transform-none" @submit.prevent="registerCommerce">
          <h3 class="text-lg font-bold text-gray-900">Registrar un negocio nuevo</h3>
          <p class="text-sm text-gray-500">
            Para dueños que aún no tienen cuenta. Le llegará un código por SMS: cuando te lo dicte, tendrás autorización por {{ LINK_DAYS }} días.
          </p>
          <input v-model="reg.businessName" class="input-field" placeholder="Nombre del negocio" maxlength="80" required />
          <SectorPicker v-model="reg.sector" label="Ramo del negocio" required />
          <div class="grid grid-cols-2 gap-3">
            <input v-model="reg.ownerFirstName" class="input-field" placeholder="Nombre del dueño" maxlength="60" required />
            <input v-model="reg.ownerLastName" class="input-field" placeholder="Apellido" maxlength="60" required />
          </div>
          <input v-model="reg.ownerPhone" class="input-field" inputmode="tel" placeholder="Teléfono móvil, p. ej. 0412 123 4567" required />
          <button class="btn-primary w-full" :disabled="saving">Registrar y enviar código</button>
        </form>

        <!-- Vincular negocio existente -->
        <form class="card-premium p-6 space-y-3 !transform-none" @submit.prevent="requestLink">
          <h3 class="text-lg font-bold text-gray-900">Ayudar a un negocio que ya está</h3>
          <p class="text-sm text-gray-500">
            Busca su tienda por el enlace público o por el teléfono del dueño. Él decide si te autoriza.
          </p>
          <input v-model="link.slug" class="input-field" placeholder="Enlace de la tienda, p. ej. bodega-el-triunfo" />
          <p class="text-xs text-gray-400 text-center">o</p>
          <input v-model="link.ownerPhone" class="input-field" inputmode="tel" placeholder="Teléfono del dueño" />
          <button class="btn-secondary w-full" :disabled="saving || (!link.slug.trim() && !link.ownerPhone.trim())">Pedir autorización</button>
        </form>
      </div>

      <!-- Mis negocios -->
      <div class="card-premium p-6 !transform-none">
        <h3 class="text-lg font-bold text-gray-900 mb-1">Mis negocios</h3>
        <p class="text-sm text-gray-500 mb-4">{{ activeCount }} de {{ me.maxActiveLinks }} cupos en uso.</p>

        <p v-if="summaryText" class="mb-4 rounded-xl bg-amber-50 text-amber-800 text-sm font-semibold px-4 py-2">{{ summaryText }}</p>

        <p v-if="!links.length" class="text-center text-gray-400 py-8">Todavía no tienes negocios. Registra uno o pide autorización arriba.</p>

        <ul class="divide-y divide-gray-100">
          <li v-for="l in orderedLinks" :key="l.id" class="py-4 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center gap-2">
              <div class="min-w-0 flex-1">
                <p class="font-semibold text-gray-900 truncate">{{ l.commerce.name }}</p>
                <p class="text-xs text-gray-500">
                  Dueño: {{ l.owner.name }}{{ l.owner.hasAccount ? '' : ' (aún sin cuenta)' }}
                  <template v-if="l.status === 'ACTIVE'"> · <span :class="isExpiringSoon(l) ? 'font-bold text-amber-700' : ''">{{ linkExpiryLabel(l.expiresAt) }}</span></template>
                </p>
              </div>
              <span class="self-start sm:self-auto px-3 py-1 rounded-full text-xs font-bold" :class="linkStatusInfo(l.status).tone">
                {{ linkStatusInfo(l.status).label }}
              </span>
            </div>
            <p class="text-xs text-gray-500">{{ linkStatusInfo(l.status).hint }}</p>

            <!-- Pendiente: código -->
            <form v-if="l.status === 'PENDING'" class="flex flex-wrap items-center gap-2" @submit.prevent="confirmCode(l)">
              <input
                v-model="codes[l.id]"
                class="input-field !py-2 !w-40 tracking-widest text-center"
                inputmode="numeric"
                maxlength="6"
                placeholder="Código de 6 dígitos"
              />
              <button class="btn-primary !py-2 !px-4" :disabled="saving || !isValidConsentCode(codes[l.id] ?? '')">Confirmar</button>
              <button type="button" class="text-sm font-semibold text-gray-600 hover:text-gray-900" :disabled="saving" @click="resend(l)">
                Reenviar código
              </button>
            </form>

            <div class="flex flex-wrap gap-3">
              <button
                v-if="l.status === 'ACTIVE'"
                class="btn-secondary !py-2 !px-4"
                @click="selected = selected?.id === l.commerce.id ? null : l.commerce"
              >
                {{ selected?.id === l.commerce.id ? 'Ocultar catálogo' : 'Administrar catálogo' }}
              </button>
              <button
                v-if="l.status === 'ACTIVE' || l.status === 'PENDING'"
                class="text-sm font-semibold text-red-600 hover:underline"
                @click="askRevoke(l)"
              >
                {{ l.status === 'ACTIVE' ? 'Dejar de administrar' : 'Cancelar solicitud' }}
              </button>
              <button
                v-if="l.status === 'EXPIRED' || l.status === 'REVOKED'"
                class="text-sm font-semibold text-gray-700 hover:underline"
                @click="reRequest(l)"
              >
                Pedir autorización de nuevo
              </button>
            </div>

            <div v-if="selected?.id === l.commerce.id && l.status === 'ACTIVE'" class="mt-3 rounded-2xl bg-gray-50 p-4">
              <PromoterCatalog :commerce-id="l.commerce.id" :commerce-name="l.commerce.name" @close="selected = null" />
            </div>
          </li>
        </ul>
      </div>
    </template>

    <div v-else class="card-premium p-8 text-center text-gray-500 !transform-none">
      Tu cuenta no es de promotor, o fue suspendida. Si crees que es un error, escribe a un administrador.
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { computed, onMounted, reactive, ref } from 'vue'
import { UserGroupIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import PromoterCatalog from '~/components/promoter/PromoterCatalog.vue'
import SectorPicker from '~/components/common/SectorPicker.vue'
import type { CommerceSector } from '~/utils/commerceSectors'
import { useApi } from '~/composables/core/useApi'
import { useToast } from '~/composables/ui/useToast'
import { useConfirm } from '~/composables/ui/useConfirm'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { EXPIRING_SOON_DAYS, linkDaysLeft, linkExpiryLabel, isValidConsentCode, linkStatusInfo, linkSummary, linkSummaryText, sortLinksByAttention, type LinkStatus } from '~/utils/promoter'

interface Me { id: string; locality: string; maxActiveLinks: number }
interface PromoterLinkRow {
  id: string
  status: LinkStatus
  expiresAt: string | null
  commerce: { id: string; name: string; slug: string | null }
  owner: { name: string; hasAccount: boolean }
}

const LINK_DAYS = 90
const { get, post, del } = useApi()
const toast = useToast()
const { confirm } = useConfirm()

const loading = ref(true)
const saving = ref(false)
const me = ref<Me | null>(null)
const links = ref<PromoterLinkRow[]>([])
const selected = ref<{ id: string; name: string } | null>(null)
const codes = reactive<Record<string, string>>({})
const reg = reactive({ businessName: '', sector: '' as CommerceSector | '', ownerFirstName: '', ownerLastName: '', ownerPhone: '' })
const link = reactive({ slug: '', ownerPhone: '' })

const orderedLinks = computed(() => sortLinksByAttention(links.value))
const summaryText = computed(() => linkSummaryText(linkSummary(links.value)))
const isExpiringSoon = (l: PromoterLinkRow) => l.status === 'ACTIVE' && (linkDaysLeft(l.expiresAt) ?? Infinity) <= EXPIRING_SOON_DAYS

const activeCount = computed(() => links.value.filter((l) => l.status === 'ACTIVE' || l.status === 'PENDING').length)

async function load() {
  try {
    me.value = await get<Me>('/promoters/me')
    links.value = await get<PromoterLinkRow[]>('/promoters/links')
  } catch {
    me.value = null
  } finally {
    loading.value = false
  }
}

async function guarded(action: () => Promise<void>, errorTitle: string) {
  if (saving.value) return
  saving.value = true
  try {
    await action()
  } catch (err) {
    toast.error(errorTitle, getApiErrorMessage(err, 'Inténtalo de nuevo'))
  } finally {
    saving.value = false
    await load()
  }
}

const registerCommerce = () =>
  guarded(async () => {
    if (!reg.sector) { toast.error('Elige el ramo del negocio', 'Así lo encuentran los clientes en la búsqueda.'); return }
    const res = await post<{ codeSent: boolean }>('/promoters/commerces', { ...reg, sector: reg.sector })
    if (res.codeSent) {
      toast.success('Negocio registrado', 'Le enviamos el código por SMS. Pídeselo para confirmar.')
    } else {
      toast.warning('Negocio registrado, pero no pudimos enviar el SMS', 'Usa "Reenviar código" en unos minutos.')
    }
    Object.assign(reg, { businessName: '', sector: '', ownerFirstName: '', ownerLastName: '', ownerPhone: '' })
  }, 'No pudimos registrar el negocio')

const requestLink = () =>
  guarded(async () => {
    const body = link.slug.trim() ? { slug: link.slug.trim().toLowerCase() } : { ownerPhone: link.ownerPhone.trim() }
    const res = await post<{ codeSent: boolean }>('/promoters/links', body)
    toast.success(
      'Solicitud enviada',
      res.codeSent ? 'Le llegó un código por SMS y un aviso en la app. Con cualquiera de los dos te autoriza.' : 'Le llegó un aviso en la app para que te autorice.',
    )
    Object.assign(link, { slug: '', ownerPhone: '' })
  }, 'No pudimos pedir la autorización')

const confirmCode = (l: PromoterLinkRow) =>
  guarded(async () => {
    await post(`/promoters/links/${l.id}/confirm`, { code: (codes[l.id] ?? '').trim() })
    delete codes[l.id]
    toast.success('Autorización confirmada', `Ya puedes administrar ${l.commerce.name}.`)
  }, 'No pudimos confirmar el código')

const resend = (l: PromoterLinkRow) =>
  guarded(async () => {
    const res = await post<{ codeSent: boolean }>(`/promoters/links/${l.id}/resend`, {})
    if (res.codeSent) toast.success('Código reenviado')
    else toast.warning('No pudimos enviar el SMS', 'Inténtalo en unos minutos.')
  }, 'No pudimos reenviar el código')

const reRequest = (l: PromoterLinkRow) =>
  guarded(async () => {
    if (!l.commerce.slug) {
      toast.info('Pide autorización por teléfono', 'Este negocio no tiene enlace público: usa el teléfono del dueño arriba.')
      return
    }
    await post('/promoters/links', { slug: l.commerce.slug })
    toast.success('Solicitud enviada')
  }, 'No pudimos pedir la autorización')

function askRevoke(l: PromoterLinkRow) {
  confirm({
    title: l.status === 'ACTIVE' ? 'Dejar de administrar este negocio' : 'Cancelar la solicitud',
    message:
      l.status === 'ACTIVE'
        ? `Perderás el acceso a ${l.commerce.name}. Para volver a operarlo, su dueño tendrá que autorizarte otra vez.`
        : `Se cancela la solicitud de ${l.commerce.name}.`,
    confirmText: l.status === 'ACTIVE' ? 'Dejar de administrar' : 'Cancelar solicitud',
    cancelText: 'Volver',
    variant: 'danger',
    onConfirm: async () => {
      try {
        await del(`/promoters/links/${l.id}`, {})
        if (selected.value?.id === l.commerce.id) selected.value = null
        await load()
      } catch (err) {
        return getApiErrorMessage(err, 'No pudimos quitar el acceso')
      }
    },
  })
}

onMounted(load)
</script>
