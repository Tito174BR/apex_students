<script setup lang="ts">
import { onMounted } from 'vue'
import '@/assets/public.css'
import PublicHeader from '@/components/layout/PublicHeader.vue'
import PublicFooter from '@/components/layout/PublicFooter.vue'
import AmbientBackground from '@/components/layout/AmbientBackground.vue'
import AuthModal from '@/components/auth/AuthModal.vue'
import { useTheme } from '@/composables/useTheme'
import { useAuthStore } from '@/stores/auth'

const { initTheme } = useTheme()
const auth = useAuthStore()

onMounted(() => {
  initTheme()
  void auth.restoreSession()
})
</script>

<template>
  <div class="public-shell">
    <a class="skip-link" href="#conteudo-principal">Pular para o conteúdo</a>
    <AmbientBackground />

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
  min-height: 100dvh;
  overflow-x: clip;
}
</style>
