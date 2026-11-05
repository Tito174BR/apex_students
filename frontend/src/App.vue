<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import PublicLayout from '@/layouts/PublicLayout.vue'
import OnboardingLayout from '@/layouts/OnboardingLayout.vue'

const route = useRoute()
const layout = computed(() => (route.meta.layout === 'minimal' ? OnboardingLayout : PublicLayout))
</script>

<template>
  <component :is="layout" />
</template>
