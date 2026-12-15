import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initLocale, setLocale, useLocale } from '@/composables/game/useLocale'
import {
  LOCALE_STORAGE_KEY,
  MESSAGES,
  readStoredLocale,
  resolveBrowserLocale,
  SUPPORTED_LOCALES
} from '@/locales'
import { SALEM_CHARACTERS } from '@/data/characters'

function mockNavigatorLanguages(languages: readonly string[], language = 'en-US') {
  Object.defineProperty(navigator, 'languages', {
    configurable: true,
    value: languages
  })
  Object.defineProperty(navigator, 'language', {
    configurable: true,
    value: language
  })
}

describe('locale resolution and persistence', () => {
  const originalLanguages = Object.getOwnPropertyDescriptor(navigator, 'languages')
  const originalLanguage = Object.getOwnPropertyDescriptor(navigator, 'language')

  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    if (originalLanguages) {
      Object.defineProperty(navigator, 'languages', originalLanguages)
    } else {
      Reflect.deleteProperty(navigator, 'languages')
    }
    if (originalLanguage) {
      Object.defineProperty(navigator, 'language', originalLanguage)
    } else {
      Reflect.deleteProperty(navigator, 'language')
    }
    vi.restoreAllMocks()
  })

  it('resolves regional and ranked browser languages and falls back to English', () => {
    expect(resolveBrowserLocale(['de-AT', 'en-US'])).toBe('de')
    expect(resolveBrowserLocale(['es-MX', 'en-US'])).toBe('es')
    expect(resolveBrowserLocale(['fr-FR', 'de-CH', 'es-ES'])).toBe('de')
    expect(resolveBrowserLocale(['fr-FR', 'ja-JP'])).toBe('en')
    expect(resolveBrowserLocale([])).toBe('en')
  })

  it('does not persist inferred browser locale on init', () => {
    mockNavigatorLanguages(['de-AT'])
    const initial = initLocale()

    expect(initial).toBe('de')
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull()
    expect(document.documentElement.lang).toBe('de')
    expect(document.title).toBe('Salem 1692 · Spielleiter')
  })

  it('prefers valid explicit storage over browser preferences and ignores malformed storage', () => {
    mockNavigatorLanguages(['de-AT'])
    localStorage.setItem(LOCALE_STORAGE_KEY, 'es')

    expect(initLocale()).toBe('es')
    expect(document.documentElement.lang).toBe('es')

    localStorage.setItem(LOCALE_STORAGE_KEY, '../../de')
    expect(readStoredLocale()).toBeNull()
    expect(initLocale()).toBe('de')
  })

  it('survives inaccessible localStorage in privacy mode', () => {
    mockNavigatorLanguages(['es-MX'])
    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Blocked', 'SecurityError')
      }
    })

    try {
      expect(readStoredLocale()).toBeNull()
      expect(initLocale()).toBe('es')
      setLocale('de')
      expect(useLocale().locale.value).toBe('de')
      expect(document.documentElement.lang).toBe('de')
    } finally {
      if (descriptor) Object.defineProperty(window, 'localStorage', descriptor)
    }
  })

  it('persists only explicit setLocale selections and updates document metadata', () => {
    mockNavigatorLanguages(['en-US'])
    initLocale()
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull()

    setLocale('de')
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('de')
    expect(document.documentElement.lang).toBe('de')
    expect(document.title).toBe('Salem 1692 · Spielleiter')
  })

  it('provides complete character details for every supported locale', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const dict = MESSAGES[locale]
      for (const character of SALEM_CHARACTERS) {
        expect(dict.characters[character.id].roleHint.length).toBeGreaterThan(0)
        expect(dict.characters[character.id].ability.length).toBeGreaterThan(0)
      }
    }
  })
})
