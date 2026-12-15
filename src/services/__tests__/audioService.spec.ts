import { existsSync, statSync } from 'node:fs'
import { resolve as resolvePath } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocale } from '@/composables/game/useLocale'
import { NARRATION_CUE_IDS, getNarrationFallbackText } from '@/locales/narration'
import {
  AMBIENT_BASE_VOLUME,
  AMBIENT_DUCKED_VOLUME,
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
  static playErrorName = 'Error'

  src: string
  loop = false
  volume = 1
  currentTime = 0
  duration = 20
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
      return Promise.reject(Object.assign(new Error('Audio load failed'), { name: MockAudio.playErrorName }))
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
  gain = {
    value: 1,
    setValueAtTime: vi.fn<(value: number, time: number) => void>(),
    linearRampToValueAtTime: vi.fn<(value: number, time: number) => void>()
  }
  connect = vi.fn<(destination: unknown) => void>()
  disconnect = vi.fn<() => void>()
}

class MockBufferSource {
  private audioBuffer: object | null = null
  get buffer(): object | null {
    return this.audioBuffer
  }
  set buffer(value: object | null) {
    if (this.audioBuffer && value) throw new DOMException('Buffer already assigned', 'InvalidStateError')
    this.audioBuffer = value
  }
  loop = false
  private listeners = new Map<string, Set<() => void>>()
  addEventListener(event: string, handler: () => void): void {
    const handlers = this.listeners.get(event) ?? new Set<() => void>()
    handlers.add(handler)
    this.listeners.set(event, handlers)
  }
  removeEventListener(event: string, handler: () => void): void {
    this.listeners.get(event)?.delete(handler)
  }
  emit(event: string): void {
    const handlers = Array.from(this.listeners.get(event) ?? [])
    for (const handler of handlers) handler()
  }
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
  currentTime = 0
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
    return Promise.resolve({ data, duration: 20 })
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
    localStorage.clear()
    setLocale('es')
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    MockAudio.instances = []
    MockAudio.shouldFailPlay = false
    MockAudio.playErrorName = 'Error'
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
      context.currentTime = 0
      context.sources.length = 0
      context.gains.splice(1)
      context.resume.mockClear()
    }
  })

  afterEach(() => {
    stopNarration()
    stopAmbient()
    vi.useRealTimers()
    setMuted(false)
    globalThis.Audio = originalAudio
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: originalSpeechSynthesis
    })
    globalThis.SpeechSynthesisUtterance = originalUtterance
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('plays every daytime track once per shuffled cycle without a boundary repeat', () => {
    vi.stubGlobal('AudioContext', undefined)
    playAmbient('day')
    for (let index = 0; index < 9; index++) {
      MockAudio.instances[index]?.emit('ended')
    }
    const tracks = MockAudio.instances.map((audio) => audio.src)
    const expected = [
      '/audio/music-day.mp3',
      ...['2', '3', '4', '5'].map((number) => `/audio/music-day-${number}.m4a`)
    ]
    expect(new Set(tracks.slice(0, 5))).toEqual(new Set(expected))
    expect(new Set(tracks.slice(5, 10))).toEqual(new Set(expected))
    expect(tracks[4]).not.toBe(tracks[5])
  })

  it('randomizes the first daytime track', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.stubGlobal('AudioContext', undefined)
    playAmbient('day')
    expect(MockAudio.instances[0]?.src).not.toBe('/audio/music-day.mp3')
  })

  it('skips failed fallback tracks and stops after one failed cycle', async () => {
    vi.stubGlobal('AudioContext', undefined)
    MockAudio.shouldFailPlay = true
    playAmbient('day')
    await vi.waitFor(() => {
      expect(MockAudio.instances).toHaveLength(5)
    })
    await Promise.resolve()
    expect(MockAudio.instances).toHaveLength(5)
  })

  it('allows the same day phase to retry after all fallback tracks fail', async () => {
    vi.stubGlobal('AudioContext', undefined)
    MockAudio.shouldFailPlay = true
    playAmbient('day')
    await vi.waitFor(() => {
      expect(MockAudio.instances).toHaveLength(5)
    })
    MockAudio.shouldFailPlay = false
    playAmbient('day')
    expect(MockAudio.instances).toHaveLength(6)
    expect(MockAudio.instances[5]?.paused).toBe(false)
  })

  it('retries a bounded fallback cycle only after interaction when all tracks fail', async () => {
    vi.stubGlobal('AudioContext', undefined)
    MockAudio.shouldFailPlay = true
    playAmbient('day')
    await vi.waitFor(() => {
      expect(MockAudio.instances).toHaveLength(5)
    })
    await Promise.resolve()
    expect(MockAudio.instances).toHaveLength(5)
    document.dispatchEvent(new Event('pointerdown'))
    await vi.waitFor(() => {
      expect(MockAudio.instances).toHaveLength(10)
    })
    await Promise.resolve()
    expect(MockAudio.instances).toHaveLength(10)
    MockAudio.shouldFailPlay = false
    document.dispatchEvent(new Event('keydown'))
    expect(MockAudio.instances).toHaveLength(11)
    expect(MockAudio.instances[10]?.paused).toBe(false)
  })

  it('does not retry an exhausted day playlist after changing phase', async () => {
    vi.stubGlobal('AudioContext', undefined)
    MockAudio.shouldFailPlay = true
    playAmbient('day')
    await vi.waitFor(() => {
      expect(MockAudio.instances).toHaveLength(5)
    })
    MockAudio.shouldFailPlay = false
    playAmbient('night')
    document.dispatchEvent(new Event('pointerdown'))
    expect(MockAudio.instances).toHaveLength(6)
    expect(MockAudio.instances[5]?.src).toBe('/audio/music-night.mp3')
  })

  it.each(['welcome', 'night'] as const)('retries rejected %s fallback on unlock', async (track) => {
    vi.stubGlobal('AudioContext', undefined)
    MockAudio.shouldFailPlay = true
    playAmbient(track)
    await Promise.resolve()
    MockAudio.shouldFailPlay = false
    document.dispatchEvent(new Event('pointerdown'))
    expect(MockAudio.instances[0]?.paused).toBe(false)
  })

  it('advances on a fallback media error', () => {
    vi.stubGlobal('AudioContext', undefined)
    playAmbient('day')
    MockAudio.instances[0]?.emit('error')
    expect(MockAudio.instances).toHaveLength(2)
  })

  it('updates fallback fades without timeupdate events', () => {
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', undefined)
    playAmbient('day')
    const audio = MockAudio.instances[0]
    if (!audio) throw new Error('Expected fallback audio')
    audio.currentTime = 19.5
    vi.advanceTimersByTime(100)
    expect(audio.volume).toBeCloseTo(AMBIENT_BASE_VOLUME / 4)
    stopAmbient()
    vi.useRealTimers()
  })

  // Fallback tests run first: a successful decode caches its track.
  it('falls back to the HTMLAudio loop when decoding fails and retries on unlock', async () => {
    MockAudioContext.shouldFailDecode = true
    MockAudio.shouldFailPlay = true
    MockAudio.playErrorName = 'NotAllowedError'
    playAmbient('day')
    await vi.waitFor(() => {
      expect(MockAudio.instances).toHaveLength(1)
    })
    const audio = MockAudio.instances[0]
    expect(audio?.src).toBe('/audio/music-day.mp3')
    expect(audio?.loop).toBe(false)
    expect(audio?.paused).toBe(true)

    await Promise.resolve()
    MockAudio.shouldFailPlay = false
    unlockAudio()
    await Promise.resolve()
    expect(audio?.paused).toBe(false)
    if (audio) audio.currentTime = 2
    audio?.emit('timeupdate')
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
    expect(audio?.loop).toBe(false)
    expect(audio?.paused).toBe(false)
  })

  it('falls back to the HTMLAudio loop when AudioContext is unavailable', () => {
    vi.stubGlobal('AudioContext', undefined)
    playAmbient('day')
    expect(MockAudio.instances).toHaveLength(1)
    const audio = MockAudio.instances[0]
    expect(audio?.src).toBe('/audio/music-day.mp3')
    expect(audio?.loop).toBe(false)
    expect(audio?.volume).toBe(0)
    expect(audio?.paused).toBe(false)
  })

  it('schedules a prefetched next track before the current track ends', async () => {
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources.length).toBeGreaterThanOrEqual(2)
    })
    expect(context.sources[1]?.start).toHaveBeenCalledWith(20)
    stopAmbient()
    expect(context.sources[1]?.stop).toHaveBeenCalled()
    context.sources[0]?.emit('ended')
    context.sources[1]?.emit('ended')
    await Promise.resolve()
    expect(context.sources).toHaveLength(2)
  })

  it('continues when the scheduled source ends before the previous callback is delivered', async () => {
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources.length).toBeGreaterThanOrEqual(2)
    })
    context.currentTime = 40
    context.sources[1]?.emit('ended')
    await vi.waitFor(() => {
      expect(context.sources.length).toBeGreaterThanOrEqual(3)
    })
  })

  it('uses the actual late start time when scheduling the following track', async () => {
    let resolveNext: ((value: MockFetchResponse) => void) | undefined
    fetchMock.mockImplementation((url) => url === '/audio/music-day-2.m4a'
      ? new Promise((resolve) => {
        resolveNext = resolve
      })
      : Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }))
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(resolveNext).toBeDefined()
    })
    context.currentTime = 25
    resolveNext?.({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })
    expect(context.sources[1]?.start).toHaveBeenCalledWith(25)
    context.sources[0]?.emit('ended')
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(3)
    })
    expect(context.sources[2]?.start).toHaveBeenCalledWith(45)
  })

  it('evicts old decoded day tracks after advancing the playlist', async () => {
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })
    for (let index = 0; index < 3; index++) {
      context.sources[index]?.emit('ended')
      await vi.waitFor(() => {
        expect(context.sources.length).toBeGreaterThanOrEqual(index + 3)
      })
    }
    const previousFetches = fetchMock.mock.calls.filter(([url]) => url === '/audio/music-day.mp3').length
    stopAmbient()
    playAmbient('day')
    await vi.waitFor(() => {
      expect(fetchMock.mock.calls.filter(([url]) => url === '/audio/music-day.mp3')).toHaveLength(previousFetches + 1)
    })
  })

  it('clears decoded day buffers on stop', async () => {
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })
    const count = fetchMock.mock.calls.filter(([url]) => url === '/audio/music-day-2.m4a').length
    stopAmbient()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    playAmbient('day')
    await vi.waitFor(() => {
      expect(fetchMock.mock.calls.filter(([url]) => url === '/audio/music-day-2.m4a')).toHaveLength(count + 1)
    })
  })

  it('does not cache a day decode that finishes after stop', async () => {
    let resolveFetch: ((value: MockFetchResponse) => void) | undefined
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => {
      resolveFetch = resolve
    }))
    playAmbient('day')
    expect(resolveFetch).toBeDefined()
    stopAmbient()
    resolveFetch?.({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })
    await new Promise((resolve) => setTimeout(resolve, 0))
    playAmbient('day')
    await vi.waitFor(() => {
      expect(fetchMock.mock.calls.filter(([url]) => url === '/audio/music-day.mp3')).toHaveLength(2)
    })
  })

  it('recovers from a stalled prefetch and ignores its late result', async () => {
    let resolveNext: ((value: MockFetchResponse) => void) | undefined
    fetchMock.mockImplementation((url) => url === '/audio/music-day-2.m4a'
      ? new Promise((resolve) => {
        resolveNext = resolve
      })
      : Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }))
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(resolveNext).toBeDefined()
    })
    vi.useFakeTimers()
    context.sources[0]?.emit('ended')
    await vi.advanceTimersByTimeAsync(10000)
    expect(MockAudio.instances[0]?.src).toBe('/audio/music-day-2.m4a')
    resolveNext?.({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })
    await vi.advanceTimersByTimeAsync(0)
    expect(context.sources).toHaveLength(1)
    stopAmbient()
    vi.useRealTimers()
  })

  it('times out an initial day load and ignores a late result', async () => {
    let resolveFirst: ((value: MockFetchResponse) => void) | undefined
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => {
      resolveFirst = resolve
    }))
    vi.useFakeTimers()
    playAmbient('day')
    expect(resolveFirst).toBeDefined()
    await vi.advanceTimersByTimeAsync(10000)
    expect(MockAudio.instances[0]?.src).toBe('/audio/music-day.mp3')
    resolveFirst?.({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })
    await vi.advanceTimersByTimeAsync(0)
    expect(lastContext().sources).toHaveLength(0)
    stopAmbient()
    playAmbient('day')
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock.mock.calls.filter(([url]) => url === '/audio/music-day.mp3')).toHaveLength(2)
  })

  it('cancels the initial day timeout on a phase change', async () => {
    let resolveFirst: ((value: MockFetchResponse) => void) | undefined
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => {
      resolveFirst = resolve
    }))
    vi.useFakeTimers()
    playAmbient('day')
    playAmbient('night')
    await vi.advanceTimersByTimeAsync(10000)
    resolveFirst?.({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })
    await vi.advanceTimersByTimeAsync(0)
    expect(MockAudio.instances).toHaveLength(0)
    expect(lastContext().sources).toHaveLength(1)
    expect(lastContext().sources[0]?.loop).toBe(true)
  })

  it('cancels the stalled-prefetch timeout on a phase change', async () => {
    let resolveNext: ((value: MockFetchResponse) => void) | undefined
    fetchMock.mockImplementation((url) => url === '/audio/music-day-2.m4a'
      ? new Promise((resolve) => {
        resolveNext = resolve
      })
      : Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }))
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(resolveNext).toBeDefined()
    })
    vi.useFakeTimers()
    context.sources[0]?.emit('ended')
    playAmbient('night')
    await vi.advanceTimersByTimeAsync(10000)
    resolveNext?.({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })
    await vi.advanceTimersByTimeAsync(0)
    expect(MockAudio.instances).toHaveLength(0)
    expect(context.sources).toHaveLength(2)
    expect(context.sources[1]?.loop).toBe(true)
  })

  it('ignores fallback errors and fade timers after a phase switch', () => {
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', undefined)
    playAmbient('day')
    const day = MockAudio.instances[0]
    if (!day) throw new Error('Expected fallback audio')
    playAmbient('night')
    day.emit('error')
    day.emit('ended')
    vi.advanceTimersByTime(100)
    expect(MockAudio.instances).toHaveLength(2)
    expect(MockAudio.instances[1]?.volume).toBe(AMBIENT_BASE_VOLUME)
    stopAmbient()
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  })

  it('plays ambient as a looping Web Audio buffer source and stops it on switch and stop', async () => {
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })
    const daySource = context.sources[0]
    expect(fetchMock).toHaveBeenCalledWith('/audio/music-day.mp3')
    expect(daySource?.loop).toBe(false)
    expect(daySource?.start).toHaveBeenCalledWith(0)
    expect(daySource?.connect).toHaveBeenCalledWith(context.gains[1])
    expect(context.gains[0]?.gain.value).toBe(AMBIENT_BASE_VOLUME)

    playAmbient('night')
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(3)
    })
    expect(daySource?.stop).toHaveBeenCalled()
    expect(daySource?.disconnect).toHaveBeenCalled()
    const nightSource = context.sources[2]
    expect(nightSource?.loop).toBe(true)
    expect(nightSource?.buffer).not.toBeNull()

    stopAmbient()
    expect(nightSource?.stop).toHaveBeenCalled()
    expect(nightSource?.disconnect).toHaveBeenCalled()
  })

  it('caches looping ambient buffers per track', async () => {
    playAmbient('night')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(1)
    })
    const nightBuffer = context.sources[0]?.buffer
    const nightFetches = fetchMock.mock.calls.filter(([url]) => url === '/audio/music-night.mp3').length

    playAmbient('welcome')
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })

    playAmbient('night')
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(3)
    })
    expect(context.sources[2]?.buffer).toBe(nightBuffer)
    expect(fetchMock.mock.calls.filter(([url]) => url === '/audio/music-night.mp3')).toHaveLength(nightFetches)
  })

  it('syncs gain and resumes a suspended context on same-track re-call without restarting', async () => {
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })
    const gain = context.gains[0]
    if (gain) gain.gain.value = 0.9
    context.state = 'suspended'

    playAmbient('day')

    expect(gain?.gain.value).toBe(AMBIENT_BASE_VOLUME)
    expect(context.resume).toHaveBeenCalled()
    expect(context.sources).toHaveLength(2)
  })

  it.each<AudioCueId>([
    'welcome',
    'dawn-witches',
    'night-witches',
    'night-constable',
    'night-confession',
    'reveal-night',
    'reveal-witch-history',
    'victory-villagers',
    'victory-witches'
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
      expect(context.sources).toHaveLength(2)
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
      expect(context.sources).toHaveLength(2)
    })
    expect(context.sources[0]?.loop).toBe(false)
    expect(context.sources[0]?.start).toHaveBeenCalledWith(0)

    stopAmbient()
    context.state = 'suspended'
    MockAudioContext.shouldBlockResume = true
    playAmbient('night')
    await vi.waitFor(() => {
      expect(context.resume).toHaveBeenCalledTimes(3)
    })
    expect(context.sources).toHaveLength(2)

    MockAudioContext.shouldBlockResume = false
    document.dispatchEvent(new Event('keydown'))
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(3)
    })
    expect(context.sources[2]?.loop).toBe(true)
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

  it('defines the Town Crier cues with localized MP3 URLs and non-empty fallback text', async () => {
    const expectedCueIds: AudioCueId[] = [
      'welcome',
      'dawn-witches',
      'dawn-village',
      'night-witches',
      'night-constable',
      'night-confession',
      'reveal-night',
      'reveal-witch-history',
      'victory-villagers',
      'victory-witches'
    ]

    expect(new Set(NARRATION_CUE_IDS)).toEqual(new Set(expectedCueIds))

    for (const locale of ['es', 'en', 'de'] as const) {
      setLocale(locale)
      for (const cueId of expectedCueIds) {
        MockAudio.instances = []
        const cuePromise = playCue(cueId)
        const expectedSrc = locale === 'es' ? `/audio/${cueId}.mp3` : `/audio/${locale}/${cueId}.mp3`
        expect(MockAudio.instances[0]?.src).toBe(expectedSrc)
        expect(getNarrationFallbackText(locale, cueId).trim().length).toBeGreaterThan(0)
        MockAudio.instances[0]?.emit('ended')
        await cuePromise
      }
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
    playSfx('witch-laugh')

    expect(MockAudio.instances.map((instance) => instance.src)).toEqual([
      '/audio/sfx-start.mp3',
      '/audio/sfx-dawn.mp3',
      '/audio/sfx-day.mp3',
      '/audio/sfx-night.mp3',
      '/audio/sfx-reveal.mp3',
      '/audio/sfx-witch-laugh.mp3'
    ])
    for (const instance of MockAudio.instances) {
      expect(instance.volume).toBe(SFX_VOLUME)
      expect(instance.paused).toBe(false)
    }

    setMuted(true)
    playSfx('reveal')
    expect(MockAudio.instances).toHaveLength(6)
  })

  it('stops a laugh without touching the music', async () => {
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })

    const stopLaugh = playSfx('witch-laugh')
    const laugh = MockAudio.instances[0]
    stopLaugh?.()

    expect(laugh?.paused).toBe(true)
    expect(context.gains[0]?.gain.value).toBe(AMBIENT_BASE_VOLUME)
    expect(context.sources).toHaveLength(2)
    expect(context.sources[0]?.stop).not.toHaveBeenCalled()
  })

  it('does not start a pending next song after switching phases', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    let resolveNext: ((value: MockFetchResponse) => void) | undefined
    fetchMock.mockImplementation((url) => url === '/audio/music-day-3.m4a'
      ? new Promise((resolve) => {
        resolveNext = resolve
      })
      : Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }))
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(1)
    })
    expect(resolveNext).toBeDefined()
    context.sources[0]?.emit('ended')
    playAmbient('night')
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })
    resolveNext?.({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })
    await Promise.resolve()
    await Promise.resolve()
    expect(context.sources).toHaveLength(2)
  })

  it('fades Web Audio tracks and advances through the playlist', async () => {
    playAmbient('day')
    const context = lastContext()
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })
    const fade = context.gains[1]
    expect(fade?.gain.setValueAtTime).toHaveBeenCalledWith(0, 0)
    expect(fade?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, 2)
    expect(fade?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 20)
    context.sources[0]?.emit('ended')
    await vi.waitFor(() => {
      expect(context.sources).toHaveLength(2)
    })
    expect(context.sources[1]?.loop).toBe(false)
  })

  it('fades fallback playback while respecting mute and narration', async () => {
    vi.stubGlobal('AudioContext', undefined)
    playAmbient('day')
    const audio = MockAudio.instances[0]
    if (!audio) throw new Error('Expected fallback audio')
    audio.currentTime = 1
    audio.emit('timeupdate')
    expect(audio.volume).toBe(AMBIENT_BASE_VOLUME / 2)
    const narration = playCue('welcome')
    expect(audio.volume).toBe(AMBIENT_DUCKED_VOLUME / 2)
    setMuted(true)
    expect(audio.volume).toBe(0)
    setMuted(false)
    audio.currentTime = 19
    audio.emit('timeupdate')
    expect(audio.volume).toBe(AMBIENT_BASE_VOLUME / 2)
    MockAudio.instances[1]?.emit('ended')
    await narration
    audio.emit('ended')
    expect(MockAudio.instances[2]?.volume).toBe(0)
  })

  it('has generated ambient music and stage SFX MP3 files in public/audio', () => {
    const audioDir = resolvePath(process.cwd(), 'public/audio')
    const expectedFiles = [
      'music-welcome.mp3',
      'music-day.mp3',
      'music-night.mp3',
      'sfx-start.mp3',
      'sfx-dawn.mp3',
      'sfx-day.mp3',
      'sfx-night.mp3',
      'sfx-reveal.mp3',
      'sfx-witch-laugh.mp3'
    ]

    for (const file of expectedFiles) {
      expect(existsSync(resolvePath(audioDir, file)), `${file} should exist in public/audio`).toBe(true)
    }
  })

  it('has generated non-empty narration MP3 files for all active cues in public/audio', () => {
    const audioDir = resolvePath(process.cwd(), 'public/audio')
    const expectedCueFiles = [
      'welcome.mp3',
      'dawn-witches.mp3',
      'night-witches.mp3',
      'night-constable.mp3',
      'night-confession.mp3',
      'reveal-night.mp3',
      'reveal-witch-history.mp3',
      'victory-villagers.mp3',
      'victory-witches.mp3'
    ]

    for (const file of expectedCueFiles) {
      const filePath = resolvePath(audioDir, file)
      expect(existsSync(filePath), `${file} should exist in public/audio`).toBe(true)
      expect(statSync(filePath).size, `${file} should be non-empty`).toBeGreaterThan(0)
    }
  })

  it.each([
    { locale: 'en' as const, prefix: '/audio/en/', speechLang: 'en-US' },
    { locale: 'de' as const, prefix: '/audio/de/', speechLang: 'de-DE' },
    { locale: 'es' as const, prefix: '/audio/', speechLang: 'es-ES' }
  ])('plays localized MP3 URLs and falls back to $speechLang speech without stage directions for $locale', async ({
    locale,
    prefix,
    speechLang
  }) => {
    setLocale(locale)

    for (const cueId of NARRATION_CUE_IDS) {
      MockAudio.instances = []
      MockAudio.shouldFailPlay = false
      const promise = playCue(cueId)
      const audio = MockAudio.instances[0]
      expect(audio?.src).toBe(`${prefix}${cueId}.mp3`)
      audio?.emit('ended')
      await promise
    }

    MockAudio.shouldFailPlay = true
    const speakMock = vi.fn<(utterance: MockUtterance) => void>((utterance) => {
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

    await playCue('victory-witches')

    expect(speakMock).toHaveBeenCalledTimes(1)
    const spoken = speakMock.mock.calls[0]?.[0]
    expect(spoken?.lang).toBe(speechLang)
    expect(spoken?.text).toBe(getNarrationFallbackText(locale, 'victory-witches'))
    expect(spoken?.text).not.toContain('[laughs]')
    expect(spoken?.text).not.toContain('[excited]')
  })

  it('finishes a playing cue in its snapshotted language when locale changes mid-playback, then uses new locale on next cue', async () => {
    setLocale('en')
    const speakMock = vi.fn<(utterance: MockUtterance) => void>((utterance) => {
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

    const firstCue = playCue('dawn-witches')
    const firstAudio = MockAudio.instances[0]
    expect(firstAudio?.src).toBe('/audio/en/dawn-witches.mp3')

    // Switch locale while English cue is still playing
    setLocale('de')
    firstAudio?.emit('error')
    await firstCue

    // Fallback for the interrupted/failed English cue must still use English
    expect(speakMock).toHaveBeenCalledTimes(1)
    expect(speakMock.mock.calls[0]?.[0]?.lang).toBe('en-US')
    expect(speakMock.mock.calls[0]?.[0]?.text).toBe(getNarrationFallbackText('en', 'dawn-witches'))

    // Next cue or replay snapshots the new German locale
    const secondCue = playCue('dawn-witches')
    const secondAudio = MockAudio.instances[1]
    expect(secondAudio?.src).toBe('/audio/de/dawn-witches.mp3')
    secondAudio?.emit('ended')
    await secondCue
  })

  it('has generated non-empty English and German narration MP3 files for all 10 cues', () => {
    const audioDir = resolvePath(process.cwd(), 'public/audio')
    for (const locale of ['en', 'de'] as const) {
      for (const cueId of NARRATION_CUE_IDS) {
        const filePath = resolvePath(audioDir, locale, `${cueId}.mp3`)
        expect(existsSync(filePath), `${locale}/${cueId}.mp3 should exist`).toBe(true)
        expect(statSync(filePath).size, `${locale}/${cueId}.mp3 should be non-empty`).toBeGreaterThan(0)
      }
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
