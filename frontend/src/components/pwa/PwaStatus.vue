<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRegisterSW } from 'virtual:pwa-register/vue'

// App instalado costuma ficar aberto por dias no desktop: verifica versão nova de hora em hora.
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

let updateTimer: ReturnType<typeof setInterval> | undefined

const { needRefresh, offlineReady, updateServiceWorker } = useRegisterSW({
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return
    updateTimer = setInterval(() => {
      if (navigator.onLine) void registration.update()
    }, UPDATE_CHECK_INTERVAL_MS)
  },
})

const isOffline = ref(!navigator.onLine)
const syncOnline = () => (isOffline.value = !navigator.onLine)

onMounted(() => {
  window.addEventListener('online', syncOnline)
  window.addEventListener('offline', syncOnline)
})

onBeforeUnmount(() => {
  window.removeEventListener('online', syncOnline)
  window.removeEventListener('offline', syncOnline)
  clearInterval(updateTimer)
})

function dismiss(): void {
  needRefresh.value = false
  offlineReady.value = false
}
</script>

<template>
  <div class="pwa-status" aria-live="polite">
    <p v-if="isOffline" class="pwa-toast offline" role="status">
      <i class="bi bi-wifi-off" aria-hidden="true" />
      <span>
        Você está offline. As telas já carregadas continuam disponíveis; ações que dependem do
        servidor voltam quando a conexão retornar.
      </span>
    </p>

    <div v-if="needRefresh" class="pwa-toast" role="alertdialog" aria-label="Nova versão">
      <i class="bi bi-arrow-repeat" aria-hidden="true" />
      <span>Nova versão do Apex Student disponível.</span>
      <button type="button" class="primary" @click="updateServiceWorker(true)">Atualizar</button>
      <button type="button" @click="dismiss">Depois</button>
    </div>

    <div v-else-if="offlineReady" class="pwa-toast" role="status">
      <i class="bi bi-check2-circle" aria-hidden="true" />
      <span>Pronto para uso offline.</span>
      <button type="button" @click="dismiss">Ok</button>
    </div>
  </div>
</template>

<style scoped>
.pwa-status {
  position: fixed;
  z-index: 60;
  right: max(16px, env(safe-area-inset-right));
  bottom: max(16px, env(safe-area-inset-bottom));
  left: max(16px, env(safe-area-inset-left));
  display: grid;
  justify-items: end;
  gap: 10px;
  pointer-events: none;
}

.pwa-toast {
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 460px;
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font-size: calc(14px * var(--font-scale, 1));
  box-shadow: 0 16px 40px color-mix(in srgb, var(--backdrop) 30%, transparent);
  pointer-events: auto;
}

.pwa-toast > i {
  color: var(--accent);
  font-size: calc(18px * var(--font-scale, 1));
}

.pwa-toast.offline > i {
  color: var(--danger);
}

.pwa-toast span {
  flex: 1;
}

.pwa-toast button {
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.pwa-toast button.primary {
  border-color: var(--accent);
  background: linear-gradient(135deg, var(--accent), var(--accent-3));
  color: var(--on-accent);
}
</style>
