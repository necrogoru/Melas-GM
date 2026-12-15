<script setup lang="ts">
import { useLocale } from '@/composables/game/useLocale'

defineProps<{ label: string }>()
const model = defineModel<boolean>({ required: true })
const { messages } = useLocale()
</script>

<template>
  <button
    type="button"
    class="sal-toggle-button"
    :class="{ 'is-on': model }"
    :aria-label="label"
    :aria-pressed="model"
    @click="model = !model">
    {{ model ? messages.common.yes : messages.common.no }}
  </button>
</template>

<style scoped>
.sal-toggle-button {
  min-width: calc(var(--sal-control-lg) * 2);
  min-height: var(--sal-control-lg);
  border: var(--sal-space-1) solid var(--sal-surface-inset);
  background: var(--sal-surface-hover);
  color: var(--sal-text-primary);
  box-shadow: 0 var(--sal-space-1) 0 var(--sal-border-strong),
    inset 0 calc(-1 * var(--sal-space-1)) 0 var(--sal-surface-inset);
  font-family: var(--sal-font-mono);
  font-size: var(--sal-font-size-md);
  font-weight: var(--sal-font-weight-bold);
  cursor: pointer;
  transition: transform var(--sal-transition-instant), box-shadow var(--sal-transition-instant);
}

.sal-toggle-button.is-on {
  background: var(--sal-accent-primary);
  color: var(--sal-accent-contrast);
  box-shadow: 0 var(--sal-space-1) 0 var(--sal-border-strong),
    inset 0 calc(-1 * var(--sal-space-1)) 0 var(--sal-accent-primary-active);
}

.sal-toggle-button:active {
  transform: translateY(var(--sal-space-1));
  box-shadow: none;
}

.sal-toggle-button:focus-visible {
  outline: var(--sal-focus-ring);
  outline-offset: var(--sal-focus-offset);
}

@media (prefers-reduced-motion: reduce) {
  .sal-toggle-button { transition: none; }
}
</style>
