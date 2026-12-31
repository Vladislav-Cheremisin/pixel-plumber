export type Dir = 'N' | 'E' | 'S' | 'W'
export type TileKind = 'source' | 'drain' | 'straight' | 'elbow' | 'empty'
export type Status = 'playing' | 'won' | 'lost'

export interface Tile {
  kind: TileKind
  rot: number
  fixed: boolean
}

export interface LevelDef {
  id: number
  name: string
  cols: number
  rows: number
  source: { x: number; y: number }
  drain: { x: number; y: number }
  plumber: { x: number; y: number }
  tiles: Record<string, Tile>
}

export interface GameState {
  level: LevelDef
  tiles: Tile[]
  status: Status
  timeLeft: number
  leaks: number
  moves: number
  startedAt: number
}

export const SOURCE_ROT: Record<Dir, number> = { N: 2, E: 3, S: 0, W: 1 }

export function baseDirs(kind: TileKind): Dir[] {
  switch (kind) {
    case 'straight':
      return ['N', 'S']
    case 'elbow':
      return ['N', 'E']
    case 'source':
    case 'drain':
      return ['S']
    default:
      return []
  }
}

const DIRS: Dir[] = ['N', 'E', 'S', 'W']
const DELTA: Record<Dir, [number, number]> = {
  N: [0, -1],
  E: [1, 0],
  S: [0, 1],
  W: [-1, 0],
}
const OPPOSITE: Record<Dir, Dir> = { N: 'S', E: 'W', S: 'N', W: 'E' }
const INDEX: Record<Dir, number> = { N: 0, E: 1, S: 2, W: 3 }

export function rotateDirs(dirs: Dir[], rot: number): Dir[] {
  return dirs.map((d) => DIRS[(INDEX[d] + rot) % 4])
}

export function connections(tile: Tile): Dir[] {
  if (tile.kind === 'source' || tile.kind === 'drain') {
    return DIRS.filter((d) => SOURCE_ROT[d] === tile.rot)
  }
  return rotateDirs(baseDirs(tile.kind), tile.rot)
}

export function idx(level: Pick<LevelDef, 'cols'>, x: number, y: number): number {
  return y * level.cols + x
}

export function hasConnection(tile: Tile, dir: Dir): boolean {
  return connections(tile).includes(dir)
}

export function createLevelState(level: LevelDef, timeLimit: number): GameState {
  const tiles: Tile[] = []
  for (let y = 0; y < level.rows; y++) {
    for (let x = 0; x < level.cols; x++) {
      const t = level.tiles[`${x},${y}`]
      tiles.push(t ? { ...t } : { kind: 'empty', rot: 0, fixed: true })
    }
  }
  return {
    level,
    tiles,
    status: 'playing',
    timeLeft: timeLimit,
    leaks: 0,
    moves: 0,
    startedAt: 0,
  }
}

export function canRotate(tile: Tile): boolean {
  return !tile.fixed && (tile.kind === 'straight' || tile.kind === 'elbow')
}

export function rotateTileAt(
  state: GameState,
  x: number,
  y: number,
  steps = 1,
): GameState {
  if (state.status !== 'playing') return state
  const i = idx(state.level, x, y)
  const tile = state.tiles[i]
  if (!tile || !canRotate(tile)) return state
  const delta = ((steps % 4) + 4) % 4
  if (delta === 0) return state
  const tiles = state.tiles.slice()
  tiles[i] = { ...tile, rot: (tile.rot + delta) % 4 }
  return { ...state, tiles, moves: state.moves + 1 }
}

/** Turns a swipe drag (dx, dy) into whole quarter-turns: right/down = 1, left/up = 3. */
export function swipeSteps(dx: number, dy: number): number {
  const cw =
    (dx > 0 && Math.abs(dx) > Math.abs(dy)) ||
    (dy > 0 && Math.abs(dy) >= Math.abs(dx))
  return cw ? 1 : 3
}

export interface FlowResult {
  wet: boolean[]
  reachedDrain: boolean
  leaks: number
  leakedAt: number[]
}

export function computeFlow(state: GameState): FlowResult {
  const { level, tiles } = state
  const wet = new Array<boolean>(tiles.length).fill(false)
  const leakedAt: number[] = []
  const start = idx(level, level.source.x, level.source.y)
  const queue: number[] = [start]
  wet[start] = true
  let leaks = 0
  let reachedDrain = false

  while (queue.length) {
    const cur = queue.shift()!
    const cx = cur % level.cols
    const cy = Math.floor(cur / level.cols)
    const tile = tiles[cur]
    if (tile.kind === 'drain') {
      reachedDrain = true
      continue
    }
    let matched = 0
    for (const d of connections(tile)) {
      const [dx, dy] = DELTA[d]
      const nx = cx + dx
      const ny = cy + dy
      const inside = nx >= 0 && ny >= 0 && nx < level.cols && ny < level.rows
      const ni = idx(level, nx, ny)
      const other = inside ? tiles[ni] : undefined
      if (other && hasConnection(other, OPPOSITE[d])) {
        matched++
        if (!wet[ni]) {
          wet[ni] = true
          queue.push(ni)
        }
      } else {
        leaks++
        leakedAt.push(cur)
      }
    }
    if (tile.kind === 'source' && matched === 0) {
      leaks++
      leakedAt.push(cur)
    }
  }
  return { wet, reachedDrain, leaks, leakedAt }
}

