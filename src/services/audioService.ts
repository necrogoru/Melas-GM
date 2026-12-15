export type AudioCueId =
  | 'welcome'
  | 'dawn-witches'
  | 'dawn-village'
  | 'night-witches'
  | 'night-constable'
  | 'night-confession'
  | 'reveal-night'
  | 'reveal-witch-history'
  | 'victory-villagers'
  | 'victory-witches'

export type AmbientTrackId = 'welcome' | 'day' | 'night'

export type SfxId = 'start' | 'dawn' | 'day' | 'night' | 'reveal' | 'witch-laugh'

interface AudioCueDefinition {
  src: string
  fallbackText: string
}

export const AMBIENT_BASE_VOLUME = 0.25
export const AMBIENT_DUCKED_VOLUME = 0.06
export const SFX_VOLUME = 0.5

export const AMBIENT_TRACKS: Record<AmbientTrackId, string> = {
  welcome: '/audio/music-welcome.mp3',
  day: '/audio/music-day.mp3',
  night: '/audio/music-night.mp3'
}

export const SFX_TRACKS: Record<SfxId, string> = {
  start: '/audio/sfx-start.mp3',
  dawn: '/audio/sfx-dawn.mp3',
  day: '/audio/sfx-day.mp3',
  night: '/audio/sfx-night.mp3',
  reveal: '/audio/sfx-reveal.mp3',
  'witch-laugh': '/audio/sfx-witch-laugh.mp3'
}

export const AUDIO_CUES: Record<AudioCueId, AudioCueDefinition> = {
  welcome: {
    src: '/audio/welcome.mp3',
    fallbackText:
      'Bienvenidos a Salem. Durante El Alba y la noche, las brujas usarán el teléfono para avanzar y elegir a su víctima. Alguacil, tú no debes tocar el teléfono: durante la noche, protege a otro jugador colocando el martillo sobre él.'
  },
  'dawn-village': {
    src: '/audio/dawn-village.mp3',
    fallbackText: 'Pueblo de Salem, despierten y abran los ojos.'
  },
  'dawn-witches': {
    src: '/audio/dawn-witches.mp3',
    fallbackText:
      'El alba cae sobre Salem. Todos cierren los ojos. Brujas, abran los ojos, reconózcanse en silencio y coloquen el Gato Negro sobre la mesa.'
  },
  'night-witches': {
    src: '/audio/night-witches.mp3',
    fallbackText:
      'Llegó la noche a Salem. Todos cierren los ojos. Brujas, despierten en silencio y seleccionen a su víctima en la aplicación.'
  },
  'night-constable': {
    src: '/audio/night-constable.mp3',
    fallbackText:
      'Las brujas vuelven a dormir. Alguacil, si sigues en juego, despierta y coloca el martillo sobre otro jugador.'
  },
  'night-confession': {
    src: '/audio/night-confession.mp3',
    fallbackText:
      'El Alguacil cierra los ojos. Pueblo de Salem, despierten todos. Antes de revelar la víctima, pueden confesar volteando una carta de Juicio para salvarse esta noche.'
  },
  'reveal-night': {
    src: '/audio/reveal-night.mp3',
    fallbackText:
      'Es momento de revelar a la víctima elegida esta noche. Comprueben si fue salvada por el martillo, una confesión o el asilo; si muere, pronuncia sus tres últimas palabras.'
  },
  'reveal-witch-history': {
    src: '/audio/reveal-witch-history.mp3',
    fallbackText:
      'Antes de tus tres últimas palabras, revela si en algún momento de la partida fuiste bruja.'
  },
  'victory-villagers': {
    src: '/audio/victory-villagers.mp3',
    fallbackText: '¡Gana el pueblo! Salem se ha librado de las brujas.'
  },
  'victory-witches': {
    src: '/audio/victory-witches.mp3',
    fallbackText: '¡Ganan las brujas! ¡Ay, si vieran sus caras! ¡Salem es nuestra!'
  }
}

