<script setup lang="ts">
// Ilustrações de apoio das páginas internas: formas simples, sem texto, nas cores do tema.
defineProps<{ variant: 'goals' | 'tools' | 'about' | 'help' | 'plans' | 'sponsor' }>()
</script>

<template>
  <svg class="spot" viewBox="0 0 360 300" aria-hidden="true" focusable="false">
    <circle class="blob" cx="190" cy="152" r="124" />

    <g v-if="variant === 'goals'">
      <circle class="c-blue" cx="170" cy="160" r="96" />
      <circle class="c-white" cx="170" cy="160" r="70" />
      <circle class="c-mint" cx="170" cy="160" r="46" />
      <circle class="c-sun" cx="170" cy="160" r="20" />
      <path class="stroke-ink" d="M170 160L300 40" />
      <path class="fletch" d="M300 40l-4 26m4-26l-26 4m26-4l-26 22" />
      <path class="c-orange flag" d="M60 90v-56l50 14-50 18" />
    </g>

    <g v-else-if="variant === 'tools'">
      <rect class="c-white" x="70" y="60" width="200" height="150" rx="22" />
      <rect class="c-blue" x="94" y="86" width="90" height="12" rx="6" />
      <rect class="c-soft" x="94" y="112" width="140" height="10" rx="5" />
      <rect class="c-soft" x="94" y="132" width="110" height="10" rx="5" />
      <rect class="c-sun" x="94" y="160" width="60" height="26" rx="13" />
      <g transform="translate(250 200)">
        <circle class="c-mint" r="40" />
        <circle class="c-white" r="16" />
        <rect
          v-for="n in 8"
          :key="n"
          class="c-mint"
          x="-6"
          y="-52"
          width="12"
          height="18"
          rx="4"
          :transform="`rotate(${n * 45})`"
        />
      </g>
      <path class="c-orange" d="M300 70l7 18 18 7-18 7-7 18-7-18-18-7 18-7z" />
    </g>

    <g v-else-if="variant === 'about'">
      <path class="c-blue" d="M60 120q60-28 120 6v110q-60-34-120-6z" />
      <path class="c-mint" d="M300 120q-60-28-120 6v110q60-34 120-6z" />
      <path
        class="stroke-white"
        d="M86 150q40-14 74 4m-74 22q40-14 74 4m106-26q-40-14-74 4m74 22q-40-14-74 4"
      />
      <path class="stem" d="M180 120V54" />
      <ellipse class="c-mint" cx="152" cy="62" rx="30" ry="14" transform="rotate(-24 152 62)" />
      <ellipse class="c-mint" cx="208" cy="78" rx="30" ry="14" transform="rotate(24 208 78)" />
      <circle class="c-sun" cx="300" cy="62" r="26" />
    </g>

    <g v-else-if="variant === 'help'">
      <circle class="ring-a" cx="130" cy="170" r="70" />
      <circle class="ring-b" cx="130" cy="170" r="70" />
      <circle class="c-white" cx="130" cy="170" r="34" />
      <path
        class="c-blue"
        d="M200 60h110a22 22 0 0 1 22 22v44a22 22 0 0 1-22 22h-70l-30 26v-26h-10a22 22 0 0 1-22-22V82a22 22 0 0 1 22-22z"
      />
      <rect class="c-white" x="224" y="88" width="84" height="10" rx="5" />
      <rect class="c-white soft" x="224" y="108" width="52" height="10" rx="5" />
      <circle class="c-orange" cx="300" cy="220" r="26" />
    </g>

    <g v-else-if="variant === 'plans'">
      <rect class="c-mint" x="74" y="160" width="62" height="80" rx="14" />
      <rect class="c-sun" x="150" y="110" width="62" height="130" rx="14" />
      <rect class="c-blue" x="226" y="50" width="62" height="190" rx="14" />
      <circle class="c-white" cx="257" cy="96" r="14" />
      <path class="c-orange" d="M300 40l8 20 20 8-20 8-8 20-8-20-20-8 20-8z" />
      <rect class="base" x="54" y="244" width="252" height="8" rx="4" />
    </g>

    <g v-else>
      <rect class="c-blue" x="70" y="170" width="100" height="70" rx="16" />
      <rect class="c-mint" x="190" y="170" width="100" height="70" rx="16" />
      <rect class="c-sun" x="130" y="94" width="100" height="70" rx="16" />
      <path class="c-orange" d="M180 40l10 22 24 3-18 16 5 24-21-12-21 12 5-24-18-16 24-3z" />
      <circle class="c-mint" cx="60" cy="110" r="14" />
    </g>
  </svg>
</template>

<style scoped>
.spot {
  width: 100%;
  height: auto;
  max-width: 420px;
}

.blob {
  fill: var(--art-blob, var(--pub-sun));
  opacity: var(--art-blob-opacity, 0.22);
}

.c-blue {
  fill: var(--pub-blue);
}
.c-sun {
  fill: var(--pub-sun);
}
.c-orange {
  fill: var(--pub-orange);
}
.c-mint {
  fill: var(--pub-mint);
}
.c-white {
  fill: #ffffff;
}
.c-white.soft {
  fill: rgba(255, 255, 255, 0.6);
}
.c-soft {
  fill: #dbe4f3;
}
.stroke-ink,
.fletch,
.stem,
.stroke-white {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.stroke-ink {
  stroke: #ffffff;
  stroke-width: 6;
}
.fletch {
  stroke: #ffffff;
  stroke-width: 6;
}
.stem {
  stroke: var(--pub-mint);
  stroke-width: 6;
}
.stroke-white {
  stroke: rgba(255, 255, 255, 0.7);
  stroke-width: 5;
}
.flag {
  stroke: none;
}
.ring-a,
.ring-b {
  fill: none;
  stroke-width: 32;
}
.ring-a {
  stroke: var(--pub-orange);
}
.ring-b {
  stroke: #ffffff;
  stroke-dasharray: 55 110;
}
.base {
  fill: rgba(255, 255, 255, 0.25);
}
</style>
