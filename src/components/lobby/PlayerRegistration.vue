<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CharacterPickerModal from '@/components/lobby/CharacterPickerModal.vue'
import SalBadge from '@/components/sal-ui/SalBadge.vue'
import SalButton from '@/components/sal-ui/SalButton.vue'
import SalCard from '@/components/sal-ui/SalCard.vue'
import SalInput from '@/components/sal-ui/SalInput.vue'
import SalToggleButton from '@/components/sal-ui/SalToggleButton.vue'
import VillagerSprite from '@/components/village/VillagerSprite.vue'
import { useLocale } from '@/composables/game/useLocale'
import { SALEM_CHARACTERS } from '@/data/characters'
import { MAX_PLAYERS, MIN_PLAYERS, useGameStore } from '@/stores/gameStore'
import type { CharacterId, GameErrorKey, SalemCharacter } from '@/types/game'

const store = useGameStore()
const { messages, translateError } = useLocale()
const props = withDefaults(defineProps<{ review?: boolean }>(), { review: false })
const welcomeEnabled = defineModel<boolean>('welcomeEnabled', { default: true })

const playerName = ref('')
const selectedCharacterId = ref<CharacterId | null>(null)
const isPickerOpen = ref(false)
const formErrorKey = ref<GameErrorKey | null>(null)
const editingPlayerId = ref<string | null>(null)
const editingCharacterId = ref<CharacterId | null>(null)
const isEditPickerOpen = ref(false)

const formError = computed(() => (formErrorKey.value ? translateError(formErrorKey.value) : undefined))

const takenCharacterIds = computed(() =>
  store.players.map((player) => player.characterId)
)
const otherCharacterIds = computed(() =>
  store.players.filter((player) => player.id !== editingPlayerId.value).map((player) => player.characterId)
)

const isLobbyFull = computed(() => store.players.length >= MAX_PLAYERS)

const selectedCharacter = computed(() => findCharacter(selectedCharacterId.value))

const countTone = computed(() => (store.canStartGame ? 'success' : 'neutral'))

watch([playerName, selectedCharacterId], () => {
  formErrorKey.value = null
})

watch(editingCharacterId, (characterId) => {
  if (!characterId || !editingPlayerId.value) return
  const result = store.updatePlayerCharacter(editingPlayerId.value, characterId)
  formErrorKey.value = result.error ?? null
})

function editCharacter(playerId: string, characterId: CharacterId): void {
  editingPlayerId.value = null
  editingCharacterId.value = characterId
  editingPlayerId.value = playerId
  isEditPickerOpen.value = true
}

function findCharacter(characterId: CharacterId | null): SalemCharacter | undefined {
  if (!characterId) return undefined
  return SALEM_CHARACTERS.find((character) => character.id === characterId)
}

function getCharacterName(characterId: CharacterId): string {
  return findCharacter(characterId)?.name ?? characterId
}

function handleAddPlayer(): void {
  const trimmedName = playerName.value.trim()
  if (!trimmedName) {
    formErrorKey.value = 'missingPlayerName'
    return
  }

  if (!selectedCharacterId.value) {
    formErrorKey.value = 'missingCharacter'
    return
  }

  const result = store.addPlayer(trimmedName, selectedCharacterId.value)
  if (!result.ok) {
    formErrorKey.value = result.error ?? null
    return
  }

  playerName.value = ''
  selectedCharacterId.value = null
  formErrorKey.value = null
}

function handleStartGame(): void {
  const result = store.startGame()
  if (!result.ok) {
    formErrorKey.value = result.error ?? null
  }
}
</script>