let activeAmbientAudio: HTMLAudioElement | null = null
let currentAmbientTrack: AmbientTrackId | null = null
let ambientContext: AudioContext | null = null
let ambientGain: GainNode | null = null
let ambientSource: AudioBufferSourceNode | null = null
let ambientFade: GainNode | null = null
let pendingAmbientBuffer: AudioBuffer | null = null
let ambientLoadGeneration = 0
const ambientBufferCache = new Map<string, AudioBuffer>()
const DAY_TRACKS = [
  AMBIENT_TRACKS.day,
  ...['2', '3', '4', '5'].map((number) => `/audio/music-day-${number}.m4a`)
]
const DAY_FADE_SECONDS = 2
const DAY_LOAD_TIMEOUT_MS = 10000
let dayQueue: string[] = []
let lastDayTrack: string | null = null
let dayFade = 1
let scheduledDaySource: AudioBufferSourceNode | null = null
let scheduledDayFade: GainNode | null = null
const ambientEndListeners = new Map<AudioBufferSourceNode, EventListener>()
let fallbackTimer: ReturnType<typeof setInterval> | null = null
let fallbackFailures = 0
let fallbackExhausted = false
let dayLoadTimer: ReturnType<typeof setTimeout> | null = null
let activeNarrationAudio: HTMLAudioElement | null = null
let muted = false
let narrating = false
let narrationGeneration = 0
let unlockListenersAttached = false

const UNLOCK_EVENTS = ['pointerdown', 'keydown'] as const

function handleUnlockInteraction(): void {
  unlockAudio()
}

function attachUnlockListeners(): void {
  if (unlockListenersAttached || typeof document === 'undefined') return
  unlockListenersAttached = true
  for (const eventName of UNLOCK_EVENTS) {
    document.addEventListener(eventName, handleUnlockInteraction, { passive: true })
  }
}

function detachUnlockListeners(): void {
  if (!unlockListenersAttached || typeof document === 'undefined') return
  unlockListenersAttached = false
  for (const eventName of UNLOCK_EVENTS) {
    document.removeEventListener(eventName, handleUnlockInteraction)
  }
}

function attemptAmbientPlay(audio: HTMLAudioElement): void {
  void audio.play().then(
    () => {
      if (activeAmbientAudio === audio) {
        detachUnlockListeners()
      }
    },
    (error: unknown) => {
      if (activeAmbientAudio === audio) {
        if (error instanceof Error && error.name === 'NotAllowedError') attachUnlockListeners()
        else if (currentAmbientTrack === 'day') recoverFallback(audio)
        else attachUnlockListeners()
      }
    }
  )
}

function ensureAmbientContext(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null
  if (ambientContext) return ambientContext
  try {
    ambientContext = new AudioContext()
    ambientGain = ambientContext.createGain()
    ambientGain.connect(ambientContext.destination)
  } catch {
    ambientContext = null
    ambientGain = null
  }
  return ambientContext
}

function nextDayTrack(): string {
  if (!dayQueue.length) {
    dayQueue = [...DAY_TRACKS]
    for (let index = dayQueue.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1))
      const current = dayQueue[index]
      const selected = dayQueue[other]
      if (current === undefined || selected === undefined) throw new Error('Invalid day playlist')
      ;[dayQueue[index], dayQueue[other]] = [selected, current]
    }
    if (dayQueue[0] === lastDayTrack) {
      const first = dayQueue[0]
      const second = dayQueue[1]
      if (second === undefined) throw new Error('Invalid day playlist')
      ;[dayQueue[0], dayQueue[1]] = [second, first]
    }
  }
  const track = dayQueue.shift()
  if (track === undefined) throw new Error('Empty day playlist')
  lastDayTrack = track
  return track
}

async function loadAmbientBuffer(context: AudioContext, src: string): Promise<AudioBuffer> {
  const generation = ambientLoadGeneration
  const cached = ambientBufferCache.get(src)
  if (cached) return cached
  const response = await fetch(src)
  if (!response.ok) throw new Error(`Ambient track request failed: ${src}`)
  const buffer = await context.decodeAudioData(await response.arrayBuffer())
  if (DAY_TRACKS.includes(src) && generation !== ambientLoadGeneration) return buffer
  if (DAY_TRACKS.includes(src)) {
    for (const key of ambientBufferCache.keys()) {
      if (DAY_TRACKS.includes(key) && key !== src) ambientBufferCache.delete(key)
    }
  }
  ambientBufferCache.set(src, buffer)
  return buffer
}

function removeAmbientEndListener(source: AudioBufferSourceNode): void {
  const listener = ambientEndListeners.get(source)
  if (!listener) return
  source.removeEventListener('ended', listener)
  ambientEndListeners.delete(source)
}

function setAmbientEndListener(source: AudioBufferSourceNode, listener: EventListener): void {
  removeAmbientEndListener(source)
  ambientEndListeners.set(source, listener)
  source.addEventListener('ended', listener)
}

