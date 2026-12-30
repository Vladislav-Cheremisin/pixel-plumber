import { useRef } from 'react'
import { connections, computeFlow, type Tile } from '../game/logic'
import { useGame } from '../store/gameStore'

const COLORS: Record<string, string> = {
  empty: '#1c1a24',
  source: '#2a4a6b',
  drain: '#3a2a5a',
  straight: '#3b3450',
  elbow: '#3b3450',
}

export function PipeCell({
  tile,
  wet,
  leaking,
  isSource,
  isDrain,
}: {
  tile: Tile
  wet: boolean
  leaking: boolean
  isSource: boolean
  isDrain: boolean
}) {
  const cx = 50
  const cy = 50
  const dirs = connections(tile)
  const fill = COLORS[tile.kind] ?? '#1c1a24'
  const pipeColor = wet ? (leaking ? '#ff5555' : '#4ab8ff') : '#8b8fa3'

  return (
    <svg viewBox="0 0 100 100" className="tile-svg" aria-hidden="true">
      <rect x="2" y="2" width="96" height="96" rx="8" fill={fill} stroke="#0d0c12" strokeWidth="3" />
      {dirs.length > 0 && (
        <g>
          {dirs.map((d) => {
            let ex = cx
            let ey = cy
            if (d === 'N') ey = 0
            if (d === 'S') ey = 100
            if (d === 'E') ex = 100
            if (d === 'W') ex = 0
            return (
              <line
                key={d}
                x1={cx}
                y1={cy}
                x2={ex}
                y2={ey}
                stroke={pipeColor}
                strokeWidth="26"
                strokeLinecap="butt"
              />
            )
          })}
          <circle cx={cx} cy={cy} r="15" fill={pipeColor} />
        </g>
      )}
      {isSource && (
        <g>
          <circle cx="50" cy="62" r="10" fill="#4ab8ff" />
          <rect x="40" y="34" width="20" height="8" rx="2" fill="#c9d1e8" />
        </g>
      )}
      {isDrain && (
        <g>
          <rect x="34" y="34" width="32" height="32" rx="4" fill="#0d0c12" stroke="#8b8fa3" strokeWidth="4" />
          <circle cx="50" cy="50" r="6" fill="#1c1a24" />
        </g>
      )}
    </svg>
  )
}

export function Board() {
  const game = useGame((s) => s.game)
  const rotate = useGame((s) => s.rotate)
  const { level, tiles, status } = game
  const flow = computeFlow(game)
  const active = status === 'playing'
  const startRef = useRef<{ x: number; y: number; cell: number; handled: boolean } | null>(null)

  return (
    <div
      className="board"
      style={{
        gridTemplateColumns: `repeat(${level.cols}, 1fr)`,
        aspectRatio: `${level.cols} / ${level.rows}`,
      }}
      onPointerDown={(e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]')
        if (!el) return
        startRef.current = {
          x: e.clientX,
          y: e.clientY,
          cell: Number(el.dataset.cell),
          handled: false,
        }
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerUp={(e) => {
        const start = startRef.current
        startRef.current = null
        if (!start || !active) return
        const dx = e.clientX - start.x
        const dy = e.clientY - start.y
        const x = start.cell % level.cols
        const y = Math.floor(start.cell / level.cols)
        if (Math.hypot(dx, dy) < 24) {
          rotate(x, y)
          return
        }
        const cw =
          (dx > 0 && Math.abs(dx) > Math.abs(dy)) || (dy > 0 && Math.abs(dy) >= Math.abs(dx))
        const rotations = cw ? 1 : 3
        for (let i = 0; i < rotations; i++) rotate(x, y)
      }}
      onPointerCancel={() => {
        startRef.current = null
      }}
    >
      {tiles.map((tile, i) => {
        const x = i % level.cols
        const y = Math.floor(i / level.cols)
        const isSource = x === level.source.x && y === level.source.y
        const isDrain = x === level.drain.x && y === level.drain.y
        const leaking = flow.leakedAt.includes(i)
        return (
          <button
            key={i}
            type="button"
            data-cell={i}
            className={
              'cell' +
              (fileHasPipe(tile) ? ' rotatable' : '') +
              (tile.rot === 0 ? '' : ` r${tile.rot}`)
            }
            aria-label={`cell ${x},${y}`}
            data-wet={flow.wet[i] ? '1' : '0'}
          >
            <PipeCell
              tile={tile}
              wet={flow.wet[i]}
              leaking={leaking}
              isSource={isSource}
              isDrain={isDrain}
            />
          </button>
        )
      })}
      {level.plumber && (
        <div
          className={'plumber' + (status === 'lost' ? ' flooded' : '')}
          style={{
            left: `${(level.plumber.x / level.cols) * 100}%`,
            top: `${(level.plumber.y / level.rows) * 100}%`,
            width: `${100 / level.cols}%`,
            height: `${100 / level.rows}%`,
          }}
        >
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="34" r="18" fill="#ffd166" />
            <rect x="34" y="20" width="32" height="12" rx="4" fill="#2a4a6b" />
            <rect x="34" y="54" width="32" height="34" rx="8" fill="#e07a5f" />
          </svg>
        </div>
      )}
    </div>
  )
}

function fileHasPipe(tile: Tile): boolean {
  return (tile.kind === 'straight' || tile.kind === 'elbow') && !tile.fixed
}
