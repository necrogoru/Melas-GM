import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import App from '@/App.vue'
import { SALEM_CHARACTERS } from '@/data/characters'
import { STORAGE_KEY, useGameStore } from '@/stores/gameStore'

const audioMocks = vi.hoisted(() => ({
  playCue: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  stopNarration: vi.fn<() => void>(),
  playAmbient: vi.fn<() => void>(),
  stopAmbient: vi.fn<() => void>(),
  playSfx: vi.fn<(id: string) => (() => void) | undefined>(),
  isMuted: vi.fn<() => boolean>(() => false),
  toggleMute: vi.fn<() => boolean>(() => true)
}))

const wakeLockMocks = vi.hoisted(() => ({
  isWakeLockSupported: vi.fn<() => boolean>(() => true),
  isWakeLockActive: vi.fn<() => boolean>(() => false),
  requestWakeLock: vi.fn<() => Promise<boolean>>().mockResolvedValue(true),
  releaseWakeLock: vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
}))

vi.mock('@/services/audioService', () => ({
  playCue: audioMocks.playCue,
  stopNarration: audioMocks.stopNarration,
  playAmbient: audioMocks.playAmbient,
  stopAmbient: audioMocks.stopAmbient,
  playSfx: audioMocks.playSfx,
  isMuted: audioMocks.isMuted,
  toggleMute: audioMocks.toggleMute
}))

vi.mock('@/services/wakeLockService', () => ({
  isWakeLockSupported: wakeLockMocks.isWakeLockSupported,
  isWakeLockActive: wakeLockMocks.isWakeLockActive,
  requestWakeLock: wakeLockMocks.requestWakeLock,
  releaseWakeLock: wakeLockMocks.releaseWakeLock
}))

async function registerPlayer(
  wrapper: VueWrapper,
  name: string,
  characterIndex: number
) {
  const character = SALEM_CHARACTERS[characterIndex]
  if (!character) {
    throw new Error(`Missing character at index ${String(characterIndex)}`)
  }

  await wrapper.get('input').setValue(name)
  await wrapper.get('[data-testid="open-character-picker"]').trigger('click')
  await wrapper.get(`[data-character-option="${character.id}"]`).trigger('click')
  await wrapper.get('form').trigger('submit')
}

function addFourPlayers() {
  const store = useGameStore()
  for (let index = 0; index < 4; index++) {
    const character = SALEM_CHARACTERS[index]
    if (!character) throw new Error('Missing character')
    store.addPlayer(`Player ${String(index + 1)}`, character.id)
  }
}

function clickReplay(wrapper: VueWrapper) {
  const button = wrapper.findAll('button').find((item) => item.text() === 'Repetir audio')
  if (!button) throw new Error('Missing replay button')
  return button.trigger('click')
}

function openReveal({ withTarget = true } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useGameStore()
  addFourPlayers()
  store.startGame()
  store.startDawn()
  store.completeDawn()
  store.startNight()
  const target = store.players[0]
  if (!target) throw new Error('Missing player')
  store.selectNightTarget(target.id)
  store.advanceNightStep()
  store.advanceNightStep()
  store.advanceNightStep()
  if (!withTarget) store.nightTargetId = null
  const wrapper = mount(App, { global: { plugins: [pinia] } })
  const click = (testId: string) => wrapper.get(`[data-testid="${testId}"]`).trigger('click')
  const replay = () => clickReplay(wrapper)
  return { store, wrapper, click, replay }
}

function openDay() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useGameStore()
  addFourPlayers()
  store.startGame()
  store.startDawn()
  store.completeDawn()
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia] } })
  const click = (testId: string) => wrapper.get(`[data-testid="${testId}"]`).trigger('click')
  const openChooser = async () => {
    const opener = wrapper.get<HTMLButtonElement>('[data-testid="declare-victory-button"]')
    opener.element.focus()
    await opener.trigger('click')
    await flushPromises()
    return opener.element
  }
  const chooseWinner = async (choice: string) => {
    await openChooser()
    const button = wrapper.findAll('[role="dialog"] button').find((item) => item.text() === choice)
    if (!button) throw new Error('Missing winner choice')
    await button.trigger('click')
    await flushPromises()
  }
  return { pinia, store, wrapper, click, openChooser, chooseWinner }
}

