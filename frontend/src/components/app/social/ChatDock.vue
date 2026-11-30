<script setup lang="ts">
// Área das caixas de conversa no rodapé do feed (até 3, a mais nova à
// direita). Montada só no FeedView: nas outras páginas não aparece, mas as
// caixas voltam como estavam quando você retorna ao feed.
import ChatBox from './ChatBox.vue'
import { useMessagesStore } from '@/stores/messages'

const messages = useMessagesStore()
</script>

<template>
  <!-- Deixa espaço à direita pro botão da IA. Só em telas largas (no celular,
       a sidebar que abre as caixas fica escondida e as conversas vão pra
       /mensagens). -->
  <div
    v-if="messages.dock.length"
    class="pointer-events-none fixed right-24 bottom-0 z-40 hidden flex-row-reverse items-end gap-3 lg:flex"
    aria-label="Conversas abertas"
  >
    <ChatBox
      v-for="chat in messages.dock"
      :key="chat.personId"
      :chat="chat"
      class="pointer-events-auto"
    />
  </div>
</template>
