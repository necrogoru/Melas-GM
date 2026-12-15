<script setup lang="ts">
import { computed } from 'vue'
import VillagerSprite from '@/components/village/VillagerSprite.vue'
import { useLocale } from '@/composables/game/useLocale'
import type { GamePhase, Player } from '@/types/game'

export interface MiniatureVillageProps {
  players: Player[]
  phase: GamePhase
}

type SkyMood = 'twilight' | 'dawn' | 'day' | 'night'

const PHASE_SKY_MAP: Record<GamePhase, SkyMood> = {
  lobby: 'twilight',
  gathering: 'twilight',
  dawn: 'dawn',
  day: 'day',
  'night-witches': 'night',
  'night-constable': 'night',
  'night-confession': 'night',
  reveal: 'day',
  'victory-villagers': 'day',
  'victory-witches': 'night'
}

const SKY_BANDS: Record<SkyMood, readonly string[]> = {
  twilight: ['#151a28', '#222233', '#332934', '#241e18'],
  dawn: ['#262338', '#683933', '#b37130', '#2b2018'],
  day: ['#465b6c', '#637988', '#83959f', '#362f28'],
  night: ['#0a0d15', '#101522', '#171c29', '#191512']
}

const STARS: ReadonlyArray<{ x: number; y: number; fill: string }> = [
  { x: 38, y: 14, fill: '#f5efe6' },
  { x: 74, y: 24, fill: '#d8cfb8' },
  { x: 112, y: 12, fill: '#f5efe6' },
  { x: 196, y: 18, fill: '#f2cf99' },
  { x: 238, y: 11, fill: '#f5efe6' },
  { x: 282, y: 22, fill: '#d8cfb8' }
]

const COMPACT_THRESHOLD = 6

const props = defineProps<MiniatureVillageProps>()
const { messages } = useLocale()

const skyMood = computed<SkyMood>(() => PHASE_SKY_MAP[props.phase])
const isLitScene = computed(() => skyMood.value === 'night' || skyMood.value === 'twilight')
const skyBands = computed(() => SKY_BANDS[skyMood.value])
const spriteSize = computed(() => (props.players.length > COMPACT_THRESHOLD ? 'sm' : 'md'))

function spriteDelay(index: number): string {
  return `${String((index % 5) * 0.35)}s`
}
</script>

