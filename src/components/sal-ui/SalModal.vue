<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useLocale } from '@/composables/game/useLocale'

export interface SalModalProps {
  title?: string
  closable?: boolean
  size?: 'md' | 'lg'
  manageFocus?: boolean
}

const props = withDefaults(defineProps<SalModalProps>(), {
  title: undefined,
  closable: true,
  size: 'md',
  manageFocus: false
})

const open = defineModel<boolean>('open', { default: false })
const { messages } = useLocale()

const titleId = useId()
const dialog = ref<HTMLElement | null>(null)
let previousFocus: HTMLElement | null = null

function focusableElements(): HTMLElement[] {
  return Array.from(dialog.value?.querySelectorAll<HTMLElement>(
    'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
  ) ?? []).filter((element) => !element.hasAttribute('hidden'))
}

function restoreFocus(): void {
  if (previousFocus?.isConnected) previousFocus.focus()
  previousFocus = null
}

watch(open, async (isOpen) => {
  if (!props.manageFocus) return
  if (!isOpen) {
    restoreFocus()
    return
  }
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  await nextTick()
  if (open.value) (focusableElements()[0] ?? dialog.value)?.focus()
}, { immediate: true, flush: 'post' })

onBeforeUnmount(restoreFocus)

function trapFocus(event: KeyboardEvent): void {
  if (!props.manageFocus || event.key !== 'Tab') return
  const elements = focusableElements()
  if (!elements.length) {
    event.preventDefault()
    dialog.value?.focus()
    return
  }
  const first = elements[0]
  const last = elements[elements.length - 1]
  if (!first || !last) return
  if (event.shiftKey && (document.activeElement === first || !dialog.value?.contains(document.activeElement))) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (document.activeElement === last || !dialog.value?.contains(document.activeElement))) {
    event.preventDefault()
    first.focus()
  }
}

function close() {
  if (!props.closable) return
  open.value = false
}
</script>

<template>
  <div
    v-if="open"
    class="sal-modal__backdrop"
    @click.self="close"
    @keydown.escape="close"
    @keydown="trapFocus">
    <div
      ref="dialog"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      :aria-labelledby="title ? titleId : undefined"
      :class="['sal-modal__dialog', { 'sal-modal__dialog--lg': size === 'lg' }]">
      <header
        v-if="title || closable"
        class="sal-modal__header">
        <h2
          v-if="title"
          :id="titleId"
          class="sal-modal__title">
          {{ title }}
        </h2>

        <button
          v-if="closable"
          type="button"
          :aria-label="messages.common.close"
          class="sal-modal__close"
          @click="close">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </header>

      <div class="sal-modal__body">
        <slot />
      </div>

      <footer
        v-if="$slots.footer"
        class="sal-modal__footer">
        <slot name="footer" />
      </footer>
    </div>
  </div>
</template>

<style scoped>
.sal-modal__backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--sal-z-modal);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--sal-space-4);
  background-color: var(--sal-surface-overlay);
}

.sal-modal__dialog {
  width: 100%;
  max-width: 440px;
  max-height: 90dvh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  border: var(--sal-border-width-step) solid var(--sal-border-strong);
  border-radius: var(--sal-radius-sm);
  background-color: var(--sal-surface-base);
  color: var(--sal-text-primary);
  box-shadow:
    var(--sal-shadow-bevel),
    var(--sal-shadow-pixel-md),
    var(--sal-shadow-modal);
}

.sal-modal__dialog--lg {
  max-width: 608px;
}

.sal-modal__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sal-space-3);
  padding: var(--sal-space-3) var(--sal-space-5);
  background-color: var(--sal-surface-header);
  border-bottom: var(--sal-border-width-step) solid var(--sal-border-hud);
}

.sal-modal__title {
  margin: 0;
  font-family: var(--sal-font-display);
  font-size: var(--sal-font-size-md);
  font-weight: var(--sal-font-weight-bold);
  letter-spacing: var(--sal-tracking-hud);
}

.sal-modal__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: var(--sal-control-touch);
  min-height: var(--sal-control-touch);
  padding: 0;
  border: var(--sal-border-width-thin) solid var(--sal-border-hud);
  border-radius: var(--sal-radius-pixel);
  background-color: var(--sal-surface-elevated);
  box-shadow: var(--sal-shadow-bevel);
  color: var(--sal-text-secondary);
  cursor: pointer;
  transition:
    background-color var(--sal-transition-instant),
    border-color var(--sal-transition-instant),
    color var(--sal-transition-instant);
}

.sal-modal__close:hover {
  background-color: var(--sal-surface-hover);
  border-color: var(--sal-accent-primary);
  color: var(--sal-text-primary);
}

.sal-modal__close:focus-visible {
  outline: var(--sal-focus-ring);
  outline-offset: var(--sal-focus-offset);
}

.sal-modal__body {
  display: flex;
  flex-direction: column;
  gap: var(--sal-space-3);
  padding: var(--sal-space-4) var(--sal-space-5);
}

.sal-modal__footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--sal-space-2);
  padding: var(--sal-space-3) var(--sal-space-5);
  background-color: var(--sal-surface-panel);
  border-top: var(--sal-border-width-thin) solid var(--sal-border-hud);
}
</style>
