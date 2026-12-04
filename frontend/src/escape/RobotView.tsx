import { useEffect, useRef, useState } from 'react'
import { hasWebGL } from '../bodyhealth/anatomy'
import type { RobotScene, SceneMode } from './RobotScene'
import { Robot2D } from './Robot2D'

type Props = { solved: number; mode: SceneMode; attacks: number }

// The robot on its platform: three.js when the device can, the SVG version otherwise
// (no WebGL, or the 3D chunk failed to load).
export function RobotView({ solved, mode, attacks }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<RobotScene | null>(null)
  const [webgl] = useState(hasWebGL)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!webgl || !host.current) return
    const el = host.current
    let alive = true
    import('./RobotScene').then(
      ({ RobotScene }) => {
        if (!alive) return
        try {
          scene.current = new RobotScene(el)
          setReady(true)
        } catch {
          setFailed(true)
        }
      },
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
      scene.current?.dispose()
      scene.current = null
    }
  }, [webgl])

  useEffect(() => {
    scene.current?.sync(solved, mode)
  }, [solved, mode, ready])

  useEffect(() => {
    if (attacks) scene.current?.attack()
  }, [attacks])

  if (!webgl || failed) return <Robot2D solved={solved} won={mode === 'won'} />
  return <div className="esc-3d" ref={host} data-ready={ready} />
}
