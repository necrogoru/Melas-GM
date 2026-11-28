import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { SALEM_CHARACTERS } from '@/data/characters'
import { useGameStore } from '@/stores/gameStore'
import NightFlowModal from '@/components/night/NightFlowModal.vue'
import RevealModal from '@/components/night/RevealModal.vue'

const audioMocks = vi.hoisted(() => ({
  playCue: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  stopNarration: vi.fn<() => void>(),
  playAmbient: vi.fn<() => void>()
}))

vi.mock('@/services/audioService', () => ({
  playCue: audioMocks.playCue,
  stopNarration: audioMocks.stopNarration,
  playAmbient: audioMocks.playAmbient
}))

function setupDayGame() {
  const store = useGameStore()
  const names = ['Ana', 'Beto', 'Clara', 'Diego']
  names.forEach((name, index) => {
    const character = SALEM_CHARACTERS[index]
    if (!character) throw new Error(`Missing character at index ${String(index)}`)
    expect(store.addPlayer(name, character.id).ok).toBe(true)
  })
  expect(store.startGame().ok).toBe(true)
  expect(store.startDawn().ok).toBe(true)
  expect(store.completeDawn().ok).toBe(true)
  return store
}

describe('NightFlowModal and RevealModal', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.clearAllMocks()
    audioMocks.playCue.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not render dialogs or play cues during day phase', () => {
    setupDayGame()
    const nightWrapper = mount(NightFlowModal)
    const revealWrapper = mount(RevealModal)

    expect(nightWrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(revealWrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(audioMocks.playCue).not.toHaveBeenCalled()
  })

  it('requires selecting a witch target before advancing and steps through night to day', async () => {
    vi.useFakeTimers()
    const store = setupDayGame()
    const nightWrapper = mount(NightFlowModal)
    const revealWrapper = mount(RevealModal)

    expect(store.startNight().ok).toBe(true)
    await nextTick()

    expect(nightWrapper.find('[role="dialog"]').exists()).toBe(true)
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('night')
    expect(audioMocks.playCue).toHaveBeenCalledWith('night-witches')
    expect(nightWrapper.text()).not.toContain('Pregonero')

    const targetButtons = nightWrapper.findAll('[data-testid^="night-target-option-"]')
    expect(targetButtons).toHaveLength(store.players.length)
    for (const button of targetButtons) {
      expect(button.attributes('aria-pressed')).toBe('false')
    }

    await nightWrapper.get('[data-testid="night-witches-next"]').trigger('click')
    await nextTick()

    expect(store.phase).toBe('night-witches')
    expect(nightWrapper.find('[role="alert"]').exists()).toBe(true)
    expect(nightWrapper.get('[role="alert"]').text()).toContain('víctima')

    const chosenTarget = store.players[1]
    if (!chosenTarget) throw new Error('Missing second player')
    await nightWrapper.get(`[data-testid="night-target-option-${chosenTarget.id}"]`).trigger('click')
    await nextTick()

    expect(store.nightTargetId).toBe(chosenTarget.id)
    expect(nightWrapper.find('[role="alert"]').exists()).toBe(false)
    expect(
      nightWrapper
        .get(`[data-testid="night-target-option-${chosenTarget.id}"]`)
        .attributes('aria-pressed')
    ).toBe('true')

    await nightWrapper.get('[data-testid="night-witches-next"]').trigger('click')
    await nextTick()

    expect(store.phase).toBe('night-constable')
    expect(audioMocks.playCue).toHaveBeenCalledWith('night-constable')
    expect(nightWrapper.find('[data-testid^="night-protect-option-"]').exists()).toBe(false)
    expect(nightWrapper.find('[data-testid="night-constable-next"]').exists()).toBe(false)
    expect(nightWrapper.get('[data-testid="night-constable-timer"]').text()).toContain('12 s')

    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(nightWrapper.get('[data-testid="night-constable-timer"]').text()).toContain('11 s')

    vi.advanceTimersByTime(11_000)
    await nextTick()

    expect(store.phase).toBe('night-confession')
    expect(audioMocks.playCue).toHaveBeenCalledWith('night-confession')
    expect(nightWrapper.text()).toContain('confesar')

    await nightWrapper.get('[data-testid="night-reveal-button"]').trigger('click')
    await nextTick()

    expect(store.phase).toBe('reveal')
    expect(nightWrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(revealWrapper.find('[role="dialog"]').exists()).toBe(true)
    expect(audioMocks.playCue).toHaveBeenCalledWith('reveal-night')
    expect(revealWrapper.text()).not.toContain('Pregonero')

    const chosenCharacter = SALEM_CHARACTERS[1]
    if (!chosenCharacter) throw new Error('Missing second character')
    const targetCard = revealWrapper.get('[data-testid="reveal-target-card"]')
    expect(targetCard.text()).toContain(chosenTarget.name)
    expect(targetCard.text()).toContain(chosenCharacter.name)
    expect(targetCard.find(`[data-character-id="${chosenTarget.characterId}"]`).exists()).toBe(true)

    expect(revealWrapper.text()).toContain('martillo')
    expect(revealWrapper.text()).toContain('tres últimas palabras')
    expect(revealWrapper.text()).toContain('Barajen el descarte')

    await revealWrapper.get('[data-testid="reveal-continue-button"]').trigger('click')
    await nextTick()

    expect(store.phase).toBe('day')
    expect(store.nightTargetId).toBeNull()
    expect(revealWrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(audioMocks.playAmbient).toHaveBeenCalledWith('day')
  })

  it('shows a safe fallback in RevealModal when nightTargetPlayer is null', async () => {
    const store = setupDayGame()
    store.phase = 'reveal'
    const revealWrapper = mount(RevealModal)
    await nextTick()

    const targetCard = revealWrapper.get('[data-testid="reveal-target-card"]')
    expect(targetCard.text()).toContain('No se seleccionó víctima esta noche')
    expect(targetCard.find('[data-character-id]').exists()).toBe(false)
  })

  it('shows Game Master hablando while narrating', async () => {
    let resolveCue!: () => void
    audioMocks.playCue.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveCue = resolve
        })
    )

    const store = setupDayGame()
    const nightWrapper = mount(NightFlowModal)
    const revealWrapper = mount(RevealModal)

    expect(store.startNight().ok).toBe(true)
    await nextTick()

    expect(nightWrapper.text()).toContain('Game Master hablando…')
    expect(nightWrapper.text()).not.toContain('Pregonero')

    resolveCue()
    await nextTick()

    store.phase = 'reveal'
    await nextTick()

    expect(revealWrapper.text()).toContain('Game Master hablando…')
    expect(revealWrapper.text()).not.toContain('Pregonero')

    resolveCue()
    await nextTick()
  })

  it('replays the active audio cue in NightFlowModal and RevealModal', async () => {
    vi.useFakeTimers()
    const store = setupDayGame()
    const nightWrapper = mount(NightFlowModal)
    const revealWrapper = mount(RevealModal)

    expect(store.startNight().ok).toBe(true)
    await nextTick()

    const nightReplay = nightWrapper
      .findAll('button')
      .find((button) => button.text().includes('Repetir audio'))
    if (!nightReplay) throw new Error('Missing NightFlowModal replay button')
    await nightReplay.trigger('click')
    expect(audioMocks.playCue).toHaveBeenCalledTimes(2)
    expect(audioMocks.playCue).toHaveBeenLastCalledWith('night-witches')

    const chosenTarget = store.players[0]
    if (!chosenTarget) throw new Error('Missing first player')
    await nightWrapper.get(`[data-testid="night-target-option-${chosenTarget.id}"]`).trigger('click')

    await nightWrapper.get('[data-testid="night-witches-next"]').trigger('click')
    await nextTick()
    vi.advanceTimersByTime(12_000)
    await nextTick()
    await nightWrapper.get('[data-testid="night-reveal-button"]').trigger('click')
    await nextTick()

    const revealReplay = revealWrapper
      .findAll('button')
      .find((button) => button.text().includes('Repetir audio'))
    if (!revealReplay) throw new Error('Missing RevealModal replay button')
    await revealReplay.trigger('click')
    expect(audioMocks.playCue).toHaveBeenLastCalledWith('reveal-night')
  })

  it('clears the constable timer on unmount and when leaving night-constable early', async () => {
    vi.useFakeTimers()
    const store = setupDayGame()
    const nightWrapper = mount(NightFlowModal)

    expect(store.startNight().ok).toBe(true)
    const chosenTarget = store.players[0]
    if (!chosenTarget) throw new Error('Missing first player')
    expect(store.selectNightTarget(chosenTarget.id).ok).toBe(true)
    expect(store.advanceNightStep().ok).toBe(true)
    await nextTick()
    expect(store.phase).toBe('night-constable')

    const advanceSpy = vi.spyOn(store, 'advanceNightStep')

    vi.advanceTimersByTime(5000)
    await nextTick()
    expect(nightWrapper.get('[data-testid="night-constable-timer"]').text()).toContain('7 s')

    store.phase = 'day'
    await nextTick()
    vi.advanceTimersByTime(12_000)
    await nextTick()
    expect(advanceSpy).not.toHaveBeenCalled()
    expect(store.phase).toBe('day')

    store.phase = 'night-constable'
    await nextTick()
    vi.advanceTimersByTime(4000)
    await nextTick()
    nightWrapper.unmount()

    vi.advanceTimersByTime(12_000)
    await nextTick()
    expect(advanceSpy).not.toHaveBeenCalled()
    expect(store.phase).toBe('night-constable')
  })

  it('waits for playCue(night-constable) to finish before starting the 12-second timer', async () => {
    vi.useFakeTimers()
    let resolveConstableCue!: () => void
    audioMocks.playCue.mockImplementation((cueId?: string) => {
      if (cueId === 'night-constable') {
        return new Promise<void>((resolve) => {
          resolveConstableCue = resolve
        })
      }
      return Promise.resolve()
    })

    const store = setupDayGame()
    const nightWrapper = mount(NightFlowModal)

    expect(store.startNight().ok).toBe(true)
    const chosenTarget = store.players[0]
    if (!chosenTarget) throw new Error('Missing first player')
    expect(store.selectNightTarget(chosenTarget.id).ok).toBe(true)
    expect(store.advanceNightStep().ok).toBe(true)
    await nextTick()

    expect(store.phase).toBe('night-constable')
    expect(nightWrapper.get('[data-testid="night-constable-timer"]').text()).toContain(
      'Esperando fin de narración (12 s)'
    )

    vi.advanceTimersByTime(15_000)
    await nextTick()
    expect(store.phase).toBe('night-constable')
    expect(nightWrapper.get('[data-testid="night-constable-timer"]').text()).toContain(
      'Esperando fin de narración (12 s)'
    )

    resolveConstableCue()
    await Promise.resolve()
    await nextTick()

    expect(nightWrapper.get('[data-testid="night-constable-timer"]').text()).toContain(
      'Avanzando automáticamente en 12 s'
    )

    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(nightWrapper.get('[data-testid="night-constable-timer"]').text()).toContain('11 s')

    vi.advanceTimersByTime(11_000)
    await nextTick()
    expect(store.phase).toBe('night-confession')
  })

  it('does not start the constable timer if unmounted before narration ends', async () => {
    vi.useFakeTimers()
    let resolveConstableCue!: () => void
    audioMocks.playCue.mockImplementation((cueId?: string) => {
      if (cueId === 'night-constable') {
        return new Promise<void>((resolve) => {
          resolveConstableCue = resolve
        })
      }
      return Promise.resolve()
    })

    const store = setupDayGame()
    const nightWrapper = mount(NightFlowModal)

    expect(store.startNight().ok).toBe(true)
    const chosenTarget = store.players[0]
    if (!chosenTarget) throw new Error('Missing first player')
    expect(store.selectNightTarget(chosenTarget.id).ok).toBe(true)
    expect(store.advanceNightStep().ok).toBe(true)
    await nextTick()

    expect(store.phase).toBe('night-constable')
    const advanceSpy = vi.spyOn(store, 'advanceNightStep')

    nightWrapper.unmount()
    resolveConstableCue()
    await Promise.resolve()
    await nextTick()

    vi.advanceTimersByTime(12_000)
    await nextTick()
    expect(advanceSpy).not.toHaveBeenCalled()
    expect(store.phase).toBe('night-constable')
  })
})
