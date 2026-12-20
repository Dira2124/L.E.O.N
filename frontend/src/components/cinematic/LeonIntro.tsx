import { useEffect, useRef, useState } from 'react'

interface Props { onComplete: () => void }

type Particle = {
  radius: number
  angle: number
  arm: number
  spread: number
  size: number
  alpha: number
  hue: number
  depth: number
}

export function LeonIntro({ onComplete }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [showTitle, setShowTitle] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d', { alpha: false })
    if (!canvas || !context) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      onComplete()
      return
    }

    let frame = 0
    let raf = 0
    let width = 0
    let height = 0
    let dpr = 1
    const started = performance.now()
    const random = (seed: number) => {
      const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
      return x - Math.floor(x)
    }

    const particles: Particle[] = Array.from({ length: 6200 }, (_, i) => {
      const arm = Math.floor(random(i + 3) * 3)
      const radius = Math.pow(random(i + 17), .72)
      return {
        radius,
        angle: arm * Math.PI * 2 / 3 + radius * 8.4 + (random(i + 31) - .5) * .62,
        arm,
        spread: (random(i + 47) - .5) * (.08 + radius * .22),
        size: .35 + random(i + 61) * (radius < .18 ? 1.7 : 1.05),
        alpha: .12 + random(i + 79) * .68,
        hue: random(i + 97),
        depth: (random(i + 113) - .5) * .22,
      }
    })

    const stars = Array.from({ length: 260 }, (_, i) => ({
      x: random(i + 1001), y: random(i + 1301),
      r: .35 + random(i + 1601) * 1.25,
      phase: random(i + 1901) * Math.PI * 2,
      speed: .45 + random(i + 2201) * 1.2,
      warm: random(i + 2501) > .88,
    }))

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = width + 'px'
      canvas.style.height = height + 'px'
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    const draw = (now: number) => {
      const elapsed = (now - started) / 1000
      const progress = Math.min(1, elapsed / 10.5)
      const ease = 1 - Math.pow(1 - progress, 3)
      const cx = width * .5
      const cy = height * .49
      const scale = Math.min(width / 1150, height / 760) * (0.82 + ease * .2)
      const rotation = elapsed * .035

      context.fillStyle = '#030712'
      context.fillRect(0, 0, width, height)

      // Deep-space haze: broad, low-contrast layers rather than hard graphic shapes.
      const haze = (x: number, y: number, radius: number, color: string) => {
        const g = context.createRadialGradient(x, y, 0, x, y, radius)
        g.addColorStop(0, color)
        g.addColorStop(1, 'rgba(3,7,18,0)')
        context.fillStyle = g
        context.fillRect(x - radius, y - radius, radius * 2, radius * 2)
      }
      haze(cx - width * .2, cy - height * .12, width * .7, 'rgba(22,65,125,.22)')
      haze(cx + width * .23, cy + height * .16, width * .58, 'rgba(27,73,136,.17)')
      haze(cx, cy, Math.max(width, height) * .62, 'rgba(8,24,48,.22)')

      // Distant stars with subtle independent scintillation.
      stars.forEach((star, i) => {
        const twinkle = .35 + .65 * (0.5 + .5 * Math.sin(elapsed * star.speed + star.phase))
        const x = star.x * width
        const y = star.y * height
        context.globalAlpha = twinkle * (star.warm ? .68 : .82)
        context.fillStyle = star.warm ? '#e7d4ad' : '#d7e8ff'
        context.beginPath()
        context.arc(x, y, star.r * (star.r > 1.1 ? 1.12 : 1), 0, Math.PI * 2)
        context.fill()
        if (star.r > 1.25 && twinkle > .82) {
          context.globalAlpha = twinkle * .22
          context.fillRect(x - 4, y - .35, 8, .7)
          context.fillRect(x - .35, y - 4, .7, 8)
        }
      })
      context.globalAlpha = 1

      context.save()
      context.translate(cx, cy)
      context.rotate(rotation)
      context.scale(scale, scale * .43)

      // Diffuse outer halo and a softly flattened galactic disk.
      const halo = context.createRadialGradient(0, 0, 8, 0, 0, 420)
      halo.addColorStop(0, 'rgba(210,229,255,.34)')
      halo.addColorStop(.12, 'rgba(82,139,205,.22)')
      halo.addColorStop(.48, 'rgba(39,91,157,.11)')
      halo.addColorStop(1, 'rgba(9,24,48,0)')
      context.fillStyle = halo
      context.beginPath()
      context.arc(0, 0, 420, 0, Math.PI * 2)
      context.fill()

      // Thousands of stars and dust grains form three swept spiral arms.
      particles.forEach((p, i) => {
        const r = 18 + p.radius * 350
        const a = p.angle + p.spread + rotation * (1.1 - p.radius * .65)
        const x = Math.cos(a) * r
        const y = Math.sin(a) * r + p.depth * r
        const inner = p.radius < .2
        const color = p.hue > .82 ? '226,207,170' : p.hue > .48 ? '175,207,244' : '115,169,225'
        context.globalAlpha = p.alpha * (inner ? .72 : .54) * (1 - p.radius * .38)
        context.fillStyle = `rgba(${color},${context.globalAlpha})`
        context.beginPath()
        context.arc(x, y, p.size * (inner ? 1.25 : 1), 0, Math.PI * 2)
        context.fill()
      })
      context.globalAlpha = 1

      // Fine luminous streams trace the arms, softened with multiple passes.
      for (let arm = 0; arm < 3; arm++) {
        for (let pass = 0; pass < 3; pass++) {
          context.beginPath()
          for (let j = 0; j <= 150; j++) {
            const t = j / 150
            const radius = 34 + t * 320
            const angle = arm * Math.PI * 2 / 3 + t * 8.4
            const x = Math.cos(angle) * radius
            const y = Math.sin(angle) * radius
            if (j === 0) context.moveTo(x, y)
            else context.lineTo(x, y)
          }
          context.strokeStyle = pass === 0 ? 'rgba(157,198,241,.12)' : pass === 1 ? 'rgba(104,157,215,.08)' : 'rgba(232,219,190,.045)'
          context.lineWidth = pass === 0 ? 17 : pass === 1 ? 34 : 56
          context.lineCap = 'round'
          context.stroke()
        }
      }
      context.restore()

      // Bright, compact nucleus with restrained bloom.
      const coreRadius = Math.min(width, height) * (.045 + ease * .009)
      const core = context.createRadialGradient(cx, cy, 0, cx, cy, coreRadius * 4.6)
      core.addColorStop(0, 'rgba(255,250,236,.98)')
      core.addColorStop(.08, 'rgba(222,235,255,.92)')
      core.addColorStop(.25, 'rgba(143,190,240,.4)')
      core.addColorStop(1, 'rgba(75,133,200,0)')
      context.fillStyle = core
      context.beginPath()
      context.arc(cx, cy, coreRadius * 4.6, 0, Math.PI * 2)
      context.fill()

      // A subtle cinematic lens streak, not a hard outlined ring.
      context.save()
      context.translate(cx, cy)
      context.scale(1, .16)
      const streak = context.createLinearGradient(-width * .35, 0, width * .35, 0)
      streak.addColorStop(0, 'rgba(120,174,231,0)')
      streak.addColorStop(.5, 'rgba(235,241,255,.42)')
      streak.addColorStop(1, 'rgba(120,174,231,0)')
      context.fillStyle = streak
      context.fillRect(-width * .35, -1, width * .7, 2)
      context.restore()

      if (elapsed < 10.5) raf = requestAnimationFrame(draw)
    }

    raf = requestAnimationFrame(draw)
    const titleTimer = window.setTimeout(() => setShowTitle(true), 7900)
    const finishTimer = window.setTimeout(onComplete, 10500)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(titleTimer)
      window.clearTimeout(finishTimer)
      window.removeEventListener('resize', resize)
    }
  }, [onComplete])

  return (
    <div className="leon-cinematic leon-pro-cinema" role="dialog" aria-label="LEON cinematic opening">
      <canvas ref={canvasRef} className="leon-pro-canvas" aria-hidden="true" />
      <div className={`leon-pro-wordmark${showTitle ? ' is-visible' : ''}`} aria-label="LEON">LEON</div>
      <button type="button" className="intro-skip" onClick={onComplete}>SKIP</button>
    </div>
  )
}
