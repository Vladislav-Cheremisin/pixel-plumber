import { create } from 'zustand'
import {
  LEVELS,
  TIME_LIMIT,
  createLevelState,
  interactTileAt,
  rotateTileAt,
  tick,
  type GameState,
} from '../game/logic'

interface Store {
  game: GameState
  levelIndex: number
  rotate: (x: number, y: number, steps?: number) => void
  interact: (x: number, y: number, steps?: number) => void
  advance: (dt: number) => void
  reset: () => void
  nextLevel: () => void
  restart: () => void
}

function start(index: number): GameState {
  const level = LEVELS[Math.min(index, LEVELS.length - 1)]
  return createLevelState(level, TIME_LIMIT)
}

export const useGame = create<Store>((set, get) => ({
  game: start(0),
  levelIndex: 0,
  rotate: (x, y, steps = 1) => set({ game: rotateTileAt(get().game, x, y, steps) }),
  interact: (x, y, steps = 1) =>
    set({ game: interactTileAt(get().game, x, y, steps) }),
  advance: (dt) => set({ game: tick(get().game, dt) }),
  reset: () => set({ game: start(get().levelIndex) }),
  nextLevel: () => {
    const next = Math.min(get().levelIndex + 1, LEVELS.length - 1)
    set({ levelIndex: next, game: start(next) })
  },
  restart: () => set({ levelIndex: 0, game: start(0) }),
}))
