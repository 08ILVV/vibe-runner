/**
 * Home.tsx — the page that hosts the game canvas.
 * React only owns the canvas + the empty overlay container; the game drives
 * its HUD imperatively (src/game/hud.ts) so gameplay never triggers re-renders.
 */

import { useEffect, useRef } from 'react'
import { startGame, stopGame } from '@/game/boot'

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    startGame(canvas)
    return () => stopGame()
  }, [])

  return (
    <div id="game-root">
      <canvas id="game-canvas" ref={canvasRef} />
      <div id="ui-overlay" />
    </div>
  )
}
