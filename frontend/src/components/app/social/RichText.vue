<script setup lang="ts">
// Texto de publicação/comentário com as hashtags virando links pro feed
// filtrado (/feed?tag=chave). O resto é texto puro (sem HTML).
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { splitHashtags } from '@/lib/hashtags'

const props = defineProps<{ text: string }>()
const segments = computed(() => splitHashtags(props.text))
</script>

<template>
  <template v-for="(segment, i) in segments" :key="i">
    <RouterLink
      v-if="segment.type === 'tag'"
      :to="{ path: '/feed', query: { tag: segment.key } }"
      class="font-semibold text-accent no-underline hover:underline"
      >{{ segment.value }}</RouterLink
    ><template v-else>{{ segment.value }}</template>
  </template>
</template>
