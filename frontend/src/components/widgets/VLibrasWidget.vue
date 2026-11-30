<script setup lang="ts">
// VLibras: tradutor para Libras do governo federal. É recurso de acessibilidade e está listado como
// essencial na política de cookies (COOKIE_POLICY_VERSION), então carrega sem esperar o consentimento
// de terceiros, ao contrário do login com Google.
import { nextTick, onMounted } from 'vue'
import { loadScriptOnce } from '@/composables/useScriptLoader'

import { whenButtonReady } from '@/lib/vlibrasDock'

declare global {
  interface Window {
    VLibras?: { Widget: new (appUrl: string) => unknown }
  }
}

const APP_URL = 'https://vlibras.gov.br/app'
let started = false

async function start(): Promise<void> {
  if (started) return
  started = true
  try {
    await loadScriptOnce(`${APP_URL}/vlibras-plugin.js`)
    // O plugin procura o marcador abaixo: espera o Vue terminar de desenhá-lo.
    await nextTick()
    if (window.VLibras) {
      new window.VLibras.Widget(APP_URL)
      whenButtonReady()
    }
  } catch {
    // Recurso de apoio: se o serviço do governo estiver fora do ar, o app segue normal.
  }
}

onMounted(start)
</script>

<template>
  <!-- Marcador exigido pelo plugin oficial (https://vlibras.gov.br/doc/widget/). -->
  <div vw class="enabled">
    <div vw-access-button class="active"></div>
    <div vw-plugin-wrapper>
      <div class="vw-plugin-top-wrapper"></div>
    </div>
  </div>
</template>
