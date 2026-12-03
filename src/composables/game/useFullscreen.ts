import { onScopeDispose, ref } from 'vue'
import {
  enterFullscreen,
  exitFullscreen,
  isFullscreenActive,
  isFullscreenSupported
} from '@/services/fullscreenService'

export function useFullscreen() {
  const isSupported = isFullscreenSupported()
  const isFullscreen = ref(isFullscreenActive())

  function syncFullscreen(): void {
    isFullscreen.value = isFullscreenActive()
  }

  async function toggleFullscreen(): Promise<void> {
    if (isFullscreen.value) {
      await exitFullscreen()
    } else {
      await enterFullscreen()
    }
    syncFullscreen()
  }

  if (typeof document !== 'undefined' && isSupported) {
    document.addEventListener('fullscreenchange', syncFullscreen)
    onScopeDispose(() => {
      document.removeEventListener('fullscreenchange', syncFullscreen)
    })
  }

  return {
    isFullscreen,
    isSupported,
    toggleFullscreen
  }
}
