<script setup lang="ts">
import SalButton from '@/components/sal-ui/SalButton.vue'
import SalModal from '@/components/sal-ui/SalModal.vue'
import { useVictory } from '@/composables/game/useVictory'
import type { VictoryPhase } from '@/types/game'

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ declared: [] }>()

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
    title="¿Quién ganó?"
    manage-focus>
    <p class="victory-dialog__hint">
      Elige un bando para terminar la partida.
    </p>

    <SalButton
      variant="secondary"
      size="lg"
      block
      @click="handleChoose('victory-villagers')">
      El pueblo
    </SalButton>

    <SalButton
      variant="secondary"
      size="lg"
      block
      @click="handleChoose('victory-witches')">
      Las brujas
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
