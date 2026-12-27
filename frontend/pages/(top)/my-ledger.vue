<template>
  <div>
    <PageHeader
      title="Mi Libreta"
      description="Lo que debes en los comercios que te fiaron"
      :icon="BookOpenIcon"
      :breadcrumb="[{ label: 'Mi Libreta' }]"
    />

    <p v-if="error" class="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{{ error }}</p>

    <div v-if="loading" class="card p-8 text-center text-sm text-gray-500">Cargando tu libreta…</div>

    <div v-else-if="!verified" class="card p-6 border-l-4 border-l-amber-400">
      <p class="text-sm font-semibold text-gray-800">Verifica tu teléfono o tu correo para ver tu libreta</p>
      <p class="text-sm text-gray-600 mt-1">
        Los comercios te reconocen por tu teléfono o correo. Los mostramos solo cuando están verificados, para que nadie vea deudas ajenas.
      </p>
      <NuxtLink to="/profile" class="inline-block mt-3 text-sm font-semibold text-red-600 underline">Ir a mi perfil</NuxtLink>
    </div>

    <div v-else-if="!stores.length" class="card p-8 text-center">
      <p class="text-3xl mb-2" aria-hidden="true">✅</p>
      <p class="text-sm font-semibold text-gray-800">No debes nada</p>
      <p class="text-sm text-gray-500 mt-1">Cuando un comercio te fíe, lo verás aquí con su fecha de pago.</p>
    </div>

    <template v-else>
      <div class="card p-5 mb-4 flex items-center justify-between">
        <p class="text-sm text-gray-600">Total que debes</p>
        <p class="text-xl font-bold text-gray-900">{{ usd(totalUsd) }}</p>
      </div>

      <div v-for="s in stores" :key="s.commerceId" class="card p-5 mb-3">
        <div class="flex items-center justify-between gap-2">
          <NuxtLink v-if="s.slug" :to="`/loja/${s.slug}`" class="font-semibold text-gray-900 hover:underline truncate">{{ s.commerceName }}</NuxtLink>
          <p v-else class="font-semibold text-gray-900 truncate">{{ s.commerceName }}</p>
          <p class="text-sm font-bold text-gray-900 flex-shrink-0">{{ usd(s.totalUsd) }}</p>
        </div>
        <ul class="mt-3 divide-y divide-gray-100">
          <li v-for="d in s.debts" :key="d.id" class="py-2 flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-sm text-gray-800 truncate">{{ d.description }}</p>
              <p class="text-xs mt-0.5" :class="d.isOverdue ? 'text-red-600 font-semibold' : 'text-gray-500'">
                {{ dueLabel(d) }}
              </p>
            </div>
            <p class="text-sm font-semibold text-gray-900 flex-shrink-0">{{ amount(d) }}</p>
          </li>
        </ul>
      </div>
      <p class="text-xs text-gray-400 mt-2">Es solo informativo: los pagos se acuerdan directamente con cada comercio.</p>
    </template>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { ref, onMounted } from 'vue'
import { BookOpenIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { debtDueLabel, type LedgerDebt, type LedgerStore } from '~/utils/ledger'

const loading = ref(true)
const error = ref<string | null>(null)
const verified = ref(true)
const stores = ref<LedgerStore[]>([])
const totalUsd = ref(0)

const usd = (v: number) => new Intl.NumberFormat('es-VE', { style: 'currency', currency: 'USD' }).format(v)
const amount = (d: LedgerDebt) =>
  d.currencyCode === 'USD' ? usd(d.balance) : `${new Intl.NumberFormat('es-VE', { maximumFractionDigits: 2 }).format(d.balance)} ${d.currencyCode}`
const dueLabel = (d: LedgerDebt) => debtDueLabel(d)

onMounted(async () => {
  try {
    const { get } = useApi()
    const res = await get<{ data: LedgerStore[]; totalUsd: number; verified: boolean }>('/accounts/my-ledger')
    stores.value = res.data
    totalUsd.value = res.totalUsd
    verified.value = res.verified
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No pudimos cargar tu libreta')
  } finally {
    loading.value = false
  }
})
</script>
