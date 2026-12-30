import { describe, expect, it } from 'vitest'
import {
  LEVELS,
  TIME_LIMIT,
  computeFlow,
  connections,
  createLevelState,
  isWin,
  rotateTileAt,
  tick,
} from './logic'

function forceRot(
  state: ReturnType<typeof createLevelState>,
  x: number,
  y: number,
  rot: number,
) {
  const i = y * state.level.cols + x
  const tiles = state.tiles.slice()
  tiles[i] = { ...tiles[i], rot }
  return { ...state, tiles, moves: state.moves + 1 }
}

describe('pipe connections', () => {
  it('rotates straight and elbow', () => {
    expect(connections({ kind: 'straight', rot: 0, fixed: false })).toEqual(['N', 'S'])
    expect(connections({ kind: 'straight', rot: 1, fixed: false })).toEqual(['E', 'W'])
    expect(connections({ kind: 'elbow', rot: 1, fixed: false })).toEqual(['E', 'S'])
  })
})

describe('level flow', () => {
  it('is solvable by rotating rotatable tiles', () => {
    for (const level of LEVELS) {
      const start = createLevelState(level, TIME_LIMIT)
      const rotatable = start.tiles
        .map((t, i) => ({ t, i }))
        .filter(({ t }) => !t.fixed && t.kind !== 'empty')
        .map(({ i }) => i)
      let solved = false
      const total = 4 ** rotatable.length
      for (let mask = 0; mask < total && !solved; mask++) {
        let state = start
        rotatable.forEach((i, j) => {
          const x = i % level.cols
          const y = Math.floor(i / level.cols)
          state = forceRot(state, x, y, (start.tiles[i].rot + ((mask >> (2 * j)) & 3)) % 4)
        })
        solved = isWin(state, computeFlow(state))
      }
      expect(solved).toBe(true)
    }
  })

  it('detects leaks when pipe is misaligned', () => {
    const state = createLevelState(LEVELS[0], TIME_LIMIT)
    const flow = computeFlow(state)
    expect(flow.reachedDrain).toBe(false)
    expect(flow.leaks).toBeGreaterThan(0)
  })

  it('wins on tick once solved', () => {
    let state = createLevelState(LEVELS[0], TIME_LIMIT)
    state = forceRot(state, 0, 1, 0)
    state = forceRot(state, 1, 1, 1)
    state = forceRot(state, 2, 1, 2)
    expect(isWin(state, computeFlow(state))).toBe(true)
    expect(tick(state, 0.016).status).toBe('won')
  })

  it('loses when time runs out', () => {
    const state = createLevelState(LEVELS[0], 0.5)
    expect(tick(state, 1).status).toBe('lost')
  })

  it('does not rotate fixed tiles', () => {
    const state = createLevelState(LEVELS[0], TIME_LIMIT)
    const next = rotateTileAt(state, 0, 0)
    expect(next).toBe(state)
  })
})
