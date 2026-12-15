<script setup lang="ts">
import { computed } from 'vue'
import SalButton from '@/components/sal-ui/SalButton.vue'
import SalCard from '@/components/sal-ui/SalCard.vue'
import { useLocale } from '@/composables/game/useLocale'
import type { VictoryPhase } from '@/types/game'

export interface VictoryResultProps {
  outcome: VictoryPhase
}

const props = defineProps<VictoryResultProps>()
const emit = defineEmits<{ restart: [] }>()
const { messages } = useLocale()

const resultText = computed(() =>
  props.outcome === 'victory-villagers'
    ? {
      title: messages.value.village.villagersWinTitle,
      message: messages.value.village.villagersWinMessage
    }
    : {
      title: messages.value.village.witchesWinTitle,
      message: messages.value.village.witchesWinMessage
    }
)
</script>

<template>
  <SalCard variant="elevated">
    <template #header>
      <h2
        class="victory-result__title"
        tabindex="-1">
        {{ resultText.title }}
      </h2>
    </template>

    <div class="victory-result">
      <p class="victory-result__message">
        {{ resultText.message }}
      </p>

      <SalButton
        variant="primary"
        size="lg"
        block
        data-testid="new-game-button"
        @click="emit('restart')">
        {{ messages.gameMaster.newGame }}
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
