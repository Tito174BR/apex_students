<script setup lang="ts">
// Ilustração do hero: janela de plano de estudos, tutor de IA e cartão de atividade.
// Só formas e linhas (nenhum número ou texto de produto), nas cores do tema público.
</script>

<template>
  <svg
    class="hero-art"
    viewBox="0 0 560 480"
    role="img"
    aria-label="Plano de estudos, tutor de IA e atividade da sessão"
  >
    <circle class="blob-sun" cx="300" cy="250" r="200" />
    <circle class="blob-blue" cx="110" cy="130" r="90" />

    <g class="window">
      <rect x="70" y="60" width="340" height="320" rx="28" />
      <circle class="dot d1" cx="104" cy="92" r="6" />
      <circle class="dot d2" cx="126" cy="92" r="6" />
      <circle class="dot d3" cx="148" cy="92" r="6" />
      <rect class="skel" x="104" y="124" width="150" height="14" rx="7" />
      <g v-for="(row, i) in 3" :key="row" :transform="`translate(0 ${i * 58})`">
        <circle :class="['check', `k${i}`]" cx="118" cy="190" r="15" />
        <path v-if="i < 2" class="tick" d="M110 190l6 6 11-12" />
        <rect class="skel" x="146" y="176" :width="190 - i * 36" height="12" rx="6" />
        <rect class="skel soft" x="146" y="196" :width="120 - i * 14" height="10" rx="5" />
      </g>
      <rect class="track" x="104" y="350" width="272" height="10" rx="5" />
      <rect class="fill" x="104" y="350" width="184" height="10" rx="5" />
    </g>

    <g class="float float-a">
      <g class="ring-card">
        <rect x="360" y="36" width="160" height="140" rx="26" />
        <circle class="ring-track" cx="440" cy="106" r="38" />
        <circle class="ring-fill" cx="440" cy="106" r="38" />
        <path class="spark" d="M440 88l5 13 13 5-13 5-5 13-5-13-13-5 13-5z" />
      </g>
    </g>

    <g class="float float-b">
      <g class="chat">
        <path
          d="M56 318h232a26 26 0 0 1 26 26v52a26 26 0 0 1-26 26H128l-38 30v-30H56a26 26 0 0 1-26-26v-52a26 26 0 0 1 26-26z"
        />
        <rect class="line" x="62" y="346" width="200" height="11" rx="5.5" />
        <rect class="line" x="62" y="368" width="150" height="11" rx="5.5" />
        <rect class="line soft" x="62" y="390" width="96" height="11" rx="5.5" />
      </g>
    </g>

    <g class="float float-c">
      <g class="flash" transform="rotate(9 430 330)">
        <rect x="350" y="268" width="170" height="124" rx="22" />
        <rect class="ink" x="372" y="296" width="96" height="12" rx="6" />
        <rect class="ink soft" x="372" y="320" width="120" height="10" rx="5" />
        <rect class="ink soft" x="372" y="340" width="70" height="10" rx="5" />
      </g>
    </g>

    <path class="plus mint" d="M512 236v22m-11-11h22" />
    <path class="plus sun" d="M40 230v22m-11-11h22" />
    <circle class="pt mint" cx="486" cy="420" r="9" />
    <circle class="pt sun" cx="330" cy="30" r="7" />
  </svg>
</template>

<style scoped>
.hero-art {
  width: 100%;
  height: auto;
  max-width: 640px;
}

.blob-sun {
  fill: var(--art-blob, var(--pub-sun));
  opacity: var(--art-blob-opacity, 0.16);
}

.blob-blue {
  fill: var(--pub-blue);
  opacity: 0.22;
}

.window rect:first-child {
  fill: var(--pub-ink-2);
  stroke: rgba(255, 255, 255, 0.16);
  stroke-width: 1.5;
}
.dot.d1 {
  fill: #ff6b6b;
}
.dot.d2 {
  fill: var(--pub-sun);
}
.dot.d3 {
  fill: var(--pub-mint);
}
.skel {
  fill: rgba(255, 255, 255, 0.28);
}
.skel.soft {
  fill: rgba(255, 255, 255, 0.14);
}
.check {
  fill: none;
  stroke: rgba(255, 255, 255, 0.28);
  stroke-width: 2.5;
}
.check.k0 {
  fill: var(--pub-mint);
  stroke: none;
}
.check.k1 {
  fill: var(--pub-sun);
  stroke: none;
}
.tick {
  fill: none;
  stroke: var(--pub-ink);
  stroke-width: 3.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.track {
  fill: rgba(255, 255, 255, 0.14);
}
.fill {
  fill: var(--pub-sun);
}

.ring-card rect {
  fill: #ffffff;
}
.ring-track,
.ring-fill {
  fill: none;
  stroke-width: 12;
}
.ring-track {
  stroke: #e6ecf7;
}
.ring-fill {
  stroke: var(--pub-blue);
  stroke-linecap: round;
  stroke-dasharray: 172 239;
  transform: rotate(-90deg);
  transform-origin: 440px 106px;
}
.spark {
  fill: var(--pub-orange);
}

.chat path {
  fill: var(--pub-blue);
}
.chat .line {
  fill: rgba(255, 255, 255, 0.95);
}
.chat .line.soft {
  fill: rgba(255, 255, 255, 0.55);
}

.flash rect:first-child {
  fill: var(--pub-sun);
}
.flash .ink {
  fill: var(--pub-ink);
}
.flash .ink.soft {
  fill: rgba(10, 17, 40, 0.45);
}

.plus {
  fill: none;
  stroke-width: 4;
  stroke-linecap: round;
}
.plus.mint {
  stroke: var(--pub-mint);
}
.plus.sun {
  stroke: var(--pub-sun);
}
.pt.mint {
  fill: var(--pub-mint);
}
.pt.sun {
  fill: var(--pub-sun);
}
.float {
  animation: hero-float 8s ease-in-out infinite;
}
.float-b {
  animation-duration: 9.5s;
  animation-delay: -3s;
}
.float-c {
  animation-duration: 7s;
  animation-delay: -1.5s;
}
.fill {
  transform-box: fill-box;
  transform-origin: left center;
  animation: hero-grow 2.4s cubic-bezier(0.22, 1, 0.36, 1) 0.6s both;
}
.ring-fill {
  animation: hero-ring 2.6s cubic-bezier(0.22, 1, 0.36, 1) 0.8s both;
}
.check.k0,
.check.k1,
.tick {
  transform-box: fill-box;
  transform-origin: center;
  animation: hero-pop 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) 1.2s both;
}
.blob-sun {
  transform-origin: 300px 250px;
  animation: hero-breathe 12s ease-in-out infinite;
}

@keyframes hero-float {
  50% {
    transform: translateY(-12px);
  }
}
@keyframes hero-grow {
  from {
    transform: scaleX(0);
  }
}
@keyframes hero-ring {
  from {
    stroke-dasharray: 0 239;
  }
}
@keyframes hero-pop {
  from {
    transform: scale(0);
  }
}
@keyframes hero-breathe {
  50% {
    transform: scale(1.06);
  }
}

@media (prefers-reduced-motion: reduce) {
  .float,
  .fill,
  .ring-fill,
  .check,
  .tick,
  .blob-sun {
    animation: none;
  }
}
</style>
