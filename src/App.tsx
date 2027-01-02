import { useEffect } from 'react'
import { LEVELS } from './game/logic'
import { useGame } from './store/gameStore'
import { Board } from './ui/Board'
import './App.css'

function App() {
  const game = useGame((s) => s.game)
  const levelIndex = useGame((s) => s.levelIndex)
  const advance = useGame((s) => s.advance)
  const restart = useGame((s) => s.restart)
  const nextLevel = useGame((s) => s.nextLevel)

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(0.25, (now - last) / 1000)
      last = now
      advance(dt)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [advance])

  const isLast = levelIndex >= LEVELS.length - 1

  return (
    <main className="game">
      <header className="hud">
        <div className="hud-item">
          <span className="hud-label">Уровень</span>
          <span className="hud-value">
            {levelIndex + 1}/{LEVELS.length}
          </span>
        </div>
        <div className="hud-item">
          <span className="hud-label">Время</span>
          <span className={'hud-value' + (game.timeLeft < 10 ? ' danger' : '')}>
            {Math.ceil(game.timeLeft)}
          </span>
        </div>
        <div className="hud-item">
          <span className="hud-label">Ходы</span>
          <span className="hud-value">{game.moves}</span>
        </div>
      </header>

      <div className="stage">
        <Board />
        {game.status !== 'playing' && (
          <div className={'overlay ' + game.status} role="dialog" aria-live="polite">
            {game.status === 'won' ? (
              <>
                <h2>Труба проложена!</h2>
                <p>Уровень {levelIndex + 1} пройден за {game.moves} ходов.</p>
                {isLast ? (
                  <button type="button" className="btn primary" onClick={restart}>
                    Играть снова
                  </button>
                ) : (
                  <button type="button" className="btn primary" onClick={nextLevel}>
                    Следующий уровень
                  </button>
                )}
              </>
            ) : (
              <>
                <h2>Затоплено!</h2>
                <p>Вода не дошла до слива вовремя.</p>
                <button type="button" className="btn primary" onClick={restart}>
                  Начать заново
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <section className="help">
        <p>
          Свайп по плитке (клик на ПК) — повернуть трубу. Тройник делит поток, а
          вентиль открывается касанием. Сведи кран к сливу без протечек.
        </p>
      </section>
    </main>
  )
}

export default App