const ENDINGS = [
  {
    outcome: 'victory-villagers',
    choice: 'El pueblo',
    title: '¡Gana el pueblo!',
    message: 'Salem se ha librado de las brujas.',
    ambient: 'day',
    restart: 'restart-review',
    remaining: 4
  },
  {
    outcome: 'victory-witches',
    choice: 'Las brujas',
    title: '¡Ganan las brujas!',
    message: '¡Ay, si vieran sus caras! ¡Salem es nuestra!',
    ambient: 'night',
    restart: 'restart-empty',
    remaining: 0
  }
]

describe('App', () => {
  beforeEach(() => {
    localStorage.clear()
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.clearAllMocks()
    wakeLockMocks.isWakeLockActive.mockReturnValue(false)
    audioMocks.isMuted.mockReturnValue(false)
    audioMocks.toggleMute.mockImplementation(() => {
      const next = !audioMocks.isMuted()
      audioMocks.isMuted.mockReturnValue(next)
      return next
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('uses the same decorative moon in the header and favicon', () => {
    const pinia = createPinia()
    const wrapper = mount(App, { global: { plugins: [pinia] } })
    const moon = wrapper.get('header img')
    const page = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html')
    const favicon = page.querySelector<HTMLLinkElement>('link[rel="icon"]')

    expect(moon.attributes('src')).toBe('/moon.svg')
    expect(moon.attributes('alt')).toBe('')
    expect(favicon?.getAttribute('href')).toBe(moon.attributes('src'))
    expect(readFileSync('public/moon.svg', 'utf8')).toContain('viewBox="0 0 14 14"')
    wrapper.unmount()
  })

  it('mounts the GameMasterView and runs end-to-end Crier flow from lobby through day and night', async () => {
    vi.useFakeTimers()
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(App, {
      global: {
        plugins: [pinia]
      }
    })
    const store = useGameStore()

    expect(wrapper.text()).toContain('Salem 1692')
    expect(wrapper.find('[aria-label="Aldea de Salem 1692"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="wake-lock-indicator"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="mute-toggle"]').exists()).toBe(true)
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('day')

    // Toggle mute
    await wrapper.get('[data-testid="mute-toggle"]').trigger('click')
    expect(audioMocks.toggleMute).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="mute-toggle"]').attributes('aria-pressed')).toBe('true')
    await wrapper.get('[data-testid="mute-toggle"]').trigger('click')

    // Register 4 players and start game
    await registerPlayer(wrapper, 'Ana', 0)
    await registerPlayer(wrapper, 'Beto', 1)
    await registerPlayer(wrapper, 'Clara', 2)
    await registerPlayer(wrapper, 'Diego', 3)

    wakeLockMocks.isWakeLockActive.mockReturnValue(true)
    audioMocks.playAmbient.mockClear()
    audioMocks.playSfx.mockClear()
    await wrapper.get('[data-testid="play-button"]').trigger('click')
    await nextTick()

    expect(store.phase).toBe('gathering')
    expect(audioMocks.playSfx).toHaveBeenCalledWith('start')
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('welcome')
    expect(audioMocks.playCue).toHaveBeenCalledWith('welcome')
    expect(wakeLockMocks.requestWakeLock).toHaveBeenCalled()
    expect(wrapper.get('[data-testid="wake-lock-indicator"]').text()).toContain('Pantalla activa')
    expect(wrapper.find('[data-testid="game-start-transition"]').exists()).toBe(true)

    // Skip transition overlay by clicking it
    await wrapper.get('[data-testid="game-start-transition"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="game-start-transition"]').exists()).toBe(false)

    // Gathering roster and Iniciar El Alba button
    const gatheringCard = wrapper.get('[data-testid="gathering-card"]')
    expect(gatheringCard.text()).toContain('Ana')
    expect(gatheringCard.text()).toContain('Beto')
    expect(gatheringCard.text()).toContain('Clara')
    expect(gatheringCard.text()).toContain('Diego')

    audioMocks.playAmbient.mockClear()
    audioMocks.playSfx.mockClear()
    await wrapper.get('[data-testid="start-dawn-button"]').trigger('click')
    await nextTick()

    expect(store.phase).toBe('dawn')
    expect(audioMocks.playSfx).toHaveBeenCalledWith('dawn')
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('night')
    expect(audioMocks.playCue).toHaveBeenCalledWith('dawn-witches')
    expect(wrapper.get('[role="dialog"]').text()).toContain('El Alba · Brujas')

    // Single-step Dawn completes into Day
    audioMocks.playAmbient.mockClear()
    audioMocks.playSfx.mockClear()
    await wrapper.get('[data-testid="dawn-complete-button"]').trigger('click')
    await nextTick()

    expect(store.phase).toBe('day')
    expect(audioMocks.playSfx).toHaveBeenCalledWith('day')
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('day')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="day-accuse-submit"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="open-constable-reassign"]').exists()).toBe(false)

    // Night cycle: Witches -> Constable -> Confession -> Reveal -> Day
    audioMocks.playAmbient.mockClear()
    audioMocks.playSfx.mockClear()
    await wrapper.get('[data-testid="start-night-button"]').trigger('click')
    await nextTick()
    expect(store.phase).toBe('night-witches')
    expect(audioMocks.playSfx).toHaveBeenCalledWith('night')
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('night')
    expect(wrapper.get('[role="dialog"]').text()).toContain('Noche 1 · Brujas')

    const witchTarget = store.players[2]
    const witchTargetCharacter = SALEM_CHARACTERS[2]
    if (!witchTarget || !witchTargetCharacter) {
      throw new Error('Missing third player or character')
    }

    await wrapper.get(`[data-testid="night-target-option-${witchTarget.id}"]`).trigger('click')
    await nextTick()
    expect(store.nightTargetId).toBe(witchTarget.id)

    audioMocks.playAmbient.mockClear()
    audioMocks.playSfx.mockClear()
    await wrapper.get('[data-testid="night-witches-next"]').trigger('click')
    await nextTick()
    expect(store.phase).toBe('night-constable')
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('night')
    expect(wrapper.get('[role="dialog"]').text()).toContain('Noche 1 · Alguacil')
    expect(wrapper.find('[data-testid="night-constable-next"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="night-constable-timer"]').text()).toContain('12 s')

    audioMocks.playAmbient.mockClear()
    audioMocks.playSfx.mockClear()
    vi.advanceTimersByTime(12_000)
    await nextTick()
    expect(store.phase).toBe('night-confession')
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('night')
    expect(wrapper.get('[role="dialog"]').text()).toContain('Noche 1 · Confesión')

    audioMocks.playAmbient.mockClear()
    audioMocks.playSfx.mockClear()
    await wrapper.get('[data-testid="night-reveal-button"]').trigger('click')
    await nextTick()
    expect(store.phase).toBe('reveal')
    expect(audioMocks.playSfx).toHaveBeenCalledWith('reveal')
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('night')
    expect(wrapper.get('[role="dialog"]').text()).toContain('Amanecer · Noche 1')

    const revealTargetCard = wrapper.get('[data-testid="reveal-target-card"]')
    expect(revealTargetCard.text()).toContain(witchTarget.name)
    expect(revealTargetCard.text()).toContain(witchTargetCharacter.name)
    expect(
      revealTargetCard.find(`[data-character-id="${witchTarget.characterId}"]`).exists()
    ).toBe(true)
    expect(wrapper.get('[data-testid="reveal-fate-badge"]').text()).toContain('Sin marcar')

    await wrapper.get('[data-testid="reveal-continue-button"]').trigger('click')
    await nextTick()
    expect(store.phase).toBe('reveal')
    expect(wrapper.get('[data-testid="reveal-fate-error"]').text()).toBe(
      'Marca si la víctima se salva o muere antes de continuar.'
    )

    await wrapper.get('[data-testid="reveal-fate-died"]').trigger('click')
    await nextTick()
    expect(store.nightTargetFate).toBe('died')
    expect(witchTarget.alive).toBe(false)
    expect(wrapper.get('[data-testid="reveal-fate-badge"]').text()).toContain('Eliminada')
    expect(
      wrapper
        .get('[data-testid="reveal-target-card"]')
        .find(`[data-character-id="${witchTarget.characterId}"]`)
        .attributes('data-alive')
    ).toBe('false')

    audioMocks.playAmbient.mockClear()
    audioMocks.playSfx.mockClear()
    await wrapper.get('[data-testid="reveal-continue-button"]').trigger('click')
    await nextTick()
    expect(store.phase).toBe('day')
    expect(store.nightTargetId).toBeNull()
    expect(store.nightTargetFate).toBeNull()
    expect(audioMocks.playSfx).toHaveBeenCalledWith('day')
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('day')

    // Nueva partida returns to lobby and releases wake lock
    wakeLockMocks.isWakeLockActive.mockReturnValue(false)
    audioMocks.playAmbient.mockClear()
    await wrapper.get('[data-testid="new-game-button"]').trigger('click')
    await nextTick()
    expect(store.phase).toBe('day')
    expect(wrapper.get('[role="dialog"]').text()).toContain('Volver al inicio descarta el grupo.')
    await wrapper.get('[data-testid="restart-empty"]').trigger('click')
    await nextTick()
    expect(store.phase).toBe('lobby')
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('day')
    expect(store.players).toHaveLength(0)
    expect(wakeLockMocks.releaseWakeLock).toHaveBeenCalled()
  })

  it('cancels restart or keeps the roster for character review', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useGameStore()
    for (let index = 0; index < 4; index++) {
      const character = SALEM_CHARACTERS[index]
      if (!character) throw new Error('Missing character')
      store.addPlayer(`Player ${String(index + 1)}`, character.id)
    }
    store.startGame()
    const roster = store.players.map((player) => ({ ...player }))
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia] } })
    const opener = wrapper.get('[data-testid="new-game-button"]')
    ;(opener.element as HTMLElement).focus()
    await opener.trigger('click')
    await nextTick()
    await wrapper.get('[role="dialog"]').trigger('keydown', { key: 'Escape' })
    expect(store.phase).toBe('gathering')
    expect(store.players).toEqual(roster)
    await opener.trigger('click')
    await wrapper.get('[data-testid="restart-review"]').trigger('click')
    expect(store.phase).toBe('lobby')
    expect(store.players).toEqual(roster)
    expect(wrapper.text()).toContain('Revisa los personajes')
    expect(wrapper.find('form').exists()).toBe(false)
    wrapper.unmount()
  })

  it('laughs 120-300 seconds apart only while the day is audible', async () => {
    vi.useFakeTimers()
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    const stopLaugh = vi.fn<() => void>()
    audioMocks.playSfx.mockReturnValue(stopLaugh)
    const laughs = () => audioMocks.playSfx.mock.calls.filter(([id]) => id === 'witch-laugh').length
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useGameStore()
    const wrapper = mount(App, { global: { plugins: [pinia] } })
    const toggleMute = () => wrapper.get('[data-testid="mute-toggle"]').trigger('click')

    await vi.advanceTimersByTimeAsync(600_000)
    expect(laughs()).toBe(0)

    addFourPlayers()
    store.startGame()
    store.startDawn()
    store.completeDawn()
    await nextTick()
    audioMocks.playAmbient.mockClear()
    audioMocks.stopNarration.mockClear()

    await vi.advanceTimersByTimeAsync(119_999)
    expect(laughs()).toBe(0)
    random.mockReturnValue(0.5)
    await vi.advanceTimersByTimeAsync(1)
    expect(laughs()).toBe(1)

    random.mockReturnValue(1)
    await vi.advanceTimersByTimeAsync(119_999)
    expect(laughs()).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(laughs()).toBe(1)
    await vi.advanceTimersByTimeAsync(90_000)
    expect(laughs()).toBe(2)
    await vi.advanceTimersByTimeAsync(299_999)
    expect(laughs()).toBe(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(laughs()).toBe(3)
    expect(audioMocks.playAmbient).not.toHaveBeenCalled()
    expect(audioMocks.stopNarration).not.toHaveBeenCalled()

    stopLaugh.mockClear()
    await toggleMute()
    expect(stopLaugh).toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(laughs()).toBe(3)

    random.mockReturnValue(0)
    await toggleMute()
    await vi.advanceTimersByTimeAsync(60_000)
    await toggleMute()
    await toggleMute()
    await vi.advanceTimersByTimeAsync(119_999)
    expect(laughs()).toBe(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(laughs()).toBe(4)

    stopLaugh.mockClear()
    store.startNight()
    await nextTick()
    expect(stopLaugh).toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(laughs()).toBe(4)

    store.resetGame()
    await nextTick()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(laughs()).toBe(4)
    wrapper.unmount()
  })

  it('starts a fresh laugh interval for a restored day and cancels it on unmount', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const stopLaugh = vi.fn<() => void>()
    audioMocks.playSfx.mockReturnValue(stopLaugh)
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useGameStore()
    addFourPlayers()
    store.startGame()
    store.startDawn()
    store.completeDawn()
    const wrapper = mount(App, { global: { plugins: [pinia] } })

    await vi.advanceTimersByTimeAsync(120_000)
    expect(audioMocks.playSfx).toHaveBeenCalledExactlyOnceWith('witch-laugh')

    wrapper.unmount()
    expect(stopLaugh).toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(audioMocks.playSfx).toHaveBeenCalledTimes(1)
  })

  it('asks about witch affiliation only when the fate changes to death', async () => {
    const { store, wrapper, click, replay } = openReveal()
    expect(audioMocks.playCue).toHaveBeenCalledExactlyOnceWith('reveal-night')
    audioMocks.playCue.mockClear()

    await click('reveal-fate-saved')
    expect(audioMocks.playCue).not.toHaveBeenCalled()

    await click('reveal-fate-died')
    await click('reveal-fate-died')
    expect(audioMocks.playCue).toHaveBeenCalledExactlyOnceWith('reveal-witch-history')
    await replay()
    expect(audioMocks.playCue).toHaveBeenCalledTimes(2)
    expect(audioMocks.playCue).toHaveBeenLastCalledWith('reveal-witch-history')

    audioMocks.playCue.mockClear()
    audioMocks.stopNarration.mockClear()
    await click('reveal-fate-saved')
    expect(audioMocks.stopNarration).toHaveBeenCalled()
    expect(audioMocks.playCue).not.toHaveBeenCalled()
    await replay()
    expect(audioMocks.playCue).toHaveBeenCalledExactlyOnceWith('reveal-night')

    audioMocks.playCue.mockClear()
    await click('reveal-fate-died')
    expect(audioMocks.playCue).toHaveBeenCalledExactlyOnceWith('reveal-witch-history')

    audioMocks.playCue.mockClear()
    audioMocks.stopNarration.mockClear()
    await click('mute-toggle')
    await click('mute-toggle')
    expect(audioMocks.playCue).not.toHaveBeenCalled()

    await click('reveal-continue-button')
    expect(store.phase).toBe('day')
    expect(audioMocks.stopNarration).toHaveBeenCalled()
    expect(audioMocks.playCue).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does not ask about affiliation on a failed update, reload or missing target', async () => {
    const { store, wrapper, click } = openReveal()
    audioMocks.playCue.mockClear()
    const failedUpdate = vi
      .spyOn(store, 'setNightTargetFate')
      .mockReturnValue({ ok: false, error: 'No se pudo marcar.' })
    await click('reveal-fate-died')
    expect(audioMocks.playCue).not.toHaveBeenCalled()
    failedUpdate.mockRestore()

    await click('reveal-fate-died')
    wrapper.unmount()
    audioMocks.playCue.mockClear()
    const pinia = createPinia()
    const reloaded = mount(App, { global: { plugins: [pinia] } })
    expect(useGameStore(pinia).nightTargetFate).toBe('died')
    await reloaded.get('[data-testid="reveal-fate-died"]').trigger('click')
    expect(audioMocks.playCue).not.toHaveBeenCalled()
    await clickReplay(reloaded)
    expect(audioMocks.playCue).toHaveBeenCalledExactlyOnceWith('reveal-witch-history')
    audioMocks.playCue.mockClear()
    await reloaded.get('[data-testid="reveal-fate-saved"]').trigger('click')
    await clickReplay(reloaded)
    expect(audioMocks.playCue).toHaveBeenCalledExactlyOnceWith('reveal-night')
    reloaded.unmount()

    localStorage.clear()
    audioMocks.playCue.mockClear()
    const empty = openReveal({ withTarget: false })
    expect(empty.wrapper.find('[data-testid="reveal-fate-died"]').exists()).toBe(false)
    await empty.replay()
    expect(audioMocks.playCue).not.toHaveBeenCalledWith('reveal-witch-history')
    empty.wrapper.unmount()
  })

  it('cancels the winner choice without changing play and restores focus', async () => {
    const { store, wrapper, openChooser } = openDay()
    audioMocks.playCue.mockClear()
    const cancellations = [
      () => wrapper.get('[aria-label="Cerrar"]').trigger('click'),
      () => wrapper.get('[role="dialog"]').trigger('keydown', { key: 'Escape' }),
      () => wrapper.get('.sal-modal__backdrop').trigger('click')
    ]

    for (const cancel of cancellations) {
      const opener = await openChooser()
      const dialog = wrapper.get('[role="dialog"]')
      expect(dialog.text()).toContain('¿Quién ganó?')
      expect(dialog.text()).toContain('Elige un bando para terminar la partida.')
      expect(dialog.element.contains(document.activeElement)).toBe(true)

      await cancel()
      await flushPromises()
      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      expect(document.activeElement).toBe(opener)
    }

    expect(store.phase).toBe('day')
    expect(audioMocks.playCue).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each(ENDINGS)('announces $outcome once, keeps it on reload and restarts', async (ending) => {
    vi.useFakeTimers()
    const { pinia, store, wrapper, chooseWinner } = openDay()
    audioMocks.playCue.mockClear()
    audioMocks.playSfx.mockClear()
    audioMocks.stopNarration.mockClear()
    audioMocks.playAmbient.mockClear()

    await chooseWinner(ending.choice)

    const expectResult = (view: VueWrapper) => {
      const heading = view.findAll('h2').find((item) => item.text() === ending.title)
      expect(heading).toBeDefined()
      expect(view.text()).toContain(ending.message)
      expect(view.text()).toContain('Fin de partida')
      expect(view.text()).toContain('Player 4')
      expect(view.find('[role="dialog"]').exists()).toBe(false)
      expect(view.find('[data-testid="start-night-button"]').exists()).toBe(false)
      expect(view.find('[data-testid="declare-victory-button"]').exists()).toBe(false)
      expect(view.get('[data-backdrop-sky]').attributes('data-backdrop-sky')).toBe(ending.ambient)
      return heading?.element
    }

    expect(store.phase).toBe(ending.outcome)
    expect(document.activeElement).toBe(expectResult(wrapper))
    expect(audioMocks.playCue).toHaveBeenCalledExactlyOnceWith(ending.outcome)
    expect(audioMocks.stopNarration).not.toHaveBeenCalled()
    expect(audioMocks.playAmbient).toHaveBeenLastCalledWith(ending.ambient)
    await vi.advanceTimersByTimeAsync(600_000)
    expect(audioMocks.playSfx).not.toHaveBeenCalled()

    wrapper.unmount()
    audioMocks.playCue.mockClear()
    audioMocks.playAmbient.mockClear()
    const reloaded = mount(App, { global: { plugins: [pinia] } })
    expectResult(reloaded)
    expect(audioMocks.playAmbient).toHaveBeenLastCalledWith(ending.ambient)
    expect(audioMocks.playCue).not.toHaveBeenCalled()

    audioMocks.stopNarration.mockClear()
    await reloaded.get('[data-testid="new-game-button"]').trigger('click')
    await reloaded.get(`[data-testid="${ending.restart}"]`).trigger('click')
    await flushPromises()
    expect(audioMocks.stopNarration).toHaveBeenCalled()
    expect(store.phase).toBe('lobby')
    expect(store.players).toHaveLength(ending.remaining)
    expect(reloaded.text()).not.toContain(ending.title)
    reloaded.unmount()
  })

  it.each(ENDINGS)('shows the $outcome result while muted', async (ending) => {
    const { wrapper, click, chooseWinner } = openDay()
    await click('mute-toggle')
    await chooseWinner(ending.choice)

    expect(wrapper.get('[data-testid="mute-toggle"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.text()).toContain(ending.title)
    expect(wrapper.text()).toContain(ending.message)
    wrapper.unmount()
  })

  it('plays nothing when the saved phase is invalid', async () => {
    vi.useFakeTimers()
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ phase: 'victory-nobody', players: [], nightNumber: 1 })
    )
    const pinia = createPinia()
    const wrapper = mount(App, { global: { plugins: [pinia] } })
    await vi.advanceTimersByTimeAsync(600_000)

    expect(useGameStore(pinia).phase).toBe('lobby')
    expect(audioMocks.playCue).not.toHaveBeenCalled()
    expect(audioMocks.playSfx).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('opens the Salem 1692 rules guide from the info button', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(App, {
      global: {
        plugins: [pinia]
      }
    })

    await wrapper.get('[data-testid="rules-button"]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.text()).toContain('Guía de Salem 1692')
    expect(dialog.text()).toContain('Confesión')
    expect(dialog.get('a').attributes('href')).toContain('ultraboardgames.com/salem/game-rules.php')
  })

  it('plays the welcome once and lets players enable it for one more game', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useGameStore()
    const wrapper = mount(App, { global: { plugins: [pinia] } })
    for (let index = 0; index < 4; index++) {
      const character = SALEM_CHARACTERS[index]
      if (!character) throw new Error('Missing character')
      store.addPlayer(`Player ${String(index + 1)}`, character.id)
    }
    const toggle = () => wrapper.get('[data-testid="welcome-toggle"]')
    expect(toggle().attributes('aria-pressed')).toBe('true')

    store.startGame()
    await nextTick()
    expect(audioMocks.playCue).toHaveBeenCalledWith('welcome')
    store.resetGame()
    await nextTick()
    expect(toggle().attributes('aria-pressed')).toBe('false')

    await toggle().trigger('click')
    expect(toggle().attributes('aria-pressed')).toBe('true')
    wrapper.unmount()
    const reloaded = mount(App, { global: { plugins: [pinia] } })
    expect(reloaded.get('[data-testid="welcome-toggle"]').attributes('aria-pressed')).toBe('true')
    for (let index = 0; index < 4; index++) {
      const character = SALEM_CHARACTERS[index]
      if (!character) throw new Error('Missing character')
      store.addPlayer(`Player ${String(index + 1)}`, character.id)
    }
    audioMocks.playCue.mockClear()
    store.startGame()
    await nextTick()
    expect(audioMocks.playCue).toHaveBeenCalledWith('welcome')
    store.resetGame()
    await nextTick()
    expect(reloaded.get('[data-testid="welcome-toggle"]').attributes('aria-pressed')).toBe('false')
    reloaded.unmount()
    const restored = mount(App, { global: { plugins: [pinia] } })
    expect(restored.get('[data-testid="welcome-toggle"]').attributes('aria-pressed')).toBe('false')
    for (let index = 0; index < 4; index++) {
      const character = SALEM_CHARACTERS[index]
      if (!character) throw new Error('Missing character')
      store.addPlayer(`Player ${String(index + 1)}`, character.id)
    }
    audioMocks.playCue.mockClear()
    store.startGame()
    await nextTick()
    expect(audioMocks.playCue).not.toHaveBeenCalledWith('welcome')
    restored.unmount()
  })

  it('keeps the welcome enabled if the game starts muted', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useGameStore()
    const wrapper = mount(App, { global: { plugins: [pinia] } })
    for (let index = 0; index < 4; index++) {
      const character = SALEM_CHARACTERS[index]
      if (!character) throw new Error('Missing character')
      store.addPlayer(`Player ${String(index + 1)}`, character.id)
    }
    await wrapper.get('[data-testid="mute-toggle"]').trigger('click')
    store.startGame()
    await nextTick()
    expect(audioMocks.playCue).not.toHaveBeenCalledWith('welcome')
    store.resetGame()
    await nextTick()
    expect(wrapper.get('[data-testid="welcome-toggle"]').attributes('aria-pressed')).toBe('true')
    wrapper.unmount()
  })

  it('toggles fullscreen from the header button and syncs with fullscreenchange', async () => {
    let activeElement: Element | null = null
    const requestFullscreen = vi.fn<() => Promise<void>>(() => {
      activeElement = document.documentElement
      document.dispatchEvent(new Event('fullscreenchange'))
      return Promise.resolve()
    })
    const exitFullscreenMock = vi.fn<() => Promise<void>>(() => {
      activeElement = null
      document.dispatchEvent(new Event('fullscreenchange'))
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

    try {
      const pinia = createPinia()
      setActivePinia(pinia)
      const wrapper = mount(App, { global: { plugins: [pinia] } })
      const button = () => wrapper.get('[data-testid="fullscreen-toggle"]')

      expect(button().attributes('aria-pressed')).toBe('false')
      expect(button().attributes('aria-label')).toBe('Pantalla completa')

      await button().trigger('click')
      await flushPromises()
      expect(requestFullscreen).toHaveBeenCalledTimes(1)
      expect(button().attributes('aria-pressed')).toBe('true')
      expect(button().attributes('aria-label')).toBe('Salir de pantalla completa')

      await button().trigger('click')
      await flushPromises()
      expect(exitFullscreenMock).toHaveBeenCalledTimes(1)
      expect(button().attributes('aria-pressed')).toBe('false')
      expect(button().attributes('aria-label')).toBe('Pantalla completa')

      activeElement = document.documentElement
      document.dispatchEvent(new Event('fullscreenchange'))
      await nextTick()
      expect(button().attributes('aria-pressed')).toBe('true')

      wrapper.unmount()
    } finally {
      Reflect.deleteProperty(document, 'fullscreenEnabled')
      Reflect.deleteProperty(document, 'fullscreenElement')
      Reflect.deleteProperty(document.documentElement, 'requestFullscreen')
      Reflect.deleteProperty(document, 'exitFullscreen')
    }
  })

  it('hides the fullscreen button when the Fullscreen API is unsupported', () => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false })

    try {
      const pinia = createPinia()
      setActivePinia(pinia)
      const wrapper = mount(App, { global: { plugins: [pinia] } })
      expect(wrapper.find('[data-testid="fullscreen-toggle"]').exists()).toBe(false)
      wrapper.unmount()
    } finally {
      Reflect.deleteProperty(document, 'fullscreenEnabled')
    }
  })
})