function startAmbientSource(
  buffer: AudioBuffer,
  startAt = 0,
  existing?: { source: AudioBufferSourceNode; fade: GainNode }
): (() => void) | undefined {
  if (!ambientContext || !ambientGain) return
  const source = existing?.source ?? ambientContext.createBufferSource()
  if (!existing) {
    source.buffer = buffer
    source.loop = currentAmbientTrack !== 'day'
  }
  if (currentAmbientTrack === 'day') {
    const fade = existing?.fade ?? ambientContext.createGain()
    ambientFade = fade
    const now = existing ? startAt : Math.max(ambientContext.currentTime, startAt)
    const duration = buffer.duration
    const fadeDuration = Math.min(DAY_FADE_SECONDS, duration / 2)
    if (!existing) {
      fade.gain.setValueAtTime(0, now)
      fade.gain.linearRampToValueAtTime(1, now + fadeDuration)
      fade.gain.setValueAtTime(1, now + duration - fadeDuration)
      fade.gain.linearRampToValueAtTime(0, now + duration)
      source.connect(fade)
      fade.connect(ambientGain)
    }
    const next = nextDayTrack()
    const generation = ambientLoadGeneration
    let nextStart = now + duration
    const nextBuffer = loadAmbientBuffer(ambientContext, next)
    const finishSource = (): (() => void) | undefined => {
      removeAmbientEndListener(source)
      fade.disconnect()
      source.disconnect()
      if (ambientFade === fade) ambientFade = null
      if (generation !== ambientLoadGeneration || ambientSource !== source) return
      ambientSource = null
      if (!scheduledDaySource) {
        playDayBuffer(next, generation, nextBuffer, true)
        return
      }
      const scheduled = scheduledDaySource
      const scheduledFade = scheduledDayFade
      scheduledDaySource = null
      scheduledDayFade = null
      removeAmbientEndListener(scheduled)
      if (scheduledFade && scheduled.buffer) return startAmbientSource(scheduled.buffer, nextStart, { source: scheduled, fade: scheduledFade })
      return undefined
    }
    const onEnded = () => {
      finishSource()
    }
    setAmbientEndListener(source, onEnded)
    void nextBuffer.then((loaded) => {
      if (generation !== ambientLoadGeneration || ambientSource !== source || !ambientContext || !ambientGain) return
      const scheduled = ambientContext.createBufferSource()
      const nextFade = ambientContext.createGain()
      const start = Math.max(now + duration, ambientContext.currentTime)
      nextStart = start
      const fadeLength = Math.min(DAY_FADE_SECONDS, loaded.duration / 2)
      scheduled.buffer = loaded
      nextFade.gain.setValueAtTime(0, start)
      nextFade.gain.linearRampToValueAtTime(1, start + fadeLength)
      nextFade.gain.setValueAtTime(1, start + loaded.duration - fadeLength)
      nextFade.gain.linearRampToValueAtTime(0, start + loaded.duration)
      scheduled.connect(nextFade)
      nextFade.connect(ambientGain)
      scheduledDaySource = scheduled
      scheduledDayFade = nextFade
      setAmbientEndListener(scheduled, () => {
        const finishScheduled = finishSource()
        finishScheduled?.()
      })
      scheduled.start(start)
    }, () => undefined)
    if (!existing) source.start(startAt)
    ambientSource = source
    return onEnded
  } else {
    source.connect(ambientGain)
  }
  if (!existing) source.start(startAt)
  ambientSource = source
  return undefined
}

function playDayBuffer(src: string, generation: number, buffer: Promise<AudioBuffer>, timeout = false): void {
  if (timeout) {
    dayLoadTimer = setTimeout(() => {
      dayLoadTimer = null
      if (generation !== ambientLoadGeneration) return
      ambientLoadGeneration++
      playAmbientFallback('day', src)
    }, DAY_LOAD_TIMEOUT_MS)
  }
  void buffer.then(
    (loaded) => {
      if (generation !== ambientLoadGeneration) return
      if (dayLoadTimer) clearTimeout(dayLoadTimer)
      dayLoadTimer = null
      if (ambientContext?.state === 'running') {
        startAmbientSource(loaded)
        detachUnlockListeners()
      } else {
        pendingAmbientBuffer = loaded
        attachUnlockListeners()
        tryStartPendingAmbient()
      }
    },
    () => {
      if (generation !== ambientLoadGeneration) return
      if (dayLoadTimer) clearTimeout(dayLoadTimer)
      dayLoadTimer = null
      playAmbientFallback('day', src)
    }
  )
}