<template>
  <section class="player-registration">
    <SalCard variant="elevated">
      <template #header>
        <div class="player-registration__header">
          <h2
            class="player-registration__title"
            tabindex="-1">
            {{ props.review ? messages.lobby.reviewTitle : messages.lobby.registrationTitle }}
          </h2>

          <SalBadge :tone="countTone">
            {{ messages.common.playersProgress(store.players.length, MAX_PLAYERS) }}
          </SalBadge>
        </div>
      </template>

      <p
        v-if="props.review"
        class="player-registration__hint">
        {{ messages.lobby.reviewHint }}
      </p>

      <p
        v-else
        class="player-registration__hint">
        {{ messages.lobby.registrationHint(MIN_PLAYERS, MAX_PLAYERS) }}
      </p>

      <form
        v-if="!props.review"
        class="player-registration__form"
        @submit.prevent="handleAddPlayer">
        <SalInput
          v-model="playerName"
          :label="messages.lobby.playerNameLabel"
          :placeholder="messages.lobby.playerNamePlaceholder"
          :maxlength="32"
          :disabled="isLobbyFull"
          :error="formError" />

        <div class="player-registration__picker-row">
          <SalButton
            data-testid="open-character-picker"
            variant="secondary"
            block
            :disabled="isLobbyFull || store.availableCharacters.length === 0"
            @click="isPickerOpen = true">
            <template v-if="selectedCharacter">
              <span>{{ messages.lobby.selectedCharacter(selectedCharacter.name) }}</span>
            </template>

            <template v-else>
              <span>{{ messages.lobby.chooseCharacter }}</span>
            </template>
          </SalButton>

          <SalButton
            type="submit"
            variant="primary"
            block
            :disabled="isLobbyFull">
            {{ messages.lobby.addPlayer }}
          </SalButton>
        </div>
      </form>

      <div
        v-if="!props.review && selectedCharacter"
        class="player-registration__preview">
        <VillagerSprite
          :character-id="selectedCharacter.id"
          size="sm" />

        <div class="player-registration__preview-text">
          <strong>{{ selectedCharacter.name }}</strong>

          <span>{{ messages.characters[selectedCharacter.id].roleHint }}</span>
        </div>
      </div>

      <ul
        v-if="store.players.length > 0"
        class="player-registration__list">
        <li
          v-for="player in store.players"
          :key="player.id"
          class="player-registration__item">
          <div class="player-registration__player">
            <VillagerSprite
              :character-id="player.characterId"
              size="sm" />

            <div class="player-registration__player-info">
              <span class="player-registration__player-name">{{ player.name }}</span>

              <span class="player-registration__player-character">
                {{ getCharacterName(player.characterId) }}
              </span>
            </div>
          </div>

          <SalButton
            v-if="props.review"
            variant="secondary"
            :aria-label="messages.lobby.changeCharacterAria(player.name)"
            @click="editCharacter(player.id, player.characterId)">
            {{ messages.lobby.change }}
          </SalButton>

          <SalButton
            v-else
            variant="ghost"
            size="sm"
            :aria-label="messages.lobby.removePlayerAria(player.name)"
            @click="store.removePlayer(player.id)">
            {{ messages.lobby.remove }}
          </SalButton>
        </li>
      </ul>

      <p
        v-else
        class="player-registration__empty">
        {{ messages.lobby.emptyPlayers }}
      </p>

      <template #footer>
        <div class="player-registration__footer">
          <div class="player-registration__welcome">
            <div class="player-registration__welcome-copy">
              <strong>{{ messages.lobby.welcomeTitle }}</strong>

              <p class="player-registration__hint">
                {{ messages.lobby.welcomeHint }}
              </p>
            </div>

            <SalToggleButton
              v-model="welcomeEnabled"
              :label="messages.lobby.welcomeToggleLabel"
              data-testid="welcome-toggle" />
          </div>

          <SalButton
            data-testid="play-button"
            variant="primary"
            size="lg"
            block
            :disabled="!store.canStartGame"
            @click="handleStartGame">
            {{ messages.lobby.play }}
          </SalButton>
        </div>
      </template>
    </SalCard>

    <CharacterPickerModal
      v-if="!props.review"
      v-model:open="isPickerOpen"
      v-model="selectedCharacterId"
      :taken-character-ids="takenCharacterIds" />

    <CharacterPickerModal
      v-else
      v-model:open="isEditPickerOpen"
      v-model="editingCharacterId"
      :taken-character-ids="otherCharacterIds" />
  </section>
</template>

<style scoped>
.player-registration__footer {
  display: flex;
  flex-direction: column;
  width: 100%;
}

.player-registration__welcome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sal-space-2) var(--sal-space-4);
  margin-bottom: var(--sal-space-4);
}

.player-registration__welcome-copy {
  min-width: 0;
  flex: 1 1 140px;
}

.player-registration {
  width: 100%;
}

.player-registration__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sal-space-2);
  flex-wrap: wrap;
}

.player-registration__title {
  margin: 0;
  font-family: var(--sal-font-display);
  font-size: var(--sal-font-size-lg);
  font-weight: var(--sal-font-weight-bold);
  overflow-wrap: anywhere;
}

.player-registration__hint {
  margin: 0 0 var(--sal-space-3);
  font-size: var(--sal-font-size-sm);
  color: var(--sal-text-secondary);
  line-height: 1.45;
}

.player-registration__form {
  display: flex;
  flex-direction: column;
  gap: var(--sal-space-3);
}

.player-registration__picker-row {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--sal-space-2);
}

@media (min-width: 480px) {
  .player-registration__picker-row {
    grid-template-columns: 1fr 1fr;
  }
}

.player-registration__preview {
  margin-top: var(--sal-space-3);
  display: flex;
  align-items: center;
  gap: var(--sal-space-3);
  padding: var(--sal-space-2) var(--sal-space-3);
  border: var(--sal-border-width-thin) solid var(--sal-accent-primary);
  border-radius: var(--sal-radius-sm);
  background-color: var(--sal-surface-inset);
  box-shadow: var(--sal-shadow-pixel-inset);
}

.player-registration__preview-text {
  display: flex;
  flex-direction: column;
  gap: var(--sal-space-1);
  font-size: var(--sal-font-size-sm);
}

.player-registration__preview-text span {
  font-family: var(--sal-font-mono);
  font-size: var(--sal-font-size-xs);
  color: var(--sal-accent-primary-hover);
}

.player-registration__list {
  list-style: none;
  margin: var(--sal-space-4) 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sal-space-2);
}

.player-registration__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sal-space-3);
  padding: var(--sal-space-2) var(--sal-space-3);
  border: var(--sal-border-width-thin) solid var(--sal-border-hud);
  border-radius: var(--sal-radius-sm);
  background-color: var(--sal-surface-panel);
  box-shadow: var(--sal-shadow-bevel);
}

.player-registration__player {
  display: flex;
  align-items: center;
  gap: var(--sal-space-3);
  min-width: 0;
}

.player-registration__player-info {
  display: flex;
  flex-direction: column;
  gap: var(--sal-space-1);
  min-width: 0;
}

.player-registration__player-name {
  font-size: var(--sal-font-size-md);
  font-weight: var(--sal-font-weight-semibold);
  color: var(--sal-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.player-registration__player-character {
  font-family: var(--sal-font-mono);
  font-size: var(--sal-font-size-xs);
  color: var(--sal-text-secondary);
}

.player-registration__empty {
  margin: var(--sal-space-4) 0 0;
  padding: var(--sal-space-4) var(--sal-space-3);
  border: var(--sal-border-width-thin) dashed var(--sal-border-hud);
  border-radius: var(--sal-radius-sm);
  background-color: var(--sal-surface-inset);
  font-family: var(--sal-font-mono);
  font-size: var(--sal-font-size-xs);
  color: var(--sal-text-muted);
  text-align: center;
}
</style>
