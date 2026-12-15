import { playCue } from '@/services/audioService'
import { useGameStore } from '@/stores/gameStore'
import type { ActionResult, VictoryPhase } from '@/types/game'

export function useVictory() {
  const store = useGameStore()

  // Announced here rather than from a phase watcher, so a restored result stays silent
  function declareVictory(outcome: VictoryPhase): ActionResult {
    const result = store.declareVictory(outcome)
    if (result.ok) void playCue(outcome)
    return result
  }

  return { declareVictory }
}
