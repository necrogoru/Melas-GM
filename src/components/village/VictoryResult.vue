<script setup lang="ts">
import SalButton from '@/components/sal-ui/SalButton.vue'
import SalCard from '@/components/sal-ui/SalCard.vue'
import type { VictoryPhase } from '@/types/game'

export interface VictoryResultProps {
  outcome: VictoryPhase
}

const RESULTS: Record<VictoryPhase, { title: string; message: string }> = {
  'victory-villagers': { title: '¡Gana el pueblo!', message: 'Salem se ha librado de las brujas.' },
  'victory-witches': {
    title: '¡Ganan las brujas!',
    message: '¡Ay, si vieran sus caras! ¡Salem es nuestra!'
  }
}

defineProps<VictoryResultProps>()
const emit = defineEmits<{ restart: [] }>()
</script>

<template>
  <SalCard variant="elevated">
    <template #header>
      <h2
        class="victory-result__title"
        tabindex="-1">
        {{ RESULTS[outcome].title }}
      </h2>
    </template>

    <div class="victory-result">
      <p class="victory-result__message">
        {{ RESULTS[outcome].message }}
      </p>

      <SalButton
        variant="primary"
        size="lg"
        block
        data-testid="new-game-button"
        @click="emit('restart')">
        Nueva partida
      </SalButton>
    </div>
  </SalCard>
</template>

<style scoped>
.victory-result {
  display: flex;
  flex-direction: column;
  gap: var(--sal-space-4);
}

.victory-result__title {
  margin: 0;
  font-family: var(--sal-font-display);
  font-size: var(--sal-font-size-xl);
  font-weight: var(--sal-font-weight-bold);
}

.victory-result__message {
  margin: 0;
  color: var(--sal-text-secondary);
}
</style>
