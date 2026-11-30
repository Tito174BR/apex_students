<script setup lang="ts">
// Lista de depoimentos reais (content/public/testimonials.ts). Vazia: mostra o
// convite para enviar feedback, sem inventar depoimento.
import { TESTIMONIALS } from '@/content/public/testimonials'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
</script>

<template>
  <div v-if="TESTIMONIALS.length" class="testimonials">
    <figure v-for="item in TESTIMONIALS" :key="item.name" class="pub-card testimonial">
      <i class="bi bi-quote quote-mark" aria-hidden="true" />
      <blockquote>{{ item.quote }}</blockquote>
      <figcaption>
        <img
          loading="lazy"
          decoding="async"
          v-if="item.avatarUrl"
          :src="item.avatarUrl"
          alt=""
          width="40"
          height="40"
        />
        <span>
          <strong>{{ item.name }}</strong>
          <small>{{ item.context }}</small>
        </span>
      </figcaption>
    </figure>
  </div>

  <div v-else class="pub-card invite" data-testid="testimonials-invite">
    <i class="bi bi-chat-heart quote-mark" aria-hidden="true" />
    <div>
      <h3 class="pub-h3">O Apex Student está em beta.</h3>
      <p class="pub-lead">
        Conte como está sendo estudar com ele. Sua opinião muda o que construímos.
      </p>
    </div>
    <button type="button" class="primary-button" @click="ui.openFeedback()">
      Enviar feedback <i class="bi bi-arrow-up-right" />
    </button>
  </div>
</template>

<style scoped>
.testimonials {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  gap: 16px;
}

.testimonial {
  display: grid;
  gap: 18px;
  margin: 0;
}

.quote-mark {
  color: var(--band-em);
  font-size: calc(36px * var(--font-scale, 1));
  line-height: 1;
}

blockquote {
  margin: 0;
  color: var(--band-text);
  font-size: calc(17px * var(--font-scale, 1));
  line-height: 1.65;
}

figcaption {
  display: flex;
  align-items: center;
  gap: 12px;
}

figcaption img {
  border-radius: 50%;
  object-fit: cover;
}

figcaption span {
  display: grid;
}

figcaption small {
  color: var(--band-muted);
}

.invite {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 24px;
}

.invite > div {
  flex: 1 1 320px;
  display: grid;
  gap: 8px;
}
</style>