export function floodOnPlumber(flow: FlowResult, state: GameState): boolean {
  if (state.status !== 'playing') return false
  if (flow.leaks === 0) return false
  const p = idx(state.level, state.level.plumber.x, state.level.plumber.y)
  return flow.leakedAt.includes(p)
}

export function isWin(state: GameState, flow = computeFlow(state)): boolean {
  return state.status === 'playing' && flow.reachedDrain && flow.leaks === 0
}

export function leakRate(state: GameState, flow = computeFlow(state)): number {
  return flow.wet.some(Boolean) ? flow.leaks : 0
}

export function tick(state: GameState, dt: number): GameState {
  if (state.status !== 'playing') return state
  const flow = computeFlow(state)
  if (isWin(state, flow) && state.moves > 0) return { ...state, status: 'won' }
  const timeLeft = Math.max(0, state.timeLeft - dt)
  const next = { ...state, timeLeft }
  if (timeLeft <= 0) return { ...next, status: 'lost' }
  if (floodOnPlumber(flow, next)) {
    return { ...next, status: 'lost' }
  }
  return next
}

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: 'Протечка',
    cols: 3,
    rows: 3,
    source: { x: 0, y: 0 },
    drain: { x: 2, y: 2 },
    plumber: { x: 1, y: 2 },
    tiles: {
      '0,0': { kind: 'source', rot: SOURCE_ROT.S, fixed: true },
      '0,1': { kind: 'elbow', rot: 1, fixed: false },
      '1,1': { kind: 'straight', rot: 1, fixed: false },
      '2,1': { kind: 'elbow', rot: 2, fixed: false },
      '2,2': { kind: 'drain', rot: SOURCE_ROT.N, fixed: true },
    },
  },
  {
    id: 2,
    name: 'Колено',
    cols: 4,
    rows: 4,
    source: { x: 0, y: 0 },
    drain: { x: 3, y: 3 },
    plumber: { x: 1, y: 3 },
    tiles: {
      '0,0': { kind: 'source', rot: SOURCE_ROT.S, fixed: true },
      '0,1': { kind: 'elbow', rot: 2, fixed: false },
      '1,1': { kind: 'straight', rot: 1, fixed: false },
      '2,1': { kind: 'elbow', rot: 1, fixed: false },
      '2,2': { kind: 'straight', rot: 0, fixed: false },
      '2,3': { kind: 'elbow', rot: 3, fixed: false },
      '3,3': { kind: 'drain', rot: SOURCE_ROT.W, fixed: true },
    },
  },
  {
    id: 3,
    name: 'Лабиринт',
    cols: 5,
    rows: 4,
    source: { x: 0, y: 0 },
    drain: { x: 4, y: 3 },
    plumber: { x: 2, y: 3 },
    tiles: {
      '0,0': { kind: 'source', rot: SOURCE_ROT.S, fixed: true },
      '0,1': { kind: 'elbow', rot: 0, fixed: false },
      '1,1': { kind: 'straight', rot: 1, fixed: false },
      '2,1': { kind: 'elbow', rot: 1, fixed: false },
      '2,2': { kind: 'straight', rot: 0, fixed: false },
      '2,3': { kind: 'elbow', rot: 3, fixed: false },
      '3,3': { kind: 'straight', rot: 1, fixed: false },
      '4,3': { kind: 'drain', rot: SOURCE_ROT.W, fixed: true },
    },
  },
  {
    id: 4,
    name: 'Разводка',
    cols: 5,
    rows: 5,
    source: { x: 0, y: 0 },
    drain: { x: 4, y: 4 },
    plumber: { x: 2, y: 4 },
    tiles: {
      '0,0': { kind: 'source', rot: SOURCE_ROT.S, fixed: true },
      '0,1': { kind: 'straight', rot: 0, fixed: false },
      '0,2': { kind: 'elbow', rot: 0, fixed: false },
      '1,2': { kind: 'straight', rot: 1, fixed: false },
      '2,2': { kind: 'elbow', rot: 1, fixed: false },
      '2,3': { kind: 'straight', rot: 0, fixed: false },
      '2,4': { kind: 'elbow', rot: 3, fixed: false },
      '3,4': { kind: 'straight', rot: 1, fixed: false },
      '4,4': { kind: 'drain', rot: SOURCE_ROT.W, fixed: true },
    },
  },
]

export const TIME_LIMIT = 60
