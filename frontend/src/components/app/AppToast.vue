<script setup lang="ts">
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
</script>

<template>
  <!-- No body e acima de qualquer modal: aviso de upload não pode ficar escondido. -->
  <Teleport to="body">
    <div
      class="pointer-events-none fixed inset-x-0 bottom-6 z-[200] flex justify-center px-4"
      role="status"
      aria-live="polite"
    >
      <Transition
        enter-active-class="transition duration-150"
        enter-from-class="translate-y-2 opacity-0"
        leave-active-class="transition duration-150"
        leave-to-class="opacity-0"
      >
        <p
          v-if="ui.toastMessage"
          class="max-w-md rounded-2xl bg-text px-4 py-2.5 text-center text-sm font-bold text-bg shadow-xl"
        >
          {{ ui.toastMessage }}
        </p>
      </Transition>
    </div>
  </Teleport>
</template>
