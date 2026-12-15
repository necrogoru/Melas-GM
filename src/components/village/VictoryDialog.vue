<script setup lang="ts">
import SalButton from '@/components/sal-ui/SalButton.vue'
import SalModal from '@/components/sal-ui/SalModal.vue'
import { useLocale } from '@/composables/game/useLocale'
import { useVictory } from '@/composables/game/useVictory'
import type { VictoryPhase } from '@/types/game'

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ declared: [] }>()

const { messages } = useLocale()
const { declareVictory } = useVictory()

function handleChoose(outcome: VictoryPhase): void {
  if (!declareVictory(outcome).ok) return
  open.value = false
  emit('declared')
}
</script>

<template>
  <SalModal
    v-model:open="open"
    :title="messages.village.victoryDialogTitle"
    manage-focus>
    <p class="victory-dialog__hint">
      {{ messages.village.victoryDialogHint }}
    </p>

    <SalButton
      variant="secondary"
      size="lg"
      block
      @click="handleChoose('victory-villagers')">
      {{ messages.village.victoryChooseTown }}
    </SalButton>

    <SalButton
      variant="secondary"
      size="lg"
      block
      @click="handleChoose('victory-witches')">
      {{ messages.village.victoryChooseWitches }}
    </SalButton>
  </SalModal>
</template>

<style scoped>
.victory-dialog__hint {
  margin: 0;
  font-size: var(--sal-font-size-sm);
  color: var(--sal-text-secondary);
}
</style>