<template>
  <section
    :class="[
      'miniature-village',
      `miniature-village--${skyMood}`,
      { 'is-lit': isLitScene }
    ]"
    :data-sky="skyMood"
    :aria-label="messages.village.sceneLabel">
    <div class="miniature-village__street">
      <svg
        class="miniature-village__backdrop"
        viewBox="0 0 320 160"
        preserveAspectRatio="none"
        shape-rendering="crispEdges"
        aria-hidden="true">
        <rect
          width="320"
          height="40"
          :fill="skyBands[0]" />

        <rect
          y="40"
          width="320"
          height="40"
          :fill="skyBands[1]" />

        <rect
          y="80"
          width="320"
          height="40"
          :fill="skyBands[2]" />

        <rect
          y="120"
          width="320"
          height="40"
          :fill="skyBands[3]" />

        <g class="miniature-village__celestial">
          <rect
            v-for="(star, index) in STARS"
            :key="index"
            :x="star.x"
            :y="star.y"
            width="1"
            height="1"
            :fill="star.fill" />

          <path
            d="M262 14h7v2h-5v5h5v2h-7z"
            fill="#f2cf99" />
        </g>

        <path
          d="M0 116h320v44H0z"
          fill="#2b211b" />

        <path
          d="M0 140h320v20H0z"
          fill="#33271f" />

        <g
          data-village-landmark="house"
          transform="translate(16 63)">
          <path
            d="M3 32h48v43H3z"
            fill="#504033"
            stroke="#2d241e"
            stroke-width="4" />

          <path
            d="M0 31L27 8l27 23v5H0z"
            fill="#30241e" />

          <path
            d="M39 11h5v12h-5z"
            fill="#443329" />

          <path
            d="M9 42h8v9H9zm30 0h8v9h-8z"
            class="miniature-village__window" />

          <path
            d="M23 51h9v24h-9z"
            fill="#241b17" />
        </g>

        <g
          data-village-landmark="church-steeple"
          transform="translate(127 34)">
          <path
            d="M31 2h3v13h-3zM27 6h11v3H27z"
            fill="#cbb999" />

          <path
            d="M20 32h25v25H20z"
            fill="#a99a83"
            stroke="#392d26"
            stroke-width="3" />

          <path
            d="M18 32L32 12l15 20z"
            fill="#30241e" />

          <path
            d="M5 64h55v46H5z"
            fill="#9a8b76"
            stroke="#3b3028"
            stroke-width="4" />

          <path
            d="M1 62l31-25 32 25v5H1z"
            fill="#392a22" />

          <path
            d="M12 74h8v11h-8zm33 0h8v11h-8z"
            class="miniature-village__window" />

          <path
            d="M27 85h11v25H27z"
            fill="#30231c" />

          <path
            d="M29 39h7v9h-7z"
            class="miniature-village__window" />
        </g>

        <g
          data-village-landmark="house"
          transform="translate(250 63)">
          <path
            d="M3 32h48v43H3z"
            fill="#49382e"
            stroke="#2d241e"
            stroke-width="4" />

          <path
            d="M0 31L27 8l27 23v5H0z"
            fill="#30241e" />

          <path
            d="M9 42h8v9H9zm30 0h8v9h-8z"
            class="miniature-village__window" />

          <path
            d="M23 51h9v24h-9z"
            fill="#241b17" />
        </g>

        <g
          data-village-landmark="lantern"
          transform="translate(92 117)">
          <path
            d="M3 4h2v20H3z"
            fill="#26211c" />

          <path
            d="M0 0h8v8H0z"
            class="miniature-village__window" />
        </g>

        <g
          data-village-landmark="lantern"
          transform="translate(220 117)">
          <path
            d="M3 4h2v20H3z"
            fill="#26211c" />

          <path
            d="M0 0h8v8H0z"
            class="miniature-village__window" />
        </g>
      </svg>

      <ul
        v-if="players.length > 0"
        class="miniature-village__villagers">
        <li
          v-for="(player, index) in players"
          :key="player.id"
          class="miniature-village__slot">
          <VillagerSprite
            :character-id="player.characterId"
            :player-name="player.name"
            :alive="player.alive"
            :size="spriteSize"
            :animation-delay="spriteDelay(index)" />
        </li>
      </ul>

      <p
        v-else
        class="miniature-village__empty">
        {{ messages.village.emptySquare }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.miniature-village {
  border-radius: var(--sal-radius-pixel);
  border: var(--sal-border-width-step) solid var(--sal-border-hud);
  overflow: hidden;
  background-color: var(--sal-surface-panel);
  box-shadow: var(--sal-shadow-bevel), var(--sal-shadow-pixel-md);
}

.miniature-village__street {
  position: relative;
  min-height: 280px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 160px var(--sal-space-4) var(--sal-space-4);
  overflow: hidden;
  background-color: #33271f;
}

.miniature-village__backdrop {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 280px;
}

.miniature-village__celestial {
  opacity: 0;
  transition: opacity 500ms ease;
}

.miniature-village.is-lit .miniature-village__celestial {
  opacity: 1;
}

.miniature-village__window {
  fill: var(--sal-surface-elevated);
  transition: fill 450ms ease;
}

.miniature-village.is-lit .miniature-village__window,
.miniature-village--dawn .miniature-village__window {
  fill: var(--sal-accent-primary-hover);
}

.miniature-village__villagers {
  position: relative;
  z-index: 1;
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: flex-end;
  gap: var(--sal-space-3);
}

.miniature-village__slot {
  display: flex;
  justify-content: center;
}

.miniature-village__empty {
  position: relative;
  margin: 0;
  padding: var(--sal-space-4) 0;
  text-align: center;
  color: var(--sal-text-secondary);
  font-size: var(--sal-font-size-sm);
}
</style>
