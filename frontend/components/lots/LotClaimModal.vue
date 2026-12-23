<template>
  <LotDialog :is-open="isOpen" title="Hacer un reclamo" subtitle="Cuéntale al organizador qué pasó con tu pedido" :error="error" @close="$emit('close')">
    <form class="space-y-3" @submit.prevent="submit">
      <select v-model="reason" class="input-field" aria-label="Motivo">
        <option v-for="(label, key) in CLAIM_REASON_LABEL" :key="key" :value="key">{{ label }}</option>
      </select>
      <textarea v-model="description" rows="3" maxlength="500" required class="input-field" placeholder="Describe lo que pasó" />
      <div class="flex justify-end gap-3">
        <button type="button" class="btn-secondary text-sm" @click="$emit('close')">Cancelar</button>
        <button type="submit" class="btn-primary text-sm" :disabled="saving || !description.trim()">
          {{ saving ? 'Enviando…' : 'Enviar reclamo' }}
        </button>
      </div>
    </form>
  </LotDialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import LotDialog from './LotDialog.vue'
import { usePreorderLots } from '~/composables/commerce/usePreorderLots'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { CLAIM_REASON_LABEL, type ClaimReason } from '~/utils/preorderLots'

const props = defineProps<{ isOpen: boolean; orderId: string | null }>()
const emit = defineEmits<{ close: []; sent: [] }>()

const { createClaim } = usePreorderLots()
const reason = ref<ClaimReason>('TEMPERATURE')
const description = ref('')
const saving = ref(false)
const error = ref<string | null>(null)

watch(() => props.isOpen, (open) => {
  if (open) { reason.value = 'TEMPERATURE'; description.value = ''; error.value = null }
})

async function submit() {
  if (!props.orderId) return
  saving.value = true
  error.value = null
  try {
    await createClaim(props.orderId, { reason: reason.value, description: description.value.trim() })
    emit('sent')
    emit('close')
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo enviar el reclamo')
  } finally {
    saving.value = false
  }
}
</script>
