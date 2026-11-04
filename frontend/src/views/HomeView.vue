<script setup lang="ts">
import { onMounted, ref } from 'vue'
import TheWelcome from '../components/TheWelcome.vue'

const apiStatus = ref<'loading' | 'ok' | 'error'>('loading')
const apiMessage = ref('')

onMounted(async () => {
  try {
    const response = await fetch('/api/hello')
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    apiMessage.value = await response.text()
    apiStatus.value = 'ok'
  } catch (error) {
    apiMessage.value = error instanceof Error ? error.message : String(error)
    apiStatus.value = 'error'
  }
})
</script>

<template>
  <main>
    <p class="api-status" :class="apiStatus">
      <template v-if="apiStatus === 'loading'">Conectando à API...</template>
      <template v-else-if="apiStatus === 'ok'">API respondeu: {{ apiMessage }}</template>
      <template v-else>Falha ao chamar a API: {{ apiMessage }}</template>
    </p>
    <TheWelcome />
  </main>
</template>

<style scoped>
.api-status {
  text-align: center;
  font-weight: bold;
}
.api-status.ok {
  color: #2c7a2c;
}
.api-status.error {
  color: #b00020;
}
</style>
