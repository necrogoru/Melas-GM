export type NarrationLocale = 'en' | 'de' | 'es'

export const NARRATION_CUE_IDS = [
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
] as const

export type NarrationCueId = (typeof NARRATION_CUE_IDS)[number]

export type NarrationSpeaker = 'narrator' | 'witches'

export function getNarrationSpeaker(cueId: NarrationCueId): NarrationSpeaker {
  return cueId === 'victory-witches' ? 'witches' : 'narrator'
}

export const SPEECH_LANG_BY_LOCALE: Record<NarrationLocale, string> = {
  en: 'en-US',
  de: 'de-DE',
  es: 'es-ES'
}

export const NARRATION_SCRIPTS: Record<NarrationLocale, Record<NarrationCueId, string>> = {
  en: {
    welcome:
      'Welcome to Salem. During Dawn and Night, the witches will use the phone to advance and choose their victim. Constable, you must not touch the phone: during the night, protect another player by placing the gavel on them.',
    'dawn-witches':
      'Dawn falls over Salem. Everyone, close your eyes. Witches, open your eyes, recognize each other in silence, and place the Black Cat on the table.',
    'dawn-village': 'Town of Salem, wake up and open your eyes.',
    'night-witches':
      'Night has fallen on Salem. Everyone, close your eyes. Witches, wake up in silence and select your victim in the app.',
    'night-constable':
      'The witches go back to sleep. Constable, if you are still in the game, wake up and place the gavel on another player.',
    'night-confession':
      'The Constable closes their eyes. Town of Salem, everyone wake up. Before the victim is revealed, you may confess by flipping a Trial card to save yourself tonight.',
    'reveal-night':
      'It is time to reveal tonight\'s chosen victim. Check whether they were saved by the gavel, a confession, or the asylum; if they die, they speak their three last words.',
    'reveal-witch-history':
      'Before your three last words, reveal whether you were ever a witch at any point in the game.',
    'victory-villagers': 'The town wins! Salem is free of the witches.',
    'victory-witches':
      'The witches win! Oh, if only you could see your faces! Salem is ours! [laughs] [excited]'
  },
  de: {
    welcome:
      'Willkommen in Salem. Während des Morgengrauens und der Nacht nutzen die Hexen das Telefon, um fortzufahren und ihr Opfer zu wählen. Büttel, du darfst das Telefon nicht berühren: Schütze in der Nacht eine andere Person, indem du den Hammer auf sie legst.',
    'dawn-witches':
      'Das Morgengrauen bricht über Salem herein. Alle schließen die Augen. Hexen, öffnet eure Augen, erkennt einander schweigend und legt die Schwarze Katze auf den Tisch.',
    'dawn-village': 'Dorf Salem, wacht auf und öffnet eure Augen.',
    'night-witches':
      'Die Nacht ist über Salem hereingebrochen. Alle schließen die Augen. Hexen, wacht schweigend auf und wählt euer Opfer in der App aus.',
    'night-constable':
      'Die Hexen schlafen wieder ein. Büttel, wenn du noch im Spiel bist, wach auf und lege den Hammer auf eine andere Person.',
    'night-confession':
      'Der Büttel schließt die Augen. Dorf Salem, wacht alle auf. Bevor das Opfer enthüllt wird, könnt ihr gestehen, indem ihr eine Gerichtskarte aufdeckt, um euch heute Nacht zu retten.',
    'reveal-night':
      'Es ist Zeit, das heute Nacht gewählte Opfer zu enthüllen. Prüft, ob es durch den Hammer, ein Geständnis oder das Asyl gerettet wurde; wenn es stirbt, spricht es seine drei letzten Worte.',
    'reveal-witch-history':
      'Bevor du deine drei letzten Worte sprichst, enthülle, ob du zu irgendeinem Zeitpunkt des Spiels eine Hexe warst.',
    'victory-villagers': 'Das Dorf gewinnt! Salem ist von den Hexen befreit.',
    'victory-witches':
      'Die Hexen gewinnen! Ach, wenn ihr nur eure Gesichter sehen könntet! Salem gehört uns! [laughs] [excited]'
  },
  es: {
    welcome:
      'Bienvenidos a Salem. Durante El Alba y la noche, las brujas usarán el teléfono para avanzar y elegir a su víctima. Alguacil, tú no debes tocar el teléfono: durante la noche, protege a otro jugador colocando el martillo sobre él.',
    'dawn-witches':
      'El alba cae sobre Salem. Todos cierren los ojos. Brujas, abran los ojos, reconózcanse en silencio y coloquen el Gato Negro sobre la mesa.',
    'dawn-village': 'Pueblo de Salem, despierten y abran los ojos.',
    'night-witches':
      'Llegó la noche a Salem. Todos cierren los ojos. Brujas, despierten en silencio y seleccionen a su víctima en la aplicación.',
    'night-constable':
      'Las brujas vuelven a dormir. Alguacil, si sigues en juego, despierta y coloca el martillo sobre otro jugador.',
    'night-confession':
      'El Alguacil cierra los ojos. Pueblo de Salem, despierten todos. Antes de revelar la víctima, pueden confesar volteando una carta de Juicio para salvarse esta noche.',
    'reveal-night':
      'Es momento de revelar a la víctima elegida esta noche. Comprueben si fue salvada por el martillo, una confesión o el asilo; si muere, pronuncia sus tres últimas palabras.',
    'reveal-witch-history':
      'Antes de tus tres últimas palabras, revela si en algún momento de la partida fuiste bruja.',
    'victory-villagers': '¡Gana el pueblo! Salem se ha librado de las brujas.',
    'victory-witches':
      '¡Ganan las brujas! ¡Ay, si vieran sus caras! ¡Salem es nuestra! [laughs] [excited]'
  }
}

export function stripPerformanceTags(text: string): string {
  return text.replace(/\[[^\]]+\]/g, '').replace(/\s+/g, ' ').trim()
}

export function getNarrationFallbackText(locale: NarrationLocale, cueId: NarrationCueId): string {
  return stripPerformanceTags(NARRATION_SCRIPTS[locale][cueId])
}
