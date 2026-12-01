import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AMBIENT_BASE_VOLUME,
  AMBIENT_DUCKED_VOLUME,
  AUDIO_CUES,
  SFX_VOLUME,
  getAmbientVolume,
  isMuted,
  playAmbient,
  playCue,
  playSfx,
  setMuted,
  stopAmbient,
  stopNarration,
  toggleMute,
  unlockAudio,
  type AudioCueId
} from '@/services/audioService'
import {
  isWakeLockActive,
  isWakeLockSupported,
  releaseWakeLock,
  requestWakeLock
} from '@/services/wakeLockService'

type EventHandler = () => void

class MockAudio {
  static instances: MockAudio[] = []
  static shouldFailPlay = false

  src: string
  loop = false
  volume = 1
  currentTime = 0
  paused = true
  private listeners = new Map<string, Set<EventHandler>>()

  constructor(src = '') {
    this.src = src
    MockAudio.instances.push(this)
  }

  addEventListener(event: string, handler: EventHandler): void {
    const existing = this.listeners.get(event) ?? new Set<EventHandler>()
    existing.add(handler)
    this.listeners.set(event, existing)
  }

  removeEventListener(event: string, handler: EventHandler): void {
    this.listeners.get(event)?.delete(handler)
  }

  emit(event: string): void {
    for (const handler of this.listeners.get(event) ?? []) {
      handler()
    }
  }

  play(): Promise<void> {
    if (MockAudio.shouldFailPlay) {
      return Promise.reject(new Error('Audio load failed'))
    }
    this.paused = false
    return Promise.resolve()
  }

  pause(): void {
    this.paused = true
  }
}

class MockUtterance {
  text: string
  lang = ''
  rate = 1
  private listeners = new Map<string, Set<EventHandler>>()

  constructor(text: string) {
    this.text = text
  }

  addEventListener(event: string, handler: EventHandler): void {
    const existing = this.listeners.get(event) ?? new Set<EventHandler>()
    existing.add(handler)
    this.listeners.set(event, existing)
  }

  removeEventListener(event: string, handler: EventHandler): void {
    this.listeners.get(event)?.delete(handler)
  }

  emit(event: string): void {
    for (const handler of this.listeners.get(event) ?? []) {
      handler()
    }
  }
}

class MockGainNode {
  gain = { value: 1 }
  connect = vi.fn<(destination: unknown) => void>()
}

class MockBufferSource {
  buffer: object | null = null
  loop = false
  start = vi.fn<(when?: number) => void>()
  stop = vi.fn<() => void>()
  connect = vi.fn<(destination: unknown) => void>()
  disconnect = vi.fn<() => void>()
}

class MockAudioContext {
  static instances: MockAudioContext[] = []
  static shouldFailDecode = false
  static shouldBlockResume = false

  state: 'suspended' | 'running' = 'running'
  destination = {}
  gains: MockGainNode[] = []
  sources: MockBufferSource[] = []
  resume = vi.fn<() => Promise<void>>(() => {
    if (!MockAudioContext.shouldBlockResume) {
      this.state = 'running'
    }
    return Promise.resolve()
  })

  constructor() {
    MockAudioContext.instances.push(this)
  }

  createGain(): MockGainNode {
    const gain = new MockGainNode()
    this.gains.push(gain)
    return gain
  }

  createBufferSource(): MockBufferSource {
    const source = new MockBufferSource()
    this.sources.push(source)
    return source
  }

  decodeAudioData(data: ArrayBuffer): Promise<object> {
    if (MockAudioContext.shouldFailDecode) {
      return Promise.reject(new Error('Ambient decode failed'))
    }
    return Promise.resolve({ data })
  }
}

interface MockFetchResponse {
  ok: boolean
  arrayBuffer: () => Promise<ArrayBuffer>
}

function createFetchMock() {
  return vi.fn<(url: string) => Promise<MockFetchResponse>>(() =>
    Promise.resolve({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8))
    })
  )
}

