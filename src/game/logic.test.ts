import { describe, expect, it } from 'vitest'
import {
  FLOW_SPEED,
  LEVELS,
  TIME_LIMIT,
  computeFlow,
  connections,
  branchPaths,
  createLevelState,
  flowProgress,
  flowTravel,
  interactTileAt,
  isValveOpen,
  isWin,
  pipePath,
  rotateTileAt,
  swipeSteps,
  tick,
  toggleValveAt,
  wetAt,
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

describe('swipe mapping', () => {
  it('maps drag direction to quarter turns', () => {
    expect(swipeSteps(40, 5)).toBe(1)
    expect(swipeSteps(5, 40)).toBe(1)
    expect(swipeSteps(-40, 0)).toBe(3)
    expect(swipeSteps(0, -40)).toBe(3)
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
      const valveIds = start.tiles
        .map((t, i) => (t.kind === 'valve' ? i : -1))
        .filter((i) => i >= 0)
      let solved = false
      const total = 4 ** rotatable.length
      for (let vm = 0; vm < 1 << valveIds.length && !solved; vm++) {
        for (let mask = 0; mask < total && !solved; mask++) {
          let state: ReturnType<typeof createLevelState> = {
            ...start,
            openValves: { ...start.openValves },
          }
          valveIds.forEach((i, j) => {
            state.openValves[i] = Boolean((vm >> j) & 1)
          })
          state = { ...state, moves: state.moves + 1 }
          rotatable.forEach((i, j) => {
            const x = i % level.cols
            const y = Math.floor(i / level.cols)
            state = forceRot(
              state,
              x,
              y,
              (start.tiles[i].rot + ((mask >> (2 * j)) & 3)) % 4,
            )
          })
          solved = isWin(state, computeFlow(state))
        }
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

  it('rotates by swipe steps', () => {
    let state = createLevelState(LEVELS[0], TIME_LIMIT)
    const before = state.tiles[3].rot
    state = rotateTileAt(state, 0, 1, 3)
    expect(state.tiles[3].rot).toBe((before + 3) % 4)
    expect(state.moves).toBe(1)
    expect(rotateTileAt(state, 0, 1, 4).tiles[3].rot).toBe(state.tiles[3].rot)
  })

  it('has a 5x5 level', () => {
    const level = LEVELS.find((l) => l.cols === 5 && l.rows === 5)
    expect(level).toBeDefined()
    expect(createLevelState(level!, TIME_LIMIT).tiles).toHaveLength(25)
  })

  it('does not rotate fixed tiles', () => {
    const state = createLevelState(LEVELS[0], TIME_LIMIT)
    const next = rotateTileAt(state, 0, 0)
    expect(next).toBe(state)
  })
})

describe('water flow animation', () => {
  function solvedLevel0() {
    let state = createLevelState(LEVELS[0], TIME_LIMIT)
    state = forceRot(state, 0, 1, 0)
    state = forceRot(state, 1, 1, 1)
    state = forceRot(state, 2, 1, 2)
    return state
  }

  it('tracks water distance from the source', () => {
    const flow = computeFlow(solvedLevel0())
    expect(flow.drainDistance).toBe(4)
    expect(flow.distance[0]).toBe(0)
    expect(flow.distance[8]).toBe(4)
  })

  it('fills cells progressively along the path', () => {
    const state = solvedLevel0()
    const flow = computeFlow(state)
    expect(wetAt(state, flow, 3)).toBe(false)
    const later = { ...state, startedAt: 1 / FLOW_SPEED }
    expect(wetAt(later, flow, 3)).toBe(true)
    expect(wetAt(later, flow, 8)).toBe(false)
  })

  it('reports flow progress from 0 to 1', () => {
    const state = solvedLevel0()
    const flow = computeFlow(state)
    expect(flowTravel(state, flow)).toBeGreaterThan(0)
    expect(flowProgress(state, flow)).toBe(0)
    const half = { ...state, startedAt: flowTravel(state, flow) / 2 }
    expect(flowProgress(half, flow)).toBeCloseTo(0.5)
    const done = { ...state, startedAt: flowTravel(state, flow) * 2 }
    expect(flowProgress(done, flow)).toBe(1)
  })

  it('wins once the water reaches the drain', () => {
    const state = solvedLevel0()
    expect(computeFlow(state).reachedDrain).toBe(true)
    expect(isWin(state, computeFlow(state))).toBe(true)
    expect(tick(state, 0.016).status).toBe('won')
  })

  it('shows no water before the pipe is solved', () => {
    const state = createLevelState(LEVELS[0], TIME_LIMIT)
    const flow = computeFlow(state)
    expect(flow.reachedDrain).toBe(false)
    expect(flowProgress(state, flow)).toBe(0)
  })

  it('builds pipe paths for straights and elbows', () => {
    expect(pipePath({ kind: 'straight', rot: 0, fixed: false })).toBe('M50 0L50 100')
    expect(pipePath({ kind: 'elbow', rot: 0, fixed: false })).toBe('M50 0Q50 50 100 50')
    expect(pipePath({ kind: 'empty', rot: 0, fixed: true })).toBe('')
  })
})

describe('valves and branches', () => {
  function level5() {
    const level = LEVELS.find((l) => l.id === 5)!
    return createLevelState(level, TIME_LIMIT)
  }

  it('blocks water while a valve is closed', () => {
    const state = level5()
    const valve = state.tiles.findIndex((t) => t.kind === 'valve')
    expect(isValveOpen(state, valve)).toBe(false)
    expect(computeFlow(state).reachedDrain).toBe(false)
    expect(computeFlow(state).wet.filter(Boolean).length).toBe(3)
    const opened = toggleValveAt(state, valve % state.level.cols, Math.floor(valve / state.level.cols))
    expect(isValveOpen(opened, valve)).toBe(true)
    expect(opened.moves).toBe(1)
  })

  it('water only passes an open valve', () => {
    const state = level5()
    const valve = state.tiles.findIndex((t) => t.kind === 'valve')
    const x = valve % state.level.cols
    const y = Math.floor(valve / state.level.cols)
    const open = toggleValveAt(state, x, y)
    const closedFlow = computeFlow(state)
    const openFlow = computeFlow(open)
    expect(closedFlow.wet[valve]).toBe(true)
    expect(openFlow.wet[valve]).toBe(true)
    expect(closedFlow.wet.filter(Boolean).length).toBe(3)
    const closedAgain = toggleValveAt(open, x, y)
    expect(isValveOpen(closedAgain, valve)).toBe(false)
  })

  it('tee connects three directions', () => {
    expect(connections({ kind: 'tee', rot: 0, fixed: false })).toEqual(['N', 'E', 'S'])
    expect(connections({ kind: 'tee', rot: 1, fixed: false })).toEqual(['E', 'S', 'W'])
    expect(branchPaths({ kind: 'tee', rot: 0, fixed: false })).toHaveLength(2)
  })

  it('interact toggles valves instead of rotating them', () => {
    const state = level5()
    const valve = state.tiles.findIndex((t) => t.kind === 'valve')
    const x = valve % state.level.cols
    const y = Math.floor(valve / state.level.cols)
    const toggled = interactTileAt(state, x, y)
    expect(toggled.tiles[valve].rot).toBe(state.tiles[valve].rot)
    expect(isValveOpen(toggled, valve)).toBe(true)
  })
})
