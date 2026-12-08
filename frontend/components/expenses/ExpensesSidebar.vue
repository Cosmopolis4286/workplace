<template>
  <div class="space-y-4">
    <!-- Quick actions -->
    <div class="card p-5">
      <h3 class="text-sm font-semibold text-gray-700 mb-3">Acciones Rápidas</h3>
      <div class="space-y-2">
        <button class="w-full btn-primary text-sm" @click="$emit('create')">Nuevo Gasto</button>
        <button class="w-full btn-secondary text-sm" @click="$emit('open-categories')">Gestionar Categorías</button>
      </div>
    </div>

    <!-- Budget by category (mes en curso, calculado en el servidor) -->
    <div class="card p-5">
      <h3 class="text-sm font-semibold text-gray-700 mb-1">Presupuesto por Categoría</h3>
      <p class="text-xs text-gray-400 mb-4">Gasto del mes en curso</p>
      <div v-if="loadingCategories" class="space-y-3">
        <div v-for="i in 4" :key="i" class="skeleton h-8 rounded" />
      </div>
      <div v-else-if="categories.length === 0" class="text-center text-gray-400 py-4 text-sm">
        Sin categorías.
        <button class="text-indigo-600 underline" @click="$emit('open-categories')">Crear una</button>
      </div>
      <div v-else-if="stats.byCategory.length === 0" class="text-center text-gray-400 py-4 text-sm">
        Aún no hay gastos este mes ni presupuestos definidos.
      </div>
      <div v-else class="space-y-3">
        <div v-for="row in stats.byCategory" :key="row.categoryId ?? 'none'">
          <div class="flex justify-between text-xs mb-1">
            <span class="flex items-center gap-1.5">
              <span class="inline-block h-2 w-2 rounded-full" :style="{ backgroundColor: row.color }" />
              {{ row.name }}
            </span>
            <span :class="(row.percent ?? 0) > 100 ? 'text-red-600 font-medium' : 'text-gray-500'">
              {{ formatCurrency(row.spent) }}<template v-if="row.budget > 0"> / {{ formatCurrency(row.budget) }}</template>
            </span>
          </div>
          <div v-if="row.budget > 0" class="h-1.5 bg-gray-200 rounded-full overflow-hidden">
            <div
              class="h-full rounded-full transition-all"
              :style="{
                width: Math.min(row.percent ?? 0, 100) + '%',
                backgroundColor: (row.percent ?? 0) > 100 ? '#dc2626' : row.color,
              }"
            />
          </div>
          <p v-if="(row.percent ?? 0) > 100" class="text-[11px] text-red-600 mt-0.5">
            Excede el presupuesto en {{ formatCurrency(row.spent - row.budget) }}
          </p>
          <p v-else-if="(row.percent ?? 0) >= 90" class="text-[11px] text-amber-600 mt-0.5">
            Cerca del límite ({{ row.percent }}%)
          </p>
        </div>
      </div>
    </div>

    <!-- Trend -->
    <div v-if="stats.trend.length > 1" class="card p-5">
      <h3 class="text-sm font-semibold text-gray-700 mb-3">Últimos meses</h3>
      <div class="flex items-end gap-2 h-20">
        <div v-for="m in stats.trend" :key="m.month" class="flex-1 flex flex-col items-center gap-1" :title="formatCurrency(m.total)">
          <div class="w-full bg-indigo-400 rounded-t" :style="{ height: Math.max((m.total / trendMax) * 100, 4) + '%' }" />
          <span class="text-[10px] text-gray-400">{{ m.month.slice(5) }}</span>
        </div>
      </div>
    </div>

    <!-- Due soon -->
    <div v-if="stats.dueSoon.length > 0" class="card p-5 border border-amber-200 bg-amber-50">
      <h3 class="text-sm font-semibold text-amber-700 mb-2">Vencen esta semana ({{ stats.dueSoon.length }})</h3>
      <div class="space-y-2">
        <div v-for="exp in stats.dueSoon" :key="exp.id" class="text-xs">
          <p class="text-amber-900 font-medium">{{ exp.description }}</p>
          <p class="text-amber-700">{{ formatCurrency(exp.amount) }} · {{ formatDate(exp.date) }}</p>
        </div>
      </div>
    </div>

    <!-- Overdue alert -->
    <div v-if="stats.overdueCount > 0" class="card p-5 border border-red-200 bg-red-50">
      <h3 class="text-sm font-semibold text-red-700 mb-2 flex items-center gap-1.5">
        <ExclamationTriangleIcon class="h-4 w-4" />
        Gastos Vencidos ({{ stats.overdueCount }})
      </h3>
      <div class="space-y-2">
        <div v-for="exp in stats.overdue" :key="exp.id" class="text-xs">
          <p class="text-red-800 font-medium">{{ exp.description }}</p>
          <p class="text-red-600">{{ formatCurrency(exp.amount) }} · {{ formatDate(exp.date) }}</p>
        </div>
        <p v-if="stats.overdueCount > stats.overdue.length" class="text-xs text-red-600">
          y {{ stats.overdueCount - stats.overdue.length }} más
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ExclamationTriangleIcon } from '@heroicons/vue/24/outline'
import type { ExpenseCategory, ExpenseStats } from '~/composables/commerce/useExpenses'

const props = defineProps<{
  categories: ExpenseCategory[]
  loadingCategories: boolean
  stats: ExpenseStats
  formatCurrency: (value: number) => string
  formatDate: (date: string) => string
}>()

defineEmits<{
  create: []
  'open-categories': []
}>()

const trendMax = computed(() => Math.max(1, ...props.stats.trend.map(m => m.total)))
</script>

<style scoped>
.skeleton {
  @apply bg-gray-200 animate-pulse;
}
</style>
