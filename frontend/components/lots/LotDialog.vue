<template>
  <TransitionRoot appear :show="isOpen" as="template">
    <Dialog as="div" class="relative z-50" @close="$emit('close')">
      <TransitionChild
        as="template"
        enter="duration-200 ease-out" enter-from="opacity-0" enter-to="opacity-100"
        leave="duration-150 ease-in" leave-from="opacity-100" leave-to="opacity-0"
      >
        <div class="fixed inset-0 bg-black bg-opacity-25" />
      </TransitionChild>
      <div class="fixed inset-0 overflow-y-auto">
        <div class="flex min-h-full items-center justify-center p-4">
          <TransitionChild
            as="template"
            enter="duration-200 ease-out" enter-from="opacity-0 scale-95" enter-to="opacity-100 scale-100"
            leave="duration-150 ease-in" leave-from="opacity-100 scale-100" leave-to="opacity-0 scale-95"
          >
            <DialogPanel class="w-full bg-white rounded-2xl p-6 shadow-xl" :class="wide ? 'max-w-2xl' : 'max-w-md'">
              <DialogTitle class="text-lg font-semibold text-gray-900">{{ title }}</DialogTitle>
              <p v-if="subtitle" class="text-sm text-gray-500 mb-3">{{ subtitle }}</p>
              <p v-if="error" class="my-3 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{{ error }}</p>
              <slot />
            </DialogPanel>
          </TransitionChild>
        </div>
      </div>
    </Dialog>
  </TransitionRoot>
</template>

<script setup lang="ts">
import { Dialog, DialogPanel, DialogTitle, TransitionRoot, TransitionChild } from '@headlessui/vue'

defineProps<{
  isOpen: boolean
  title: string
  subtitle?: string
  error?: string | null
  wide?: boolean
}>()
defineEmits<{ close: [] }>()
</script>
