import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import App from '@/App.vue'
import { SALEM_CHARACTERS } from '@/data/characters'
import { useGameStore } from '@/stores/gameStore'

const audioMocks = vi.hoisted(() => ({
  playCue: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  stopNarration: vi.fn<() => void>(),
  playAmbient: vi.fn<() => void>(),
  stopAmbient: vi.fn<() => void>(),
  playSfx: vi.fn<() => void>(),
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
