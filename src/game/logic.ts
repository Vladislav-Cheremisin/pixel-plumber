export type Dir = 'N' | 'E' | 'S' | 'W'
export type TileKind =
  | 'source'
  | 'drain'
  | 'straight'
  | 'elbow'
  | 'tee'
  | 'valve'
  | 'empty'
export type Status = 'playing' | 'won' | 'lost'

export interface Tile {
  kind: TileKind
  rot: number
  fixed: boolean
  /** Valves start open or closed. */
  initialOpen?: boolean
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
  /** Per-tile valve open state (true = water may pass). */
  openValves: Record<number, boolean>
}

export const SOURCE_ROT: Record<Dir, number> = { N: 2, E: 3, S: 0, W: 1 }

export function baseDirs(kind: TileKind): Dir[] {
  switch (kind) {
    case 'straight':
      return ['N', 'S']
    case 'elbow':
      return ['N', 'E']
    case 'tee':
      return ['N', 'E', 'S']
    case 'valve':
      return ['N', 'S']
    case 'source':
    case 'drain':
      return ['S']
    default:
      return []
  }
}

const DIRS: Dir[] = ['N', 'E', 'S', 'W']
const DIR_DELTA: Record<Dir, [number, number]> = {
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

const EDGE: Record<Dir, [number, number]> = {
  N: [50, 0],
  E: [100, 50],
  S: [50, 100],
  W: [0, 50],
}

export function edgeOf(dir: Dir): [number, number] {
  return EDGE[dir]
}

/** SVG path of the pipe channel inside a 100x100 cell. */
export function pipePath(tile: Tile): string {
  const dirs = connections(tile).slice(0, 2)
  if (dirs.length === 0) return ''
  const [a, b] = dirs
  const [ax, ay] = EDGE[a]
  if (!b) return `M50 50L${ax} ${ay}`
  const [bx, by] = EDGE[b]
  if (tile.kind === 'straight' || tile.kind === 'valve') {
    return `M${ax} ${ay}L${bx} ${by}`
  }
  return `M${ax} ${ay}Q50 50 ${bx} ${by}`
}

/** SVG path of every branch of a tile, including the extra arm of a tee. */
export function branchPaths(tile: Tile): string[] {
  const dirs = connections(tile)
  if (dirs.length === 0) return []
  if (dirs.length === 1) {
    const [ax, ay] = EDGE[dirs[0]]
    return [`M50 50L${ax} ${ay}`]
  }
  const [a, b] = dirs
  const [ax, ay] = EDGE[a]
  const [bx, by] = EDGE[b]
  if (tile.kind === 'straight' || tile.kind === 'valve') {
    return [`M${ax} ${ay}L${bx} ${by}`]
  }
  const paths = [`M${ax} ${ay}Q50 50 ${bx} ${by}`]
  for (const d of dirs.slice(2)) {
    const [dx, dy] = EDGE[d]
    paths.push(`M50 50L${dx} ${dy}`)
  }
  return paths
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
    openValves: initialValveMap(level, tiles),
  }
}

function initialValveMap(level: LevelDef, tiles: Tile[]): Record<number, boolean> {
  const openValves: Record<number, boolean> = {}
  for (let y = 0; y < level.rows; y++) {
    for (let x = 0; x < level.cols; x++) {
      const i = idx(level, x, y)
      if (tiles[i]?.kind === 'valve') {
        openValves[i] = tiles[i].initialOpen !== false
      }
    }
  }
  return openValves
}

export function canRotate(tile: Tile): boolean {
  return (
    !tile.fixed &&
    (tile.kind === 'straight' ||
      tile.kind === 'elbow' ||
      tile.kind === 'tee' ||
      tile.kind === 'valve')
  )
}

export function isValveOpen(state: GameState, i: number): boolean {
  return state.openValves[i] !== false
}

export function toggleValveAt(state: GameState, x: number, y: number): GameState {
  if (state.status !== 'playing') return state
  const i = idx(state.level, x, y)
  const tile = state.tiles[i]
  if (!tile || tile.kind !== 'valve') return state
  const openValves = { ...state.openValves, [i]: !isValveOpen(state, i) }
  return { ...state, openValves, moves: state.moves + 1 }
}

