import { computed, ref } from 'vue'

const STORAGE_KEY = 'salem-welcome-next-game'

function readPreference(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

export function useWelcomePreference() {
  const enabled = ref(readPreference())
  const welcomeEnabled = computed({
    get: () => enabled.value,
    set: (value: boolean) => {
      enabled.value = value
      try {
        localStorage.setItem(STORAGE_KEY, String(value))
      } catch {
        // Keep the preference in memory when storage is unavailable.
      }
    }
  })

  return { welcomeEnabled }
}
