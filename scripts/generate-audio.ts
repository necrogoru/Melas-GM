import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const DEFAULT_VOICE_ID = 'OLmSqlYzB06EIKJRy5b0'
const WITCH_VOICE_ID = 'aYQAm4rWuigkeuRA5i92'
const TTS_MODEL_ID = 'eleven_multilingual_v2'
const ELEVENLABS_BASE_URL = 'https://api.elevenlabs.io/v1'
const OUTPUT_DIR = resolve(process.cwd(), 'public/audio')

interface VoiceSettings {
  stability: number
  similarity_boost: number
  style?: number
}

interface NarrationCue {
  filename: string
  text: string
  voiceId?: string
  voiceSettings?: VoiceSettings
}

const STORYTELLER_SETTINGS: VoiceSettings = {
  stability: 0.55,
  similarity_boost: 0.75
}

interface AmbientCue {
  filename: string
  prompt: string
  durationSeconds: number
}

const NARRATION_CUES: NarrationCue[] = [
  {
    filename: 'welcome.mp3',
    text: 'Bienvenidos a Salem. Durante El Alba y la noche, las brujas usarán el teléfono para avanzar y elegir a su víctima. Alguacil, tú no debes tocar el teléfono: durante la noche, protege a otro jugador colocando el martillo sobre él.'
  },
  {
    filename: 'dawn-village.mp3',
    text: 'Pueblo de Salem, despierten y abran los ojos.'
  },
  {
    filename: 'dawn-witches.mp3',
    text: 'El alba cae sobre Salem. Todos cierren los ojos. Brujas, abran los ojos, reconózcanse en silencio y entreguen el Gato Negro.'
  },
  {
    filename: 'dawn-constable.mp3',
    text: 'Las brujas cierran los ojos. Alguacil, abre los ojos y márcate en secreto antes de que despierte el pueblo.'
  },
  {
    filename: 'night-witches.mp3',
    text: 'Llegó la noche a Salem. Todos cierren los ojos. Brujas, despierten en silencio y elijan a su víctima.'
  },
  {
    filename: 'night-constable.mp3',
    text: 'Las brujas vuelven a dormir. Alguacil, si sigues en juego, despierta y coloca el martillo sobre otro jugador.'
  },
  {
    filename: 'night-confession.mp3',
    text: 'El Alguacil cierra los ojos. Pueblo de Salem, despierten todos. Antes de revelar la víctima, pueden confesar volteando una carta de Juicio para salvarse esta noche.'
  },
  {
    filename: 'reveal-night.mp3',
    text: 'Es momento de revelar lo ocurrido esta noche. Comprueben si la víctima fue salvada por el martillo, una confesión o el asilo; si muere, pronuncia sus tres últimas palabras.'
  },
  {
    filename: 'night-ready-reveal.mp3',
    text: 'El Alguacil cierra los ojos. Pueblo de Salem, despierten todos. Es momento de revelar lo ocurrido esta noche.'
  },
  {
    filename: 'reveal-killed.mp3',
    text: 'Las campanas doblan por Salem. La oscuridad cobró una vida durante la noche.'
  },
  {
    filename: 'reveal-saved.mp3',
    text: 'El alba trae alivio a Salem. El martillo del Alguacil protegió al pueblo y nadie murió esta noche.'
  },
  {
    filename: 'reveal-witch-history.mp3',
    text: 'Antes de tus tres últimas palabras, revela si en algún momento de la partida fuiste bruja.'
  },
  {
    filename: 'victory-villagers.mp3',
    text: '¡Gana el pueblo! Salem se ha librado de las brujas.'
  },
  {
    filename: 'victory-witches.mp3',
    text: '¡Ganan las brujas! ¡Ay, si vieran sus caras! ¡Salem es nuestra!',
    voiceId: WITCH_VOICE_ID,
    voiceSettings: { stability: 0.35, similarity_boost: 0.85, style: 0.55 }
  }
]

const AMBIENT_CUES: AmbientCue[] = [
  {
    filename: 'music-welcome.mp3',
    prompt:
      'Mysterious welcoming instrumental introduction to colonial Salem, soft lute and restrained bowed strings, atmospheric and haunting yet inviting, no voices, loopable',
    durationSeconds: 22
  },
  {
    filename: 'music-day.mp3',
    prompt:
      'majestic warm atmospheric medieval fortress and village instrumental background music, acoustic lute, gentle harp arpeggios, noble bowed strings and cello, soft ambient warmth, calm kingdom atmosphere, loopable, no tambourine',
    durationSeconds: 22
  },
  {
    filename: 'music-night.mp3',
    prompt:
      '1692 Salem midnight dark ambient background music, eerie low orchestral string drone, subtle brooding tension, sparse haunting colonial atmosphere, loopable',
    durationSeconds: 22
  }
]

