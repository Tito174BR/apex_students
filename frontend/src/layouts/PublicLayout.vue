<script setup lang="ts">
import { onMounted } from 'vue'
import PublicHeader from '@/components/layout/PublicHeader.vue'
import PublicFooter from '@/components/layout/PublicFooter.vue'
import AuthModal from '@/components/auth/AuthModal.vue'
import '@/assets/public.css'
import { useTheme } from '@/composables/useTheme'
import { useAuthStore } from '@/stores/auth'

const { initTheme } = useTheme()
const auth = useAuthStore()

onMounted(() => {
  initTheme()
  auth.hydrate()
})
</script>

<template>
  <div class="public-shell">
    <a class="skip-link" href="#conteudo-principal">Pular para o conteúdo</a>

    <PublicHeader />
    <RouterView />
    <PublicFooter />

    <AuthModal />
  </div>
</template>

<style scoped>
.public-shell {
  position: relative;
  min-height: 100vh;
  overflow-x: clip;
}
</style>
