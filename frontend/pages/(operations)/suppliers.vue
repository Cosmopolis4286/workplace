<template>
  <div>
    <PageHeader
      title="Proveedores"
      description="Directorio de proveedores y comparación de cotizaciones"
      :icon="TruckIcon"
      :breadcrumb="breadcrumbItems"
    >
      <template #actions>
        <HeaderActionButton variant="primary" :icon="PlusIcon" @click="showSupplierModal = true">
          Nuevo proveedor
        </HeaderActionButton>
      </template>
    </PageHeader>

    <div v-if="error" class="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
      <p class="text-red-700 text-sm">{{ error }}</p>
      <button class="text-red-500 hover:text-red-700" @click="error = null">
        <XMarkIcon class="h-4 w-4" />
      </button>
    </div>

    <div v-if="suppliers.length > 0" class="mb-4 flex flex-col sm:flex-row gap-3 sm:items-center">
      <input
        v-model="search"
        type="search"
        placeholder="Buscar por nombre, contacto, teléfono o categoría…"
        class="input w-full sm:max-w-sm"
      >
      <div class="flex gap-2 text-sm">
        <button
          v-for="f in statusFilters" :key="f.value"
          class="px-3 py-1.5 rounded-full border transition-colors"
          :class="statusFilter === f.value ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-200 text-gray-600 hover:bg-gray-50'"
          @click="statusFilter = f.value"
        >{{ f.label }}</button>
      </div>
      <p v-if="totalOwed > 0" class="sm:ml-auto text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
        Por pagar a proveedores: <strong>{{ formatUsd(totalOwed) }}</strong>
      </p>
    </div>

    <div class="card divide-y divide-gray-100">
      <div v-if="loading" class="p-4 space-y-3">
        <div v-for="i in 3" :key="i" class="skeleton h-10 rounded" />
      </div>

      <div v-else-if="suppliers.length === 0" class="p-12 text-center">
        <TruckIcon class="h-12 w-12 text-gray-300 mx-auto mb-3" />
        <p class="text-gray-500">No hay proveedores registrados</p>
        <button class="btn-primary mt-4 text-sm" @click="showSupplierModal = true">Registrar el primero</button>
      </div>

      <div v-else-if="filtered.length === 0" class="p-8 text-center text-sm text-gray-500">
        Ningún proveedor coincide con «{{ search }}».
      </div>

      <div v-else v-for="supplier in filtered" :key="supplier.id" class="p-4 flex items-center gap-4 hover:bg-gray-50">
        <div class="flex-1 min-w-0">
          <p class="font-medium text-gray-900 truncate">{{ supplier.name }}</p>
          <p class="text-sm text-gray-500">
            {{ supplier.contactName || 'Sin contacto' }}
            <span v-if="supplier.phone"> · {{ supplier.phone }}</span>
            <span v-if="supplier.category"> · {{ supplier.category }}</span>
          </p>
          <p v-if="supplier.stats" class="text-xs text-gray-400 mt-0.5">
            <template v-if="supplier.stats.purchasesCount12m > 0">
              {{ supplier.stats.purchasesCount12m }} compras en 12 meses · {{ formatUsd(supplier.stats.totalPurchasedUsd12m) }}
              <span v-if="supplier.stats.lastPurchaseAt"> · última {{ formatDay(supplier.stats.lastPurchaseAt) }}</span>
            </template>
            <template v-else>Sin compras en los últimos 12 meses</template>
          </p>
        </div>
        <span
          v-if="supplier.stats && supplier.stats.pendingPayablesUsd > 0"
          class="badge bg-amber-100 text-amber-800"
          :title="`${supplier.stats.pendingPayablesCount} cuenta(s) por pagar`"
        >Debes {{ formatUsd(supplier.stats.pendingPayablesUsd) }}</span>
        <NuxtLink :to="{ path: '/purchases', query: { supplierId: supplier.id } }" class="text-xs text-primary-600 hover:underline whitespace-nowrap">
          Ver compras
        </NuxtLink>
        <span class="badge" :class="supplier.status === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'">
          {{ supplier.status === 'ACTIVE' ? 'Activo' : 'Inactivo' }}
        </span>
      </div>
    </div>

    <p class="text-xs text-gray-400 mt-3">
      Para cargar cotizaciones o comparar precios de un producto, entrá a ese producto desde el catálogo.
    </p>

    <SupplierModal :is-open="showSupplierModal" @close="showSupplierModal = false" />
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { ref, computed, onMounted } from 'vue'
import { TruckIcon, PlusIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import HeaderActionButton from '~/components/ui/HeaderActionButton.vue'
import SupplierModal from '~/components/modals/SupplierModal.vue'
import { useSuppliers } from '~/composables/commerce/useSuppliers'

const { suppliers, loading, error, loadSuppliers } = useSuppliers()

const showSupplierModal = ref(false)

const search = ref('')
const statusFilter = ref<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL')
const statusFilters = [
  { value: 'ALL' as const, label: 'Todos' },
  { value: 'ACTIVE' as const, label: 'Activos' },
  { value: 'INACTIVE' as const, label: 'Inactivos' },
]

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return suppliers.value.filter((s) => {
    if (statusFilter.value !== 'ALL' && s.status !== statusFilter.value) return false
    if (!q) return true
    return [s.name, s.contactName, s.phone, s.category, s.email]
      .some((v) => v?.toLowerCase().includes(q))
  })
})

const totalOwed = computed(() =>
  suppliers.value.reduce((sum, s) => sum + (s.stats?.pendingPayablesUsd ?? 0), 0),
)

function formatUsd(n: number) {
  return new Intl.NumberFormat('es-VE', { style: 'currency', currency: 'USD' }).format(n)
}
function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString('es-VE', { day: '2-digit', month: 'short', timeZone: 'America/Caracas' })
}

const breadcrumbItems = [
  { label: 'Dashboard', to: '/' },
  { label: 'Proveedores' },
]

onMounted(loadSuppliers)
</script>

<style scoped>
.badge { @apply inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium; }
.skeleton { @apply bg-gray-200 animate-pulse; }
</style>
