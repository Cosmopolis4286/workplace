<template>
  <div>
    <PageHeader
      title="Invita a tu gente"
      description="Mientras más vecinos, comercios y servicios estén en Workplace, más útil es para todos. Comparte tu invitación y te avisamos cuando alguien entre."
      :icon="UserPlusIcon"
    />

    <div v-if="loading" class="text-center text-gray-400 py-12">Cargando…</div>
    <p v-else-if="failed" class="text-center text-red-600 py-12">No pudimos cargar tu invitación. Inténtalo de nuevo.</p>

    <template v-else-if="data">
      <div class="card-premium p-6 mb-6 !transform-none">
        <p class="text-sm text-gray-500">Tu código</p>
        <p class="text-3xl font-black tracking-widest text-gray-900 my-1">{{ data.code }}</p>
        <p class="text-xs text-gray-400 break-all mb-4">{{ link }}</p>
        <div class="flex flex-col sm:flex-row gap-3">
          <a :href="whatsappUrl" target="_blank" rel="noopener" class="btn-primary !py-2 text-sm text-center inline-flex items-center justify-center gap-2">
            <ChatBubbleLeftRightIcon class="h-4 w-4" /> Invitar por WhatsApp
          </a>
          <button type="button" class="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50" @click="copy">
            <component :is="copied ? CheckIcon : LinkIcon" class="h-4 w-4" /> {{ copied ? 'Copiado' : 'Copiar enlace' }}
          </button>
        </div>
      </div>

      <div class="card-premium p-6 !transform-none">
        <h3 class="text-lg font-bold text-gray-900 mb-1">Ya entraron contigo: {{ data.invitedCount }}</h3>
        <p v-if="!data.recent.length" class="text-sm text-gray-400 py-4">Todavía nadie ha entrado con tu invitación. Empieza por un familiar o por el comercio de tu cuadra.</p>
        <ul v-else class="divide-y divide-gray-100">
          <li v-for="(r, i) in data.recent" :key="i" class="py-3 flex items-center justify-between text-sm">
            <span class="font-semibold text-gray-900">{{ r.firstName }}</span>
            <span class="text-xs text-gray-500">{{ formatDay(r.joinedAt) }}</span>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { computed, onMounted, ref } from 'vue'
import { ChatBubbleLeftRightIcon, CheckIcon, LinkIcon, UserPlusIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { useApi } from '~/composables/core/useApi'
import { referralLink, referralWhatsAppUrl } from '~/utils/referral'

interface MyReferrals {
  code: string
  invitedCount: number
  recent: { firstName: string; joinedAt: string }[]
}

const { get } = useApi()
const loading = ref(true)
const failed = ref(false)
const copied = ref(false)
const data = ref<MyReferrals | null>(null)

const link = computed(() =>
  data.value ? referralLink(typeof window === 'undefined' ? '' : window.location.origin, data.value.code) : '',
)
const whatsappUrl = computed(() => referralWhatsAppUrl(link.value))

const formatDay = (iso: string) => new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short' })

async function copy() {
  try {
    await navigator.clipboard.writeText(link.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    // Sin permiso de portapapeles: el enlace sigue visible para copiarlo a mano.
  }
}

onMounted(async () => {
  try {
    data.value = await get<MyReferrals>('/auth/referrals/me')
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
})
</script>
