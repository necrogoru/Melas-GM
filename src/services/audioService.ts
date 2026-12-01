export type AudioCueId =
  | 'welcome'
  | 'dawn-witches'
  | 'dawn-village'
  | 'night-witches'
  | 'night-constable'
  | 'night-confession'
  | 'reveal-night'

export type AmbientTrackId = 'welcome' | 'day' | 'night'

export type SfxId = 'start' | 'dawn' | 'day' | 'night' | 'reveal'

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
  reveal: '/audio/sfx-reveal.mp3'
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
  }
}

let activeAmbientAudio: HTMLAudioElement | null = null
let currentAmbientTrack: AmbientTrackId | null = null
let ambientContext: AudioContext | null = null
let ambientGain: GainNode | null = null
let ambientSource: AudioBufferSourceNode | null = null
let pendingAmbientBuffer: AudioBuffer | null = null
let ambientLoadGeneration = 0
const ambientBufferCache = new Map<AmbientTrackId, AudioBuffer>()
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
    () => {
      if (activeAmbientAudio === audio) {
        attachUnlockListeners()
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

async function loadAmbientBuffer(context: AudioContext, track: AmbientTrackId): Promise<AudioBuffer> {
  const cached = ambientBufferCache.get(track)
  if (cached) return cached
  const response = await fetch(AMBIENT_TRACKS[track])
  if (!response.ok) throw new Error(`Ambient track request failed: ${AMBIENT_TRACKS[track]}`)
  const buffer = await context.decodeAudioData(await response.arrayBuffer())
  ambientBufferCache.set(track, buffer)
  return buffer
}

function startAmbientSource(buffer: AudioBuffer): void {
  if (!ambientContext || !ambientGain) return
  const source = ambientContext.createBufferSource()
  source.buffer = buffer
  // Sample-accurate loop: HTMLAudio.loop re-primes the MP3 decoder at the seam on mobile.
  source.loop = true
  source.connect(ambientGain)
  source.start(0)
  ambientSource = source
}

function stopAmbientSource(): void {
  if (!ambientSource) return
  ambientSource.stop()
  ambientSource.disconnect()
  ambientSource = null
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

function playAmbientFallback(track: AmbientTrackId): void {
  if (typeof Audio === 'undefined') return
  const audio = new Audio(AMBIENT_TRACKS[track])
  audio.loop = true
  activeAmbientAudio = audio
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
    activeAmbientAudio.volume = getAmbientVolume()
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

export function playSfx(id: SfxId): void {
  if (isMuted() || typeof Audio === 'undefined') return

  const audio = new Audio(SFX_TRACKS[id])
  audio.volume = SFX_VOLUME
  void audio.play().catch(() => undefined)
}

export function unlockAudio(): void {
  if (muted || !currentAmbientTrack) return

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
  if (!context) {
    playAmbientFallback(track)
    return
  }

  syncAmbientVolume()
  const generation = ambientLoadGeneration
  void loadAmbientBuffer(context, track).then(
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
  detachUnlockListeners()
  stopAmbientSource()
  pendingAmbientBuffer = null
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
