<template>
  <div class="mb-4 flex flex-wrap items-center justify-end gap-2">
    <a
      :href="whatsappHref"
      target="_blank"
      rel="noopener noreferrer"
      class="inline-flex items-center gap-1.5 rounded-xl bg-green-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-green-700"
    >
      <ChatBubbleLeftRightIcon class="h-3.5 w-3.5" aria-hidden="true" />
      Compartir por WhatsApp
    </a>
    <button
      type="button"
      class="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50"
      @click="copy"
    >{{ copied ? '✓ Enlace copiado' : 'Copiar enlace' }}</button>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { ChatBubbleLeftRightIcon } from '@heroicons/vue/24/outline'
import { searchShareUrl, searchWhatsappLink, type SearchShareState } from '~/utils/searchShare'

const props = defineProps<{ state: SearchShareState }>()

const copied = ref(false)
const url = computed(() => (import.meta.client ? searchShareUrl(window.location.origin, props.state) : ''))
const whatsappHref = computed(() => searchWhatsappLink(props.state, url.value))

async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch { /* sin permiso de portapapeles: queda el botón de WhatsApp */ }
}
</script>
