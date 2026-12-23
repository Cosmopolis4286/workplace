<template>
  <TransitionRoot :show="open" as="template">
    <Dialog as="div" class="relative z-50" @close="$emit('close')">
      <div class="fixed inset-0 bg-black/25" />
      <div class="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel class="bg-white rounded-2xl p-6 max-w-md w-full shadow-xl">
          <DialogTitle class="text-lg font-semibold text-gray-900">Cobrar a los vencidos</DialogTitle>

          <template v-if="current">
            <p class="text-xs text-gray-400 mb-4">Cliente {{ index + 1 }} de {{ queue.length }}</p>
            <p class="font-medium text-gray-900">{{ current.customer?.name }}</p>
            <p class="text-sm text-gray-500">
              Debe <strong>${{ fmt(current.balanceUsd) }}</strong> · vencido hace {{ current.maxDaysOverdue }} d
            </p>
            <p v-if="!current.customer?.phone" class="mt-2 text-xs text-amber-700 bg-amber-50 rounded-lg p-2">
              Sin teléfono: WhatsApp te dejará elegir el contacto.
            </p>
            <p class="mt-3 text-sm text-gray-600 bg-gray-50 rounded-xl p-3 whitespace-pre-line">{{ message }}</p>

            <div class="mt-4 flex items-center justify-between gap-3">
              <button class="btn-secondary text-sm" @click="skip">Saltar</button>
              <a
                :href="url"
                target="_blank"
                rel="noopener"
                class="btn-primary text-sm inline-flex items-center gap-1"
                @click="sent"
              >
                <ChatBubbleLeftEllipsisIcon class="h-4 w-4" />
                Abrir WhatsApp y seguir
              </a>
            </div>
            <p class="mt-3 text-xs text-gray-400">
              WhatsApp envía un chat a la vez: se abre desde tu propio WhatsApp con el mensaje listo y tú lo mandas.
            </p>
          </template>

          <template v-else>
            <p class="mt-3 text-sm text-gray-600">
              {{ reminded > 0 ? `Listo: abriste ${reminded} recordatorio(s).` : 'No hay vencidos pendientes de recordar.' }}
            </p>
            <div class="mt-4 text-right">
              <button class="btn-primary text-sm" @click="$emit('close')">Cerrar</button>
            </div>
          </template>
        </DialogPanel>
      </div>
    </Dialog>
  </TransitionRoot>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Dialog, DialogPanel, DialogTitle, TransitionRoot } from '@headlessui/vue'
import { ChatBubbleLeftEllipsisIcon } from '@heroicons/vue/24/outline'
import type { LedgerRow } from '~/composables/commerce/useAccounts'
import { fiadoReminderText, fiadoReminderUrl } from '~/utils/fiadoReminder'
import { useAccounts } from '~/composables/commerce/useAccounts'

const props = defineProps<{
  open: boolean
  // Ya filtrada y ordenada con collectionQueue.
  queue: LedgerRow[]
  commerceName?: string | null
  vesPerUsd?: number | null
}>()
defineEmits<{ close: [] }>()

const { markReminded } = useAccounts()
const index = ref(0)
const reminded = ref(0)

// Se congela al abrir: al marcar recordado, la lista de afuera cambia y la cola
// no debe moverse bajo los pies.
watch(() => props.open, (v) => { if (v) { index.value = 0; reminded.value = 0 } })

const current = computed(() => props.queue[index.value] ?? null)
const message = computed(() => current.value
  ? fiadoReminderText({
      customerName: current.value.customer?.name ?? '',
      commerceName: props.commerceName,
      balanceUsd: current.value.balanceUsd,
      vesPerUsd: props.vesPerUsd,
    })
  : '')
const url = computed(() => fiadoReminderUrl(current.value?.customer?.phone, message.value))

const fmt = (n: number) =>
  new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

function sent() {
  const id = current.value?.customer?.id
  if (id) markReminded(id)
  reminded.value++
  index.value++
}
function skip() { index.value++ }
</script>