function stopAmbientSource(): void {
  if (scheduledDaySource) {
    removeAmbientEndListener(scheduledDaySource)
    scheduledDaySource.stop()
    scheduledDaySource.disconnect()
    scheduledDayFade?.disconnect()
    scheduledDaySource = null
    scheduledDayFade = null
  }
  if (!ambientSource) return
  removeAmbientEndListener(ambientSource)
  ambientSource.stop()
  ambientSource.disconnect()
  ambientSource = null
  ambientFade?.disconnect()
  ambientFade = null
}

function recoverFallback(audio: HTMLAudioElement): void {
  if (activeAmbientAudio !== audio) return
  audio.pause()
  activeAmbientAudio = null
  if (fallbackTimer) clearInterval(fallbackTimer)
  fallbackTimer = null
  fallbackFailures++
  if (fallbackFailures < DAY_TRACKS.length) playAmbientFallback('day', nextDayTrack())
  else {
    fallbackExhausted = true
    attachUnlockListeners()
  }
}

function tryStartPendingAmbient(): void {
  const context = ambientContext
  if (!context) return
  const startPending = () => {
    if (context.state !== 'running' || !pendingAmbientBuffer) return
    startAmbientSource(pendingAmbientBuffer)
    pendingAmbientBuffer = null
    detachUnlockListeners()
  }
  if (context.state === 'running') {
    startPending()
    return
  }
  void context.resume().then(startPending, () => undefined)
}

function playAmbientFallback(track: AmbientTrackId, src = AMBIENT_TRACKS[track]): void {
  if (typeof Audio === 'undefined') return
  const audio = new Audio(src)
  audio.loop = track !== 'day'
  activeAmbientAudio = audio
  dayFade = track === 'day' ? 0 : 1
  if (track === 'day') {
    const updateFade = () => {
      if (activeAmbientAudio !== audio) return
      const duration = audio.duration
      dayFade = Math.max(0, Math.min(1, audio.currentTime / DAY_FADE_SECONDS,
        Number.isFinite(duration) ? (duration - audio.currentTime) / DAY_FADE_SECONDS : 1))
      syncAmbientVolume()
    }
    audio.addEventListener('timeupdate', updateFade)
    fallbackTimer = setInterval(updateFade, 50)
    audio.addEventListener('error', () => {
      recoverFallback(audio)
    })
    audio.addEventListener('ended', () => {
      if (activeAmbientAudio !== audio) return
      if (fallbackTimer) clearInterval(fallbackTimer)
      fallbackTimer = null
      fallbackFailures = 0
      playAmbientFallback('day', nextDayTrack())
    })
  }
  syncAmbientVolume()
  attemptAmbientPlay(audio)
}

export function getAmbientVolume(): number {
  if (muted) return 0
  return narrating ? AMBIENT_DUCKED_VOLUME : AMBIENT_BASE_VOLUME
}

function syncAmbientVolume(): void {
  if (ambientGain) {
    ambientGain.gain.value = getAmbientVolume()
  }
  if (activeAmbientAudio) {
    activeAmbientAudio.volume = getAmbientVolume() * (currentAmbientTrack === 'day' ? dayFade : 1)
  }
}

function playAudioFile(src: string, generation: number): Promise<boolean> {
  if (typeof Audio === 'undefined') {
    return Promise.resolve(false)
  }

  return new Promise<boolean>((resolve) => {
    const audio = new Audio(src)
    activeNarrationAudio = audio
    let settled = false

    const finish = (played: boolean) => {
      if (settled) return
      settled = true
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('error', onError)
      if (activeNarrationAudio === audio) {
        activeNarrationAudio = null
      }
      resolve(played)
    }

    const onEnded = () => {
      finish(true) 
    }
    const onError = () => {
      finish(false) 
    }

    audio.addEventListener('ended', onEnded)
    audio.addEventListener('error', onError)

    audio.play().catch(() => {
      if (generation === narrationGeneration) {
        finish(false)
      } else {
        finish(true)
      }
    })
  })
}

function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null
  const synthesis = (window as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
  return synthesis ?? null
}

