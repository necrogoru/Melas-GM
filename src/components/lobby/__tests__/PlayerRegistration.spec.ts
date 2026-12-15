import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount, type VueWrapper } from '@vue/test-utils'
import { setLocale } from '@/composables/game/useLocale'
import { SALEM_CHARACTERS } from '@/data/characters'
import { useGameStore } from '@/stores/gameStore'
import PlayerRegistration from '@/components/lobby/PlayerRegistration.vue'
import CharacterPickerModal from '@/components/lobby/CharacterPickerModal.vue'

function mountRegistration() {
  return mount(PlayerRegistration)
}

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
  await wrapper
    .get(`[data-character-option="${character.id}"]`)
    .trigger('click')
  await wrapper.get('form').trigger('submit')
}

describe('PlayerRegistration', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('es')
    setActivePinia(createPinia())
  })

  it('reviews fixed players and changes only to an available character', async () => {
    const store = useGameStore()
    for (let index = 0; index < 4; index++) {
      const character = SALEM_CHARACTERS[index]
      if (!character) throw new Error('Missing character')
      store.addPlayer(`Player ${String(index + 1)}`, character.id)
    }
    const player = store.players[0]
    const other = store.players[1]
    const available = SALEM_CHARACTERS[4]
    if (!player || !other || !available) throw new Error('Expected players and character')
    const first = { ...player }
    const wrapper = mount(PlayerRegistration, { props: { review: true } })

    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('[aria-label^="Quitar"]').exists()).toBe(false)
    await wrapper.get('[aria-label="Cambiar personaje de Player 1"]').trigger('click')
    expect(wrapper.get(`[data-character-option="${first.characterId}"]`).attributes('disabled')).toBeUndefined()
    expect(wrapper.get(`[data-character-option="${other.characterId}"]`).attributes('disabled')).toBeDefined()
    await wrapper.get(`[data-character-option="${available.id}"]`).trigger('click')
    expect(store.players[0]).toEqual({ ...first, characterId: available.id })
    await wrapper.get('[data-testid="play-button"]').trigger('click')
    expect(store.phase).toBe('gathering')
  })

  it('adds players with selected Salem characters and validates missing fields', async () => {
    const wrapper = mountRegistration()
    const store = useGameStore()

    await wrapper.get('form').trigger('submit')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(store.players).toHaveLength(0)

    await registerPlayer(wrapper, 'Ana', 0)

    expect(store.players).toHaveLength(1)
    expect(store.players[0]?.name).toBe('Ana')
    expect(store.players[0]?.characterId).toBe(SALEM_CHARACTERS[0]?.id)
    expect(wrapper.text()).toContain('Ana')
    expect(wrapper.text()).toContain(SALEM_CHARACTERS[0]?.name ?? '')
  })

  it('shows missingCharacter alert on the character grid rather than the name input', async () => {
    const wrapper = mountRegistration()
    const store = useGameStore()

    await wrapper.get('input').setValue('Ana')
    await wrapper.get('form').trigger('submit')

    const picker = wrapper.get('[data-testid="inline-character-picker"]')
    expect(picker.classes()).toContain('is-error')
    expect(picker.get('[role="alert"]').text()).toBe('Elige un personaje de Salem.')
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(store.players).toHaveLength(0)
  })

  it('enforces unique character selection in the inline character picker', async () => {
    const wrapper = mountRegistration()

    await registerPlayer(wrapper, 'Ana', 0)

    expect(wrapper.findComponent(CharacterPickerModal).exists()).toBe(false)
    expect(wrapper.find('[data-testid="inline-character-picker"]').exists()).toBe(true)

    const takenId = SALEM_CHARACTERS[0]?.id ?? ''
    const takenButton = wrapper.get(`[data-character-option="${takenId}"]`)
    expect(takenButton.attributes('disabled')).toBeDefined()
    expect(takenButton.text()).toContain('Elegido')

    const availableId = SALEM_CHARACTERS[1]?.id ?? ''
    const availableButton = wrapper.get(`[data-character-option="${availableId}"]`)
    expect(availableButton.attributes('disabled')).toBeUndefined()
  })

  it('enables Play only when 4 to 12 players are registered and starts the game on click', async () => {
    const wrapper = mountRegistration()
    const store = useGameStore()

    const playButton = () => wrapper.get('[data-testid="play-button"]')
    expect(playButton().attributes('disabled')).toBeDefined()

    await registerPlayer(wrapper, 'Ana', 0)
    await registerPlayer(wrapper, 'Luis', 1)
    await registerPlayer(wrapper, 'Marta', 2)
    expect(playButton().attributes('disabled')).toBeDefined()

    await registerPlayer(wrapper, 'Pedro', 3)
    expect(playButton().attributes('disabled')).toBeUndefined()

    await playButton().trigger('click')
    expect(store.phase).toBe('gathering')
  })

  it('allows removing a player and frees their character', async () => {
    const wrapper = mountRegistration()
    const store = useGameStore()

    await registerPlayer(wrapper, 'Ana', 0)
    await registerPlayer(wrapper, 'Luis', 1)
    await registerPlayer(wrapper, 'Marta', 2)
    await registerPlayer(wrapper, 'Pedro', 3)

    expect(store.players).toHaveLength(4)

    await wrapper.get('[aria-label="Quitar a Ana"]').trigger('click')
    expect(store.players).toHaveLength(3)
    expect(wrapper.get('[data-testid="play-button"]').attributes('disabled')).toBeDefined()

    const freedId = SALEM_CHARACTERS[0]?.id ?? ''
    expect(
      wrapper.get(`[data-character-option="${freedId}"]`).attributes('disabled')
    ).toBeUndefined()
  })
})
