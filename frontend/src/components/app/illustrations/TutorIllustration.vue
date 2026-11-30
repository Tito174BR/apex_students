<script setup lang="ts">
// Ilustração vetorial própria (sem licença de terceiros): livro aberto,
// lâmpada com brilhos e balões de conversa. Usa as variáveis de cor do tema,
// então acompanha claro/escuro e a paleta do ambiente ativo.
</script>

<template>
  <svg viewBox="0 0 240 170" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <!-- fundo -->
    <ellipse cx="120" cy="150" rx="92" ry="10" fill="var(--accent)" opacity="0.12" />
    <circle cx="120" cy="78" r="66" fill="var(--accent)" opacity="0.08" />

    <!-- livro aberto -->
    <path
      d="M42 112c22-8 48-8 78 4v30c-30-12-56-12-78-4z"
      fill="var(--surface)"
      stroke="var(--accent-3)"
      stroke-width="2.5"
      stroke-linejoin="round"
    />
    <path
      d="M198 112c-22-8-48-8-78 4v30c30-12 56-12 78-4z"
      fill="var(--surface)"
      stroke="var(--accent-3)"
      stroke-width="2.5"
      stroke-linejoin="round"
    />
    <path
      d="M56 120c14-3 30-2 50 4M56 129c14-3 30-2 50 4"
      stroke="var(--accent)"
      stroke-width="2"
      stroke-linecap="round"
      opacity="0.55"
    />
    <path
      d="M184 120c-14-3-30-2-50 4M184 129c-14-3-30-2-50 4"
      stroke="var(--accent)"
      stroke-width="2"
      stroke-linecap="round"
      opacity="0.55"
    />

    <!-- lâmpada -->
    <path
      d="M120 30a26 26 0 0 0-15 47c3 2 5 6 5 10v3h20v-3c0-4 2-8 5-10a26 26 0 0 0-15-47z"
      fill="var(--accent)"
      opacity="0.92"
    />
    <path
      d="M111 51c2-7 8-11 15-10"
      stroke="var(--on-accent)"
      stroke-width="3"
      stroke-linecap="round"
      opacity="0.7"
    />
    <rect x="110" y="93" width="20" height="5" rx="2.5" fill="var(--accent-3)" />
    <rect x="113" y="100" width="14" height="5" rx="2.5" fill="var(--accent-3)" />

    <!-- brilhos -->
    <path d="M78 34l2.6 6.4L87 43l-6.4 2.6L78 52l-2.6-6.4L69 43l6.4-2.6z" fill="var(--accent-2)" />
    <path
      d="M166 22l1.8 4.2 4.2 1.8-4.2 1.8-1.8 4.2-1.8-4.2-4.2-1.8 4.2-1.8z"
      fill="var(--accent-2)"
    />
    <circle cx="160" cy="62" r="3" fill="var(--accent-2)" opacity="0.8" />
    <circle cx="74" cy="72" r="2.5" fill="var(--accent-2)" opacity="0.7" />

    <!-- balões de conversa -->
    <rect
      x="160"
      y="74"
      width="52"
      height="30"
      rx="10"
      fill="var(--surface)"
      stroke="var(--accent)"
      stroke-width="2"
    />
    <path
      d="M172 104l-4 9 11-9"
      fill="var(--surface)"
      stroke="var(--accent)"
      stroke-width="2"
      stroke-linejoin="round"
    />
    <circle cx="176" cy="89" r="3" fill="var(--accent)" />
    <circle cx="186" cy="89" r="3" fill="var(--accent)" opacity="0.7" />
    <circle cx="196" cy="89" r="3" fill="var(--accent)" opacity="0.45" />

    <rect x="28" y="60" width="44" height="24" rx="9" fill="var(--accent-2)" opacity="0.9" />
    <path d="M58 84l6 8-12-8" fill="var(--accent-2)" opacity="0.9" />
    <path
      d="M38 69h24M38 75h16"
      stroke="var(--on-accent)"
      stroke-width="2.5"
      stroke-linecap="round"
    />
  </svg>
</template>
