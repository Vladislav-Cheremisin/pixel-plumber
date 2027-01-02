import { describe, expect, it, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import App from '../App'
import { useGame } from '../store/gameStore'

beforeEach(() => {
  useGame.getState().restart()
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
})

describe('App', () => {
  it('renders board and hud', () => {
    render(<App />)
    expect(screen.getByText(/Уровень/)).toBeTruthy()
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0)
  })

  it('rotates tile on click', () => {
    render(<App />)
    const before = useGame.getState().game.tiles[3].rot
    fireEvent.pointerDown(screen.getByLabelText('cell 0,1'), { clientX: 10, clientY: 10, pointerId: 1 })
    fireEvent.pointerUp(screen.getByLabelText('cell 0,1'), { clientX: 10, clientY: 10, pointerId: 1 })
    expect(useGame.getState().game.tiles[3].rot).toBe((before + 1) % 4)
  })

  it('rotates tile on swipe', () => {
    render(<App />)
    const cell = screen.getByLabelText('cell 0,1')
    const before = useGame.getState().game.tiles[3].rot
    fireEvent.pointerDown(cell, { clientX: 100, clientY: 100, pointerId: 1 })
    fireEvent.pointerUp(cell, { clientX: 40, clientY: 100, pointerId: 1 })
    expect(useGame.getState().game.tiles[3].rot).toBe((before + 3) % 4)
  })

  it('toggles valve on tap without rotating it', () => {
    render(<App />)
    for (let i = 0; i < 4; i++) {
      act(() => {
        useGame.setState({
          game: { ...useGame.getState().game, status: 'won' },
        })
      })
      fireEvent.click(screen.getByText('Следующий уровень'))
    }
    const { game } = useGame.getState()
    const valve = game.tiles.findIndex((t) => t.kind === 'valve')
    const x = valve % game.level.cols
    const y = Math.floor(valve / game.level.cols)
    const cell = screen.getByLabelText(`cell ${x},${y}`)
    fireEvent.pointerDown(cell, { clientX: 10, clientY: 10, pointerId: 1 })
    fireEvent.pointerUp(cell, { clientX: 10, clientY: 10, pointerId: 1 })
    const next = useGame.getState().game
    expect(next.openValves[valve]).toBe(true)
    expect(next.tiles[valve].rot).toBe(0)
  })

  it('shows loss screen and restarts', () => {
    render(<App />)
    act(() => {
      useGame.setState({ game: { ...useGame.getState().game, status: 'lost' } })
    })
    expect(screen.getByText('Затоплено!')).toBeTruthy()
    fireEvent.click(screen.getByText('Начать заново'))
    expect(useGame.getState().game.status).toBe('playing')
  })
})
