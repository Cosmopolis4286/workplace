<template>
  <div class="card-premium p-6 lg:col-span-2">
    <div class="flex items-center mb-1">
      <div class="p-3 bg-gradient-to-br from-amber-500 to-amber-600 rounded-xl shadow-lg mr-3">
        <BellIcon class="h-6 w-6 text-white" />
      </div>
      <div>
        <h3 class="text-xl font-bold text-gray-900">Avisos</h3>
        <p class="text-sm text-gray-500">Elige por dónde te avisamos y de qué.</p>
      </div>
    </div>

    <div v-if="loading && !prefs" class="mt-6 space-y-3 animate-pulse">
      <div v-for="i in 3" :key="i" class="h-14 rounded-xl bg-gray-100" />
    </div>

    <p v-else-if="error && !prefs" class="mt-6 text-sm text-red-600">
      {{ error }}
      <button class="ml-2 underline" @click="load">Reintentar</button>
    </p>

    <template v-else-if="prefs">
      <p v-if="error" class="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{{ error }}</p>

      <!-- Canales -->
      <h4 class="mt-6 mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Por dónde</h4>
      <ul class="divide-y divide-gray-100 rounded-xl border border-gray-100">
        <li v-for="c in channels" :key="c.key" class="flex items-center justify-between gap-4 p-4">
          <div class="min-w-0">
            <p class="font-medium text-gray-900">{{ c.title }}</p>
            <p class="text-sm" :class="c.ok ? 'text-gray-500' : 'text-amber-700'">
              {{ c.status }}
              <NuxtLink v-if="c.fix" :to="c.fix.to" class="ml-1 font-semibold underline">{{ c.fix.label }}</NuxtLink>
            </p>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="prefs.channels[c.key]"
            :aria-label="`${c.title}: ${prefs.channels[c.key] ? 'activado' : 'desactivado'}`"
            class="relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-workplace-red focus-visible:ring-offset-2"
            :class="prefs.channels[c.key] ? 'bg-workplace-red' : 'bg-gray-300'"
            @click="update({ channels: { [c.key]: !prefs.channels[c.key] } })"
          >
            <span class="inline-block h-4 w-4 transform rounded-full bg-white transition-transform" :class="prefs.channels[c.key] ? 'translate-x-6' : 'translate-x-1'" />
          </button>
        </li>
      </ul>

      <!-- Tipos -->
      <h4 class="mt-6 mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">De qué</h4>
      <ul class="divide-y divide-gray-100 rounded-xl border border-gray-100">
        <li v-for="k in visibleKinds" :key="k.kind" class="flex items-center justify-between gap-4 p-4">
          <div class="min-w-0">
            <p class="font-medium text-gray-900">{{ k.title }}</p>
            <p class="text-sm text-gray-500">{{ k.description }}</p>
          </div>
          <span v-if="locked(k.kind)" class="flex-shrink-0 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600">Siempre activo</span>
          <button
            v-else
            type="button"
            role="switch"
            :aria-checked="!prefs.muted.includes(k.kind)"
            :aria-label="`${k.title}: ${prefs.muted.includes(k.kind) ? 'silenciado' : 'activado'}`"
            class="relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-workplace-red focus-visible:ring-offset-2"
            :class="prefs.muted.includes(k.kind) ? 'bg-gray-300' : 'bg-workplace-red'"
            @click="update({ muted: toggleMuted(prefs.muted, k.kind, prefs.muted.includes(k.kind)) })"
          >
            <span class="inline-block h-4 w-4 transform rounded-full bg-white transition-transform" :class="prefs.muted.includes(k.kind) ? 'translate-x-1' : 'translate-x-6'" />
          </button>
        </li>
      </ul>
      <p class="mt-3 text-xs text-gray-400">
        Lo que silencies sigue apareciendo en la campana dentro de la app; solo deja de llegarte por push, correo y Telegram.
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { BellIcon } from '@heroicons/vue/24/outline'
import {
  useNotificationPreferences,
  toggleMuted,
  type NotificationChannel,
  type NotificationKind,
} from '~/composables/notifications/useNotificationPreferences'

// Quien vende ve también los avisos de negocio (inventario, gastos, citas…).
const props = defineProps<{ isSeller?: boolean }>()

const { prefs, loading, error, load, update } = useNotificationPreferences()
onMounted(load)

const locked = (kind: NotificationKind) => prefs.value?.unmutable.includes(kind) ?? false

const channels = computed(() => {
  const s = prefs.value?.status
  const list: { key: NotificationChannel; title: string; status: string; ok: boolean; fix?: { to: string; label: string } }[] = [
    {
      key: 'push',
      title: 'Notificaciones en el celular o navegador',
      ok: (s?.pushDevices ?? 0) > 0,
      status: (s?.pushDevices ?? 0) > 0
        ? `${s!.pushDevices} ${s!.pushDevices === 1 ? 'dispositivo registrado' : 'dispositivos registrados'}`
        : 'Aún no hay ningún dispositivo: se registra al aceptar los permisos de notificaciones.',
    },
    {
      key: 'email',
      title: 'Correo electrónico',
      ok: Boolean(s?.emailVerified),
      status: s?.emailVerified ? 'Solo para avisos que piden una acción tuya.' : 'Tu correo aún no está verificado.',
      fix: s?.emailVerified ? undefined : { to: '/profile?seccion=seguridad', label: 'Verificar' },
    },
    {
      key: 'telegram',
      title: 'Telegram',
      ok: Boolean(s?.telegramLinked),
      status: s?.telegramLinked ? 'Vinculado.' : 'Sin vincular: úsalo de respaldo cuando falle la señal.',
      fix: s?.telegramLinked ? undefined : { to: '#telegram', label: 'Vincular' },
    },
  ]
  // Sin bot de Telegram en el servidor la opción no existe (igual que su tarjeta).
  return list.filter(c => c.key !== 'telegram' || s?.telegramAvailable)
})

const KINDS: { kind: NotificationKind; title: string; description: string; seller?: boolean }[] = [
  { kind: 'ORDER', title: 'Pedidos', description: 'Pedidos nuevos y cambios de estado.' },
  { kind: 'SERVICE_REQUEST', title: 'Servicios y consultas', description: 'Solicitudes, consultas y respuestas.' },
  { kind: 'DELIVERY', title: 'Entregas', description: 'Seguimiento de repartos.' },
  { kind: 'REVIEW', title: 'Reseñas', description: 'Cuando alguien te califica o responde.', seller: true },
  { kind: 'INVENTORY', title: 'Inventario', description: 'Stock bajo y productos agotados.', seller: true },
  { kind: 'EXPENSE', title: 'Gastos', description: 'Vencimientos y alertas de gastos.', seller: true },
  { kind: 'APPOINTMENT', title: 'Citas y reservas', description: 'Nuevas citas y recordatorios.', seller: true },
  { kind: 'ACTIVITY', title: 'Actividad y novedades', description: 'Compras grupales, comisiones por venta y solicitudes pendientes.' },
  { kind: 'SYSTEM', title: 'Cuenta, pagos y planes', description: 'Avisos importantes: seguridad, depósitos, retiros, planes y estados de cuenta.' },
]
const visibleKinds = computed(() => KINDS.filter(k => !k.seller || props.isSeller))
</script>
