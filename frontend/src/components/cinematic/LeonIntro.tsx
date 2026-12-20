import { useEffect, useState } from 'react'

interface Props { onComplete: () => void }

const scenes = [
  { name: 'void', duration: 4200, caption: '' },
  { name: 'galaxy', duration: 6500, caption: '' },
  { name: 'awakening', duration: 6500, caption: '' },
  { name: 'presence', duration: 6500, caption: '' },
  { name: 'identity', duration: 6500, caption: 'LEON' },
  { name: 'singularity', duration: 6500, caption: '' },
  { name: 'expansion', duration: 6500, caption: '' },
  { name: 'arrival', duration: 5000, caption: 'LEON' },
]

export function LeonIntro({ onComplete }: Props) {
  const [scene, setScene] = useState(0)
  const current = scenes[scene]

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onComplete()
      return
    }
    const timer = window.setTimeout(() => {
      if (scene === scenes.length - 1) onComplete()
      else setScene(value => value + 1)
    }, current.duration)
    return () => window.clearTimeout(timer)
  }, [scene, current.duration, onComplete])

  return (
    <div className={`leon-cinematic leon-code-cinema leon-scene-${current.name}`} role="dialog" aria-label="LEON cinematic opening">
      <div className="leon-cosmos" aria-hidden="true">
        <div className="leon-nebula leon-nebula-one" />
        <div className="leon-nebula leon-nebula-two" />
        <div className="leon-galaxy-core" />
        <div className="leon-starfield leon-starfield-far" />
        <div className="leon-starfield leon-starfield-near" />
        <div className="leon-galaxy-arm leon-galaxy-arm-one" />
        <div className="leon-galaxy-arm leon-galaxy-arm-two" />
        <div className="leon-human-form">
          <svg viewBox="0 0 320 620" role="presentation">
            <defs>
              <linearGradient id="leonBodyLight" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fff4d8" />
                <stop offset=".45" stopColor="#8eb8e8" />
                <stop offset="1" stopColor="#294d85" />
              </linearGradient>
              <filter id="leonBodyGlow"><feGaussianBlur stdDeviation="8" /></filter>
            </defs>
            <g fill="none" stroke="url(#leonBodyLight)" strokeLinecap="round">
              <circle cx="160" cy="76" r="34" strokeWidth="2.5" />
              <path d="M160 112 C130 130 119 157 116 201 L83 291 M160 112 C190 130 201 157 204 201 L237 291 M116 201 C125 248 135 280 160 306 C185 280 195 248 204 201 M160 306 L128 414 L112 574 M160 306 L192 414 L208 574" strokeWidth="4" />
              <path d="M160 120 C151 210 150 258 160 306 C170 258 169 210 160 120Z" strokeWidth="1.5" />
              <path d="M116 201 C83 215 62 245 34 275 M204 201 C237 215 258 245 286 275 M128 414 C105 442 86 492 70 550 M192 414 C215 442 234 492 250 550" strokeWidth="1.3" opacity=".7" />
            </g>
            <g fill="none" stroke="#c8dfff" strokeWidth="7" opacity=".25" filter="url(#leonBodyGlow)">
              <path d="M160 112 C119 157 119 248 160 306 C201 248 201 157 160 112Z" />
              <path d="M160 306 L112 574 M160 306 L208 574" />
            </g>
          </svg>
        </div>
        <div className="leon-orbit leon-orbit-a" />
        <div className="leon-orbit leon-orbit-b" />
        <div className="leon-orbit leon-orbit-c" />
        <div className="leon-sunburst" />
      </div>
      <div className="leon-cinema-vignette" aria-hidden="true" />
      {current.caption && <div className="leon-code-wordmark">{current.caption}</div>}
      {scene === 3 && <div className="leon-code-subtitle">A new way to find your direction</div>}
      {scene === 7 && <div className="leon-code-subtitle">LEARNING ENGINE FOR ORGANIZATION &amp; NAVIGATION</div>}
      <div className="leon-code-progress" aria-hidden="true"><span>{String(scene + 1).padStart(2, '0')}</span><i><b key={scene} style={{ animationDuration: `${current.duration}ms` }} /></i><span>08</span></div>
      <button type="button" className="intro-skip" onClick={onComplete}>SKIP</button>
    </div>
  )
}