const SFX_CUES: AmbientCue[] = [
  {
    filename: 'sfx-start.mp3',
    prompt:
      'dramatic colonial wooden door latch and distant church bell chime, mysterious 1692 Salem atmosphere, short transition sting',
    durationSeconds: 2.0
  },
  {
    filename: 'sfx-dawn.mp3',
    prompt:
      'soft eerie dawn wind chime and low bowed string swell, solemn 1692 colonial morning transition',
    durationSeconds: 2.0
  },
  {
    filename: 'sfx-day.mp3',
    prompt:
      'crisp wooden gavel tap with subtle warm acoustic chord, colonial town gathering cue',
    durationSeconds: 1.5
  },
  {
    filename: 'sfx-night.mp3',
    prompt:
      'crisp medieval bronze church bell toll followed by cold rushing night wind and low ominous string sting, clear day-to-night transition sound effect',
    durationSeconds: 2.0
  },
  {
    filename: 'sfx-reveal.mp3',
    prompt:
      'tense dramatic orchestral timpani roll and low brass sting, solemn courtroom reveal',
    durationSeconds: 2.5
  },
  {
    filename: 'sfx-witch-laugh.mp3',
    prompt:
      'One sinister witch laughing in the dark. A low breathy chuckle swells into a chilling, raspy, triumphant cackle, then trails away in a hollow echo. Slow and menacing, never playful. Isolated voice, no words, no music.',
    durationSeconds: 5
  }
]

function parseApiKeyFromEnvFile(filePath: string): string | null {
  if (!existsSync(filePath)) return null

  const raw = readFileSync(filePath, 'utf8')
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const eqIndex = trimmed.indexOf('=')
    if (eqIndex === -1) continue

    const key = trimmed.slice(0, eqIndex).trim()
    if (key !== 'ELEVENLABS_API_KEY') continue

    let value = trimmed.slice(eqIndex + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith('\'') && value.endsWith('\''))
    ) {
      value = value.slice(1, -1)
    }

    if (value) return value
  }

  return null
}

function loadApiKey(): string {
  const fromEnv = process.env.ELEVENLABS_API_KEY?.trim()
  if (fromEnv) return fromEnv

  for (const filename of ['.env.local', '.env']) {
    const found = parseApiKeyFromEnvFile(resolve(process.cwd(), filename))
    if (found) return found
  }

  throw new Error('ELEVENLABS_API_KEY was not found in environment, .env.local, or .env.')
}

async function generateTts(apiKey: string, voiceId: string, cue: NarrationCue): Promise<Uint8Array> {
  const response = await fetch(`${ELEVENLABS_BASE_URL}/text-to-speech/${voiceId}`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg'
    },
    body: JSON.stringify({
      text: cue.text,
      model_id: TTS_MODEL_ID,
      voice_settings: cue.voiceSettings ?? STORYTELLER_SETTINGS
    })
  })

  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`TTS failed for ${cue.filename} (${String(response.status)}): ${detail}`)
  }

  return new Uint8Array(await response.arrayBuffer())
}

async function generateSoundEffect(apiKey: string, cue: AmbientCue): Promise<Uint8Array> {
  const response = await fetch(`${ELEVENLABS_BASE_URL}/sound-generation`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg'
    },
    body: JSON.stringify({
      text: cue.prompt,
      duration_seconds: cue.durationSeconds,
      prompt_influence: 0.35
    })
  })

  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`SFX failed for ${cue.filename} (${String(response.status)}): ${detail}`)
  }

  return new Uint8Array(await response.arrayBuffer())
}

function parseOnlyFilter(argv: string[]): Set<string> | null {
  const onlyArg = argv.find((arg) => arg.startsWith('--only='))
  if (!onlyArg) return null

  return new Set(
    onlyArg
      .slice('--only='.length)
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean)
  )
}

async function main(): Promise<void> {
  const force = process.argv.includes('--force')
  const onlyFilter = parseOnlyFilter(process.argv)
  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim() || DEFAULT_VOICE_ID
  const apiKey = loadApiKey()

  mkdirSync(OUTPUT_DIR, { recursive: true })

  for (const cue of NARRATION_CUES) {
    if (onlyFilter && !onlyFilter.has(cue.filename)) continue

    const targetPath = resolve(OUTPUT_DIR, cue.filename)
    if (!force && existsSync(targetPath)) {
      console.log(`Skipping existing ${cue.filename}`)
      continue
    }

    console.log(`Generating narration ${cue.filename}...`)
    const bytes = await generateTts(apiKey, cue.voiceId ?? voiceId, cue)
    writeFileSync(targetPath, bytes)
  }

  for (const cue of [...AMBIENT_CUES, ...SFX_CUES]) {
    if (onlyFilter && !onlyFilter.has(cue.filename)) continue

    const targetPath = resolve(OUTPUT_DIR, cue.filename)
    if (!force && existsSync(targetPath)) {
      console.log(`Skipping existing ${cue.filename}`)
      continue
    }

    console.log(`Generating sound effect ${cue.filename}...`)
    const bytes = await generateSoundEffect(apiKey, cue)
    writeFileSync(targetPath, bytes)
  }

  console.log(`Audio generation complete in ${OUTPUT_DIR}`)
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(message)
  process.exitCode = 1
})
