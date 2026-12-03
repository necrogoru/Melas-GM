export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false
  return (
    document.fullscreenEnabled &&
    typeof document.documentElement.requestFullscreen === 'function'
  )
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false
  return document.fullscreenElement instanceof Element
}

export async function enterFullscreen(): Promise<boolean> {
  if (!isFullscreenSupported()) return false
  if (isFullscreenActive()) return true

  try {
    await document.documentElement.requestFullscreen()
    return true
  } catch {
    return false
  }
}

export async function exitFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined' || !isFullscreenActive()) return false

  try {
    await document.exitFullscreen()
    return true
  } catch {
    return false
  }
}