function speakSpanish(text: string, generation: number): Promise<void> {
  const synthesis = getSpeechSynthesis()
  if (!synthesis || typeof SpeechSynthesisUtterance === 'undefined') {
    return Promise.resolve()
  }

  return new Promise<void>((resolve) => {
    if (generation !== narrationGeneration || isMuted()) {
      resolve()
      return
    }

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'es-ES'
    utterance.rate = 0.95

    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      utterance.removeEventListener('end', finish)
      utterance.removeEventListener('error', finish)
      resolve()
    }

    utterance.addEventListener('end', finish)
    utterance.addEventListener('error', finish)

    synthesis.speak(utterance)
  })
}

export async function playCue(cueId: AudioCueId, customText?: string): Promise<void> {
  if (isMuted()) return

  stopNarration()
  const generation = narrationGeneration
  const cue = AUDIO_CUES[cueId]

  narrating = true
  syncAmbientVolume()

  try {
    const playedMp3 = await playAudioFile(cue.src, generation)
    if (!playedMp3 && generation === narrationGeneration && !isMuted()) {
      await speakSpanish(customText ?? cue.fallbackText, generation)
    }
  } finally {
    if (generation === narrationGeneration) {
      narrating = false
      syncAmbientVolume()
    }
  }
}

export function stopNarration(): void {
  narrationGeneration += 1

  if (activeNarrationAudio) {
    activeNarrationAudio.pause()
    activeNarrationAudio.currentTime = 0
    activeNarrationAudio = null
  }

  const synthesis = getSpeechSynthesis()
  if (synthesis) {
    synthesis.cancel()
  }

  narrating = false
  syncAmbientVolume()
}

export function playSfx(id: SfxId): (() => void) | undefined {
  if (isMuted() || typeof Audio === 'undefined') return

  const audio = new Audio(SFX_TRACKS[id])
  audio.volume = SFX_VOLUME
  void audio.play().catch(() => undefined)
  return () => {
    audio.pause()
  }
}

export function unlockAudio(): void {
  if (muted || !currentAmbientTrack) return

  if (fallbackExhausted) {
    fallbackExhausted = false
    fallbackFailures = 0
    playAmbientFallback('day', nextDayTrack())
    return
  }

  if (activeAmbientAudio) {
    if (activeAmbientAudio.paused) {
      syncAmbientVolume()
      attemptAmbientPlay(activeAmbientAudio)
    }
    return
  }

  if (!ambientContext) return
  syncAmbientVolume()
  tryStartPendingAmbient()
}

export function playAmbient(track: AmbientTrackId): void {
  if (currentAmbientTrack === track) {
    syncAmbientVolume()
    unlockAudio()
    return
  }

  stopAmbient()
  currentAmbientTrack = track

  const context = ensureAmbientContext()
  const src = track === 'day' ? nextDayTrack() : AMBIENT_TRACKS[track]
  if (!context) {
    playAmbientFallback(track, src)
    return
  }

  syncAmbientVolume()
  const generation = ambientLoadGeneration
  if (track === 'day') {
    playDayBuffer(src, generation, loadAmbientBuffer(context, src), true)
    return
  }
  void loadAmbientBuffer(context, src).then(
    (buffer) => {
      if (generation !== ambientLoadGeneration) return
      if (context.state === 'running') {
        startAmbientSource(buffer)
        detachUnlockListeners()
        return
      }
      pendingAmbientBuffer = buffer
      attachUnlockListeners()
      tryStartPendingAmbient()
    },
    () => {
      if (generation !== ambientLoadGeneration) return
      playAmbientFallback(track)
    }
  )
}

export function stopAmbient(): void {
  ambientLoadGeneration += 1
  if (dayLoadTimer) clearTimeout(dayLoadTimer)
  dayLoadTimer = null
  for (const track of DAY_TRACKS) ambientBufferCache.delete(track)
  detachUnlockListeners()
  stopAmbientSource()
  pendingAmbientBuffer = null
  if (fallbackTimer) clearInterval(fallbackTimer)
  fallbackTimer = null
  fallbackFailures = 0
  fallbackExhausted = false
  dayQueue = []
  lastDayTrack = null
  if (activeAmbientAudio) {
    activeAmbientAudio.pause()
    activeAmbientAudio.currentTime = 0
    activeAmbientAudio = null
  }
  currentAmbientTrack = null
}

export function isMuted(): boolean {
  return muted
}

export function setMuted(nextMuted: boolean): void {
  muted = nextMuted
  if (muted) {
    stopNarration()
  }
  syncAmbientVolume()
  if (!muted) {
    unlockAudio()
  }
}

export function toggleMute(): boolean {
  setMuted(!muted)
  return muted
}
