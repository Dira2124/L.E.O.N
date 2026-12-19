import { useEffect, useRef, useState } from 'react'

type Stage = 'darkness' | 'gathering' | 'presence' | 'alignment' | 'identity' | 'approach' | 'burst' | 'desktop' | 'complete'

const beats: { stage: Stage; duration: number }[] = [
  { stage: 'darkness', duration: 500 },
  { stage: 'gathering', duration: 1500 },
  { stage: 'presence', duration: 1500 },
  { stage: 'alignment', duration: 1100 },
  { stage: 'identity', duration: 1900 },
  { stage: 'approach', duration: 1000 },
  { stage: 'burst', duration: 550 },
  { stage: 'desktop', duration: 1700 },
  { stage: 'complete', duration: 450 },
]

interface Props { onComplete: () => void }

export function LeonIntro({ onComplete }: Props) {
  const [stage, setStage] = useState<Stage>('darkness')
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    let frame = 0
    let width = 0
    let height = 0
    let particles: { x: number; y: number; radius: number; speed: number; angle: number; orbit: number; alpha: number }[] = []
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.8)
      width = window.innerWidth; height = window.innerHeight
      canvas.width = Math.floor(width * ratio); canvas.height = Math.floor(height * ratio)
      canvas.style.width = `${width}px`; canvas.style.height = `${height}px`
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      particles = Array.from({ length: Math.min(170, Math.floor(width * height / 8500)) }, () => ({
        x: Math.random() * width, y: Math.random() * height, radius: Math.random() * 1.5 + .25,
        speed: Math.random() * .22 + .035, angle: Math.random() * Math.PI * 2,
        orbit: Math.random() * Math.min(width, height) * .42 + 20, alpha: Math.random() * .65 + .12,
      }))
    }
    resize(); window.addEventListener('resize', resize)
    const draw = () => {
      context.clearRect(0, 0, width, height)
      const gathering = ['gathering', 'presence', 'alignment', 'identity'].includes(stage)
      const centerX = width / 2, centerY = height / 2
      particles.forEach(p => {
        p.angle += p.speed * .006
        if (gathering) {
          const targetX = centerX + Math.cos(p.angle) * p.orbit * .42
          const targetY = centerY + Math.sin(p.angle) * p.orbit * .25
          p.x += (targetX - p.x) * .0018; p.y += (targetY - p.y) * .0018
        } else {
          p.x += Math.cos(p.angle) * p.speed * .22
          p.y += Math.sin(p.angle) * p.speed * .22
        }
        if (p.x < -5) p.x = width + 5; if (p.x > width + 5) p.x = -5
        if (p.y < -5) p.y = height + 5; if (p.y > height + 5) p.y = -5
        context.beginPath(); context.fillStyle = `rgba(226,226,220,${p.alpha})`
        context.arc(p.x, p.y, p.radius, 0, Math.PI * 2); context.fill()
      })
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize) }
  }, [stage])

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { onComplete(); return }
    let index = 0
    let timeout = 0
    const advance = () => {
      index += 1
      const next = beats[index]
      if (!next) { onComplete(); return }
      setStage(next.stage)
      timeout = window.setTimeout(advance, next.duration)
    }
    timeout = window.setTimeout(advance, beats[0].duration)
    return () => window.clearTimeout(timeout)
  }, [onComplete])

  const skip = () => { sessionStorage.setItem('leon-intro-seen-v2', '1'); onComplete() }
  const background = stage === 'desktop' || stage === 'complete' ? '/leon/desktop-home.svg'
    : stage === 'burst' || stage === 'approach' ? '/leon/transformation.svg'
    : stage === 'identity' ? '/leon/leon-reveal.svg' : '/leon/opening-screen.svg'

  return (
    <div className={`leon-cinematic leon-stage-${stage}`} role="dialog" aria-label="LEON cinematic introduction">
      <div className="leon-cinematic-art" style={{ backgroundImage: `url("${background}")` }} />
      <div className="leon-cinematic-vignette" />
      <canvas ref={canvasRef} className="leon-particle-canvas" aria-hidden="true" />
      {(stage === 'presence' || stage === 'alignment') && <div className="leon-presence-caption">A new intelligence takes form</div>}
      {(stage === 'identity' || stage === 'approach') && (
        <div className="leon-identity-lockup">
          <div className="leon-wordmark">L.E.O.N</div>
          <div className="leon-expansion">
            <span>Learning</span><span>Engine for</span><span>Organization and</span><span>Navigation</span>
          </div>
        </div>
      )}
      {stage === 'burst' && <div className="leon-starburst" aria-hidden="true" />}
      {(stage === 'desktop' || stage === 'complete') && (
        <div className="leon-desktop-caption"><span>LEON</span><small>YOUR SPACE. IN ORBIT.</small></div>
      )}
      <div className="leon-intro-progress"><span>{stage === 'complete' ? 'READY' : 'LEON / INITIALIZING'}</span><span className="leon-progress-line"><i /></span></div>
      <button type="button" className="intro-skip" onClick={skip}>SKIP INTRO</button>
    </div>
  )
}
