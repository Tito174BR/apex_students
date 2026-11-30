<script setup lang="ts">
import PageHero from '@/components/public/PageHero.vue'
import SpotArt from '@/components/public/art/SpotArt.vue'
import CtaBand from '@/components/public/CtaBand.vue'
import ObjectiveExplorer from '@/components/public/ObjectiveExplorer.vue'
import SectionHeading from '@/components/public/SectionHeading.vue'
</script>

<template>
  <main id="conteudo-principal" tabindex="-1">
    <PageHero label="Objetivos">
      Para o que você está <em>estudando?</em>
      <template #text>
        Concursos, ENEM, vestibulares e cursos. Escolha o seu foco e o Apex Student monta um plano,
        tira dúvidas com o tutor de IA e organiza suas revisões.
      </template>
      <template #art><SpotArt variant="goals" /></template>
    </PageHero>

    <section class="band band--paper" aria-labelledby="objetivos-lista">
      <div class="pub-container list-wrap">
        <SectionHeading number="01" label="Todos os objetivos">
          <span id="objetivos-lista">Encontre o seu</span>
        </SectionHeading>
        <p class="catalog-note pub-card">
          <i class="bi bi-info-circle" aria-hidden="true" />
          Estamos montando o conteúdo de cada objetivo com revisão humana. Você já pode criar seu
          plano e usar o tutor.
        </p>
        <ObjectiveExplorer searchable />
      </div>
    </section>

    <CtaBand>Comece pelo seu <em>objetivo.</em></CtaBand>
  </main>
</template>

<style scoped>
.list-wrap {
  display: grid;
  gap: 32px;
}

.catalog-note {
  display: flex;
  gap: 12px;
  align-items: center;
  margin: 0;
  padding: 16px 20px;
  color: var(--band-muted);
  font-size: calc(14px * var(--font-scale, 1));
}

.catalog-note i {
  color: var(--band-em);
}
</style>
