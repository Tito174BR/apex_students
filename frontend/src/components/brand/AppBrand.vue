<script setup lang="ts">
withDefaults(defineProps<{ compact?: boolean; label?: boolean; responsive?: boolean }>(), {
  compact: false,
  label: true,
  responsive: false,
})
</script>

<template>
  <span :class="['apex-brand', { compact, responsive }]">
    <svg class="apex-brand-symbol" viewBox="0 0 32 34" aria-hidden="true">
      <defs>
        <linearGradient
          id="apex-brand-gradient"
          x1="3"
          y1="31"
          x2="28"
          y2="2"
          gradientUnits="userSpaceOnUse"
        >
          <stop stop-color="#2563eb" />
          <stop offset="1" stop-color="#22d3ee" />
        </linearGradient>
      </defs>
      <path
        fill="url(#apex-brand-gradient)"
        fill-rule="evenodd"
        d="M15.2 1.5 31 32h-8.7l-6.8-13.6L9.9 29H1L15.2 1.5Zm.1 11.3-3 6.1 3.2-2.5 3.8 7.5h3.9l-7.9-15.4v4.3Z"
        clip-rule="evenodd"
      />
    </svg>
    <span v-if="label" class="apex-brand-label">Apex Student</span>
  </span>
</template>

<style scoped>
.apex-brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  color: inherit;
  font-weight: 850;
  letter-spacing: -0.03em;
}

.apex-brand-symbol {
  width: 27px;
  height: 29px;
  flex: none;
}

.apex-brand-label {
  white-space: nowrap;
}

.apex-brand.compact {
  gap: 9px;
  font-size: 0.9em;
}

.apex-brand.compact .apex-brand-symbol {
  width: 22px;
  height: 24px;
}

@media (max-width: 420px) {
  .apex-brand.responsive .apex-brand-label {
    display: none;
  }

  .apex-brand.responsive {
    gap: 0;
  }
}
</style>
