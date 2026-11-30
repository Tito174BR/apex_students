<script setup lang="ts">
import { lazyComponent } from '@/lib/buildUpdate'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PublicLayout from '@/layouts/PublicLayout.vue'
import CookieConsentBanner from '@/components/legal/CookieConsentBanner.vue'
import LegalDocumentModal from '@/components/legal/LegalDocumentModal.vue'
import FeedbackModal from '@/components/app/FeedbackModal.vue'
import ConfirmDialog from '@/components/app/ConfirmDialog.vue'
import VLibrasWidget from '@/components/widgets/VLibrasWidget.vue'
import PwaStatus from '@/components/pwa/PwaStatus.vue'
import { useConsentStore } from '@/stores/consent'

// Import dinâmico de propósito: AppLayout.vue carrega src/assets/tailwind.css,
// que deve existir só na área autenticada. Se virasse import estático aqui,
// o Vite juntaria esse CSS (inclusive o reset do Tailwind) no bundle
// principal, carregado em toda página — inclusive as públicas.
const AppLayout = lazyComponent(() => import('@/layouts/AppLayout.vue'))
// O onboarding (/comecar) só é visto uma vez: não precisa vir no bundle de toda visita.
const OnboardingLayout = lazyComponent(() => import('@/layouts/OnboardingLayout.vue'))

const route = useRoute()
// Enquanto o router restaura a sessão e resolve a primeira rota, `route.meta` ainda está vazio e o
// layout cairia no público: quem dá F5 numa tela interna veria a página inicial piscar antes dela.
const routerReady = ref(false)
void useRouter()
  .isReady()
  .then(() => (routerReady.value = true))
// Hidrata antes da primeira renderização pro banner não piscar pra quem já
// decidiu (e pro login com Google já nascer sabendo se pode carregar).
const consent = useConsentStore()
consent.hydrate()

const layout = computed(() => {
  if (route.meta.layout === 'minimal') return OnboardingLayout
  if (route.meta.layout === 'app') return AppLayout
  return PublicLayout
})
</script>

<template>
  <component :is="layout" v-if="routerReady" />
  <CookieConsentBanner />
  <FeedbackModal />
  <LegalDocumentModal />
  <ConfirmDialog />
  <VLibrasWidget />
  <PwaStatus />
</template>
