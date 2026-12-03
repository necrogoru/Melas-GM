import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  enterFullscreen,
  exitFullscreen,
  isFullscreenActive,
  isFullscreenSupported
} from '@/services/fullscreenService'

describe('fullscreenService', () => {
  const originalFullscreenEnabled = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled')
  const originalFullscreenElement = Object.getOwnPropertyDescriptor(document, 'fullscreenElement')
  const originalRequestFullscreen = Object.getOwnPropertyDescriptor(
    document.documentElement,
    'requestFullscreen'
  )
  const originalExitFullscreen = Object.getOwnPropertyDescriptor(document, 'exitFullscreen')

  function restoreDescriptors() {
    if (originalFullscreenEnabled) {
      Object.defineProperty(document, 'fullscreenEnabled', originalFullscreenEnabled)
    } else {
      Reflect.deleteProperty(document, 'fullscreenEnabled')
    }

    if (originalFullscreenElement) {
      Object.defineProperty(document, 'fullscreenElement', originalFullscreenElement)
    } else {
      Reflect.deleteProperty(document, 'fullscreenElement')
    }

    if (originalRequestFullscreen) {
      Object.defineProperty(
        document.documentElement,
        'requestFullscreen',
        originalRequestFullscreen
      )
    } else {
      Reflect.deleteProperty(document.documentElement, 'requestFullscreen')
    }

    if (originalExitFullscreen) {
      Object.defineProperty(document, 'exitFullscreen', originalExitFullscreen)
    } else {
      Reflect.deleteProperty(document, 'exitFullscreen')
    }
  }

  afterEach(() => {
    restoreDescriptors()
    vi.restoreAllMocks()
  })

  it('reports unsupported when fullscreenEnabled is false or requestFullscreen is missing', () => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false })
    expect(isFullscreenSupported()).toBe(false)

    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true })
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: undefined
    })
    expect(isFullscreenSupported()).toBe(false)
  })

  it('enters and exits fullscreen when supported', async () => {
    let activeElement: Element | null = null
    const requestFullscreen = vi.fn<() => Promise<void>>(() => {
      activeElement = document.documentElement
      return Promise.resolve()
    })
    const exitFullscreenMock = vi.fn<() => Promise<void>>(() => {
      activeElement = null
      return Promise.resolve()
    })

    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true })
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => activeElement
    })
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen
    })
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exitFullscreenMock
    })

    expect(isFullscreenSupported()).toBe(true)
    expect(isFullscreenActive()).toBe(false)

    expect(await enterFullscreen()).toBe(true)
    expect(requestFullscreen).toHaveBeenCalledTimes(1)
    expect(isFullscreenActive()).toBe(true)

    expect(await enterFullscreen()).toBe(true)
    expect(requestFullscreen).toHaveBeenCalledTimes(1)

    expect(await exitFullscreen()).toBe(true)
    expect(exitFullscreenMock).toHaveBeenCalledTimes(1)
    expect(isFullscreenActive()).toBe(false)
  })

  it('returns false safely when requestFullscreen or exitFullscreen rejects', async () => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true })
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: vi.fn<() => Promise<void>>().mockRejectedValue(new Error('Denied'))
    })
    expect(await enterFullscreen()).toBe(false)

    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      value: document.documentElement
    })
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: vi.fn<() => Promise<void>>().mockRejectedValue(new Error('Exit failed'))
    })
    expect(await exitFullscreen()).toBe(false)
  })
})
