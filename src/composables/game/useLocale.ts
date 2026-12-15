import { computed, readonly, ref } from 'vue'
import {
  isSupportedLocale,
  MESSAGES,
  resolveInitialLocale,
  writeStoredLocale
} from '@/locales'
import type { SupportedLocale } from '@/locales/types'
import type { GameErrorKey } from '@/types/game'

const localeRef = ref<SupportedLocale>(resolveInitialLocale())

function applyDocumentLocale(next: SupportedLocale): void {
  if (typeof document === 'undefined') return
  document.documentElement.lang = next
  document.title = MESSAGES[next].app.documentTitle
}

export function initLocale(): SupportedLocale {
  const initial = resolveInitialLocale()
  localeRef.value = initial
  applyDocumentLocale(initial)
  return initial
}

export function setLocale(next: SupportedLocale): void {
  if (!isSupportedLocale(next)) return
  localeRef.value = next
  writeStoredLocale(next)
  applyDocumentLocale(next)
}

export function useLocale() {
  const messages = computed(() => MESSAGES[localeRef.value])

  function translateError(key: GameErrorKey): string {
    return messages.value.errors[key]
  }

  return {
    locale: readonly(localeRef),
    messages,
    setLocale,
    translateError
  }
}
