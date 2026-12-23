<template>
  <div class="p-6 max-w-6xl mx-auto space-y-4">
    <PageHeader
      title="Calculadoras"
      description="Saca cuentas antes de comprar, cotizar o pedir: cuánto cuesta realmente un viaje, a cuánto cotizar y cuánto reponer. Funcionan sin señal y recuerdan lo último que escribiste."
      :icon="CalculatorIcon"
      :breadcrumb="[{ label: 'Mi negocio' }]"
    />
    <SectionTabs v-model="tab" :tabs="tabs" label="Calculadoras" />
    <TripCalculator v-if="tab === 'trip'" />
    <QuoteCalculator v-else-if="tab === 'quote'" />
    <RestockCalculator v-else />
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CalculatorIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import SectionTabs, { type SectionTab } from '~/components/ui/SectionTabs.vue'
import TripCalculator from '~/components/calculators/TripCalculator.vue'
import QuoteCalculator from '~/components/calculators/QuoteCalculator.vue'
import RestockCalculator from '~/components/calculators/RestockCalculator.vue'

const tabs: SectionTab[] = [
  { id: 'trip', label: 'Viaje de compra' },
  { id: 'quote', label: 'Cotizar' },
  { id: 'restock', label: 'Reponer' },
]

// La pestaña vive en la URL (?tab=): se puede compartir o volver a ella.
const route = useRoute()
const router = useRouter()
const initial = String(route.query.tab ?? '')
const tab = ref(tabs.some(t => t.id === initial) ? initial : 'trip')
watch(tab, id => router.replace({ query: { ...route.query, tab: id } }))
</script>