/** Rotates when the tile can turn, otherwise flips a valve. */
export function interactTileAt(
  state: GameState,
  x: number,
  y: number,
  steps = 1,
): GameState {
  const i = idx(state.level, x, y)
  const tile = state.tiles[i]
  if (tile && tile.kind === 'valve') return toggleValveAt(state, x, y)
  return rotateTileAt(state, x, y, steps)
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
  /** Water travel distance (in tiles) from the source to each wet cell. */
  distance: number[]
  /** Distance at which the water reaches the drain, or Infinity if it never does. */
  drainDistance: number
}

export function computeFlow(state: GameState): FlowResult {
  const { level, tiles } = state
  const wet = new Array<boolean>(tiles.length).fill(false)
  const distance = new Array<number>(tiles.length).fill(Infinity)
  const leakedAt: number[] = []
  const start = idx(level, level.source.x, level.source.y)
  const queue: number[] = [start]
  wet[start] = true
  distance[start] = 0
  let leaks = 0
  let reachedDrain = false
  let drainDistance = Infinity

  while (queue.length) {
    const cur = queue.shift()!
    const cx = cur % level.cols
    const cy = Math.floor(cur / level.cols)
    const tile = tiles[cur]
    if (tile.kind === 'drain') {
      reachedDrain = true
      drainDistance = Math.min(drainDistance, distance[cur])
      continue
    }
    if (tile.kind === 'valve' && !isValveOpen(state, cur)) continue
    const dirs = connections(tile)
    let matched = 0
    for (const d of dirs) {
      const [dx, dy] = DIR_DELTA[d]
      const nx = cx + dx
      const ny = cy + dy
      const inside = nx >= 0 && ny >= 0 && nx < level.cols && ny < level.rows
      const ni = idx(level, nx, ny)
      const other = inside ? tiles[ni] : undefined
      if (other && hasConnection(other, OPPOSITE[d])) {
        matched++
        if (!wet[ni]) {
          wet[ni] = true
          distance[ni] = distance[cur] + 1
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
  return { wet, reachedDrain, leaks, leakedAt, distance, drainDistance }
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

export const FLOW_SPEED = 1

export function flowTravel(state: GameState, flow = computeFlow(state)): number {
  return state.moves > 0 && isWin(state, flow)
    ? Math.max(flow.drainDistance, 1) / FLOW_SPEED
    : 0
}

/** Seconds the water needs to travel the whole solved path. */
export function flowDuration(state: GameState, flow = computeFlow(state)): number {
  return flowTravel(state, flow)
}

/** 0..1 animation progress of the water front along the solved path. */
export function flowProgress(state: GameState, flow = computeFlow(state)): number {
  const travel = flowTravel(state, flow)
  if (travel <= 0) return 0
  return Math.min(1, state.startedAt / travel)
}

export function wetAt(state: GameState, flow: FlowResult, i: number): boolean {
  if (!flow.wet[i]) return false
  if (flow.distance[i] === Infinity) return false
  return flow.distance[i] <= state.startedAt * FLOW_SPEED
}

export function tick(state: GameState, dt: number): GameState {
  if (state.status !== 'playing') return state
  const flow = computeFlow(state)
  const timeLeft = Math.max(0, state.timeLeft - dt)
  const startedAt = state.startedAt + dt
  const next = { ...state, timeLeft, startedAt }
  if (timeLeft <= 0) return { ...next, status: 'lost' }
  if (floodOnPlumber(flow, next)) return { ...next, status: 'lost' }
  if (isWin(state, flow) && state.moves > 0) return { ...next, status: 'won' }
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
  {
    id: 5,
    name: 'Вентиль и тройник',
    cols: 4,
    rows: 4,
    source: { x: 0, y: 0 },
    drain: { x: 3, y: 3 },
    plumber: { x: 0, y: 3 },
    tiles: {
      '0,0': { kind: 'source', rot: SOURCE_ROT.S, fixed: true },
      '0,1': { kind: 'straight', rot: 0, fixed: false },
      '0,2': { kind: 'valve', rot: 0, fixed: true, initialOpen: false },
      '0,3': { kind: 'elbow', rot: 1, fixed: false },
      '1,3': { kind: 'tee', rot: 3, fixed: false },
      '2,3': { kind: 'tee', rot: 3, fixed: false },
      '3,3': { kind: 'drain', rot: SOURCE_ROT.W, fixed: true },
      '1,2': { kind: 'elbow', rot: 1, fixed: false },
      '2,2': { kind: 'elbow', rot: 2, fixed: false },
    },
  },
]

export const TIME_LIMIT = 60