describe('audioService', () => {
  const originalAudio = globalThis.Audio
  const originalSpeechSynthesis = window.speechSynthesis
  const originalUtterance = globalThis.SpeechSynthesisUtterance
  let fetchMock = createFetchMock()

  const lastContext = (): MockAudioContext => {
    const instances = MockAudioContext.instances
    const context = instances[instances.length - 1]
    if (!context) throw new Error('Expected playAmbient to create an AudioContext')
    return context
  }

  beforeEach(() => {
    MockAudio.instances = []
    MockAudio.shouldFailPlay = false
    MockAudioContext.shouldFailDecode = false
    MockAudioContext.shouldBlockResume = false
    vi.stubGlobal('Audio', MockAudio)
    vi.stubGlobal('AudioContext', MockAudioContext)
    fetchMock = createFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    setMuted(false)
    stopNarration()
    stopAmbient()
    const instances = MockAudioContext.instances
    const context = instances[instances.length - 1]
    if (context) {
      context.state = 'running'
      context.sources.length = 0
      context.resume.mockClear()
    }
  })

  afterEach(() => {
    stopNarration()
    stopAmbient()
    setMuted(false)
    globalThis.Audio = originalAudio
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: originalSpeechSynthesis
    })
    globalThis.SpeechSynthesisUtterance = originalUtterance
    vi.unstubAllGlobals()
  })

  // Fallback tests run first: a successful decode caches its track for the module's lifetime.
  it('falls back to the HTMLAudio loop when decoding fails and retries on unlock', async () => {
    MockAudioContext.shouldFailDecode = true
    MockAudio.shouldFailPlay = true
    playAmbient('day')
    await vi.waitFor(() => {
      expect(MockAudio.instances).toHaveLength(1)
    })
    const audio = MockAudio.instances[0]
    expect(audio?.src).toBe('/audio/music-day.mp3')
    expect(audio?.loop).toBe(true)
    expect(audio?.paused).toBe(true)

    await Promise.resolve()
    MockAudio.shouldFailPlay = false
    unlockAudio()
    await Promise.resolve()
    expect(audio?.paused).toBe(false)
    expect(audio?.volume).toBe(AMBIENT_BASE_VOLUME)
  })

  it('falls back to the HTMLAudio loop when the track fetch fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'))
    playAmbient('day')
    await vi.waitFor(() => {
      expect(MockAudio.instances).toHaveLength(1)
    })
    const audio = MockAudio.instances[0]
    expect(audio?.src).toBe('/audio/music-day.mp3')
    expect(audio?.loop).toBe(true)
    expect(audio?.paused).toBe(false)
  })

  it('falls back to the HTMLAudio loop when AudioContext is unavailable', () => {
    vi.stubGlobal('AudioContext', undefined)
    playAmbient('day')
    expect(MockAudio.instances).toHaveLength(1)
    const audio = MockAudio.instances[0]
    expect(audio?.src).toBe('/audio/music-day.mp3')
    expect(audio?.loop).toBe(true)
    expect(audio?.volume).toBe(AMBIENT_BASE_VOLUME)
    expect(audio?.paused).toBe(false)
  })

  it('plays ambient as a looping Web Audio buffer source and stops it on switch and stop', async () => {
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(1)
    })
    const daySource = context.sources[0]
    expect(fetchMock).toHaveBeenCalledWith('/audio/music-day.mp3')
    expect(daySource?.loop).toBe(true)
    expect(daySource?.start).toHaveBeenCalledWith(0)
    expect(daySource?.connect).toHaveBeenCalledWith(context.gains[0])
    expect(context.gains[0]?.gain.value).toBe(AMBIENT_BASE_VOLUME)

    playAmbient('night')
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })
    expect(daySource?.stop).toHaveBeenCalled()
    expect(daySource?.disconnect).toHaveBeenCalled()
    const nightSource = context.sources[1]
    expect(nightSource?.loop).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith('/audio/music-night.mp3')

    stopAmbient()
    expect(nightSource?.stop).toHaveBeenCalled()
    expect(nightSource?.disconnect).toHaveBeenCalled()
  })

  it('caches decoded ambient buffers per track', async () => {
    const countDayFetches = () =>
      fetchMock.mock.calls.filter(([url]) => url === '/audio/music-day.mp3').length

    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(1)
    })
    const dayBuffer = context.sources[0]?.buffer
    const dayFetches = countDayFetches()

    playAmbient('night')
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })

    playAmbient('day')
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(3)
    })
    expect(context.sources[2]?.buffer).toBe(dayBuffer)
    expect(countDayFetches()).toBe(dayFetches)
  })

  it('syncs gain and resumes a suspended context on same-track re-call without restarting', async () => {
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(1)
    })
    const gain = context.gains[0]
    if (gain) gain.gain.value = 0.9
    context.state = 'suspended'

    playAmbient('day')

    expect(gain?.gain.value).toBe(AMBIENT_BASE_VOLUME)
    expect(context.resume).toHaveBeenCalled()
    expect(context.sources).toHaveLength(1)
  })

  it.each<AudioCueId>([
    'welcome',
    'dawn-witches',
    'night-witches',
    'night-constable',
    'night-confession',
    'reveal-night'
  ])('ducks ambient gain while playing %s and restores it when ended', async (cueId) => {
    playAmbient('night')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(1)
    })
    const gain = context.gains[0]
    expect(gain?.gain.value).toBe(AMBIENT_BASE_VOLUME)

    const cuePromise = playCue(cueId)
    expect(MockAudio.instances).toHaveLength(1)

    const cueAudio = MockAudio.instances[0]
    expect(cueAudio?.src).toBe(`/audio/${cueId}.mp3`)
    expect(getAmbientVolume()).toBe(AMBIENT_DUCKED_VOLUME)
    expect(gain?.gain.value).toBe(AMBIENT_DUCKED_VOLUME)

    cueAudio?.emit('ended')
    await cuePromise

    expect(getAmbientVolume()).toBe(AMBIENT_BASE_VOLUME)
    expect(gain?.gain.value).toBe(AMBIENT_BASE_VOLUME)
  })

  it('mutes ambient gain and skips narration when muted', async () => {
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(1)
    })
    const gain = context.gains[0]

    expect(isMuted()).toBe(false)
    expect(toggleMute()).toBe(true)
    expect(isMuted()).toBe(true)
    expect(gain?.gain.value).toBe(0)

    await playCue('night-constable')
    expect(MockAudio.instances).toHaveLength(0)

    expect(toggleMute()).toBe(false)
    expect(gain?.gain.value).toBe(AMBIENT_BASE_VOLUME)
  })

  it('interrupts the welcome narration when El Alba begins', () => {
    void playCue('welcome')
    const welcome = MockAudio.instances[0]
    expect(welcome?.paused).toBe(false)

    void playCue('dawn-witches')

    expect(welcome?.paused).toBe(true)
    expect(MockAudio.instances[1]?.src).toBe('/audio/dawn-witches.mp3')
    expect(MockAudio.instances[1]?.paused).toBe(false)
  })

  it('starts pending ambient playback on pointerdown and keydown unlock', async () => {
    MockAudioContext.shouldBlockResume = true
    playAmbient('day')
    const context = lastContext()
    context.state = 'suspended'
    await vi.waitFor(() => {
      expect(context.resume).toHaveBeenCalledTimes(1)
    })
    expect(context.sources).toHaveLength(0)

    MockAudioContext.shouldBlockResume = false
    document.dispatchEvent(new Event('pointerdown'))
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(1)
    })
    expect(context.sources[0]?.loop).toBe(true)
    expect(context.sources[0]?.start).toHaveBeenCalledWith(0)

    stopAmbient()
    context.state = 'suspended'
    MockAudioContext.shouldBlockResume = true
    playAmbient('night')
    await vi.waitFor(() => {
      expect(context.resume).toHaveBeenCalledTimes(3)
    })
    expect(context.sources).toHaveLength(1)

    MockAudioContext.shouldBlockResume = false
    document.dispatchEvent(new Event('keydown'))
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })
    expect(context.sources[1]?.loop).toBe(true)
  })

  it('clears pending ambient playback on stop', async () => {
    MockAudioContext.shouldBlockResume = true
    playAmbient('day')
    const context = lastContext()
    context.state = 'suspended'
    await vi.waitFor(() => {
      expect(context.resume).toHaveBeenCalled()
    })
    expect(context.sources).toHaveLength(0)

    stopAmbient()
    MockAudioContext.shouldBlockResume = false
    unlockAudio()
    document.dispatchEvent(new Event('pointerdown'))
    await Promise.resolve()

    expect(context.sources).toHaveLength(0)
  })

  it('defines the Town Crier cues with MP3 sources and Spanish fallback text', () => {
    const expectedCueIds: AudioCueId[] = [
      'welcome',
      'dawn-witches',
      'dawn-village',
      'night-witches',
      'night-constable',
      'night-confession',
      'reveal-night'
    ]

    expect(new Set(Object.keys(AUDIO_CUES))).toEqual(new Set(expectedCueIds))
    for (const cueId of expectedCueIds) {
      expect(AUDIO_CUES[cueId].src).toBe(`/audio/${cueId}.mp3`)
      expect(AUDIO_CUES[cueId].fallbackText.trim().length).toBeGreaterThan(0)
    }
  })

  it('falls back to Spanish speechSynthesis when MP3 fails to play', async () => {
    MockAudio.shouldFailPlay = true

    const speakMock = vi.fn<(utterance: MockUtterance) => void>((utterance) => {
      expect(getAmbientVolume()).toBe(AMBIENT_DUCKED_VOLUME)
      utterance.emit('end')
    })

    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: {
        speak: speakMock,
        cancel: vi.fn<() => void>()
      }
    })
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance)

    playAmbient('day')
    await playCue('dawn-witches')

    expect(speakMock).toHaveBeenCalledTimes(1)
    const spoken = speakMock.mock.calls[0]?.[0]
    expect(spoken?.lang).toBe('es-ES')
    expect(spoken?.text.length).toBeGreaterThan(0)
    expect(getAmbientVolume()).toBe(AMBIENT_BASE_VOLUME)
  })

  it('resolves gracefully when both MP3 and speechSynthesis are unavailable', async () => {
    MockAudio.shouldFailPlay = true
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: undefined
    })

    await expect(playCue('night-confession')).resolves.toBeUndefined()
  })

  it('plays stage SFX and skips SFX when muted', () => {
    playSfx('start')
    playSfx('dawn')
    playSfx('day')
    playSfx('night')
    playSfx('reveal')

    expect(MockAudio.instances.map((instance) => instance.src)).toEqual([
      '/audio/sfx-start.mp3',
      '/audio/sfx-dawn.mp3',
      '/audio/sfx-day.mp3',
      '/audio/sfx-night.mp3',
      '/audio/sfx-reveal.mp3'
    ])
    for (const instance of MockAudio.instances) {
      expect(instance.volume).toBe(SFX_VOLUME)
      expect(instance.paused).toBe(false)
    }

    setMuted(true)
    playSfx('reveal')
    expect(MockAudio.instances).toHaveLength(5)
  })

  it('has generated ambient music and stage SFX MP3 files in public/audio', () => {
    const audioDir = resolve(process.cwd(), 'public/audio')
    const expectedFiles = [
      'music-welcome.mp3',
      'music-day.mp3',
      'music-night.mp3',
      'sfx-start.mp3',
      'sfx-dawn.mp3',
      'sfx-day.mp3',
      'sfx-night.mp3',
      'sfx-reveal.mp3'
    ]

    for (const file of expectedFiles) {
      expect(existsSync(resolve(audioDir, file)), `${file} should exist in public/audio`).toBe(true)
    }
  })

  it('has generated non-empty narration MP3 files for all active cues in public/audio', () => {
    const audioDir = resolve(process.cwd(), 'public/audio')
    const expectedCueFiles = [
      'welcome.mp3',
      'dawn-witches.mp3',
      'night-witches.mp3',
      'night-constable.mp3',
      'night-confession.mp3',
      'reveal-night.mp3'
    ]

    for (const file of expectedCueFiles) {
      const filePath = resolve(audioDir, file)
      expect(existsSync(filePath), `${file} should exist in public/audio`).toBe(true)
      expect(statSync(filePath).size, `${file} should be non-empty`).toBeGreaterThan(0)
    }
  })
})

describe('wakeLockService', () => {
  afterEach(async () => {
    await releaseWakeLock()
    vi.restoreAllMocks()
  })

  it('handles unsupported environments gracefully', async () => {
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: undefined
    })

    expect(isWakeLockSupported()).toBe(false)
    await expect(requestWakeLock()).resolves.toBe(false)
    expect(isWakeLockActive()).toBe(false)
  })

  it('acquires wake lock, re-acquires on visibilitychange, and releases cleanly', async () => {
    const releaseMock = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    const listeners = new Map<string, Set<() => void>>()

    const createSentinel = () => ({
      released: false,
      type: 'screen' as const,
      release: releaseMock,
      addEventListener: (event: string, handler: () => void) => {
        const set = listeners.get(event) ?? new Set<() => void>()
        set.add(handler)
        listeners.set(event, set)
      },
      removeEventListener: (event: string, handler: () => void) => {
        listeners.get(event)?.delete(handler)
      },
      dispatchEvent: () => true,
      onrelease: null
    })

    type MockSentinel = {
      released: boolean
      type: 'screen'
      release: typeof releaseMock
      addEventListener: (event: string, handler: () => void) => void
      removeEventListener: (event: string, handler: () => void) => void
      dispatchEvent: () => boolean
      onrelease: null
    }

    const requestMock = vi
      .fn<() => Promise<MockSentinel>>()
      .mockImplementation(() => Promise.resolve(createSentinel()))

    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: requestMock }
    })

    expect(isWakeLockSupported()).toBe(true)
    await expect(requestWakeLock()).resolves.toBe(true)
    expect(requestMock).toHaveBeenCalledWith('screen')
    expect(isWakeLockActive()).toBe(true)

    // Simulate OS releasing the wake lock when tab is hidden, then returning visible
    for (const handler of listeners.get('release') ?? []) {
      handler()
    }
    expect(isWakeLockActive()).toBe(false)

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible'
    })
    document.dispatchEvent(new Event('visibilitychange'))

    await vi.waitFor(() => {
      expect(requestMock).toHaveBeenCalledTimes(2)
    })
    expect(isWakeLockActive()).toBe(true)

    await releaseWakeLock()
    expect(releaseMock).toHaveBeenCalledTimes(1)
    expect(isWakeLockActive()).toBe(false)
  })
})
