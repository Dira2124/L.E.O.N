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

// Stable positions keep the starfield varied without relying on image assets.
const stars = Array.from({ length: 118 }, (_, i) => ({
  left: (i * 47.37 + (i % 7) * 11.8) % 100,
  top: (i * 31.73 + (i % 11) * 8.4) % 100,
  size: i % 19 === 0 ? 3.1 : i % 7 === 0 ? 2.1 : i % 3 === 0 ? 1.45 : 0.85,
  delay: -((i * 1.73) % 8),
  duration: 2.8 + ((i * 1.19) % 5.5),
  warm: i % 9 === 0,
}))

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
        <div className="leon-twinkle-field">
          {stars.map((star, i) => (
            <i key={i} className={star.warm ? 'leon-twinkle is-warm' : 'leon-twinkle'} style={{
              left: `${star.left}%`, top: `${star.top}%`,
              width: star.size, height: star.size,
              animationDelay: `${star.delay}s`, animationDuration: `${star.duration}s`,
            }} />
          ))}
        </div>
        <div className="leon-spiral-galaxy" aria-hidden="true">
          <svg viewBox="0 0 900 620" role="presentation">
            <defs>
              <radialGradient id="leonGalaxyNucleus">
                <stop offset="0" stopColor="#fff8e8" stopOpacity="1" />
                <stop offset=".12" stopColor="#e8d8b4" stopOpacity=".95" />
                <stop offset=".32" stopColor="#8fb7e6" stopOpacity=".5" />
                <stop offset="1" stopColor="#5c8bc7" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="leonGalaxyDust" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#d9eaff" stopOpacity="0" />
                <stop offset=".45" stopColor="#8eb9ed" stopOpacity=".58" />
                <stop offset=".78" stopColor="#d9c49a" stopOpacity=".36" />
                <stop offset="1" stopColor="#d9eaff" stopOpacity="0" />
              </linearGradient>
              <filter id="leonGalaxyBlur"><feGaussianBlur stdDeviation="18" /></filter>
            </defs>
            <ellipse cx="450" cy="310" rx="340" ry="112" fill="#578ac8" opacity=".12" filter="url(#leonGalaxyBlur)" />
            <g className="leon-galaxy-rotation" fill="none" stroke="url(#leonGalaxyDust)" strokeLinecap="round">
              <path d="M450 310 C510 278 590 278 650 310 C730 353 706 423 630 445 C520 477 390 432 340 355 C285 270 360 170 475 151 C625 126 785 226 800 340" strokeWidth="31" opacity=".32"/>
              <path d="M450 310 C390 342 310 342 250 310 C170 267 194 197 270 175 C380 143 510 188 560 265 C615 350 540 450 425 469 C275 493 115 393 100 279" strokeWidth="25" opacity=".3"/>
              <path d="M450 310 C520 250 620 245 700 290 C770 330 765 390 700 425" strokeWidth="8" opacity=".7"/>
              <path d="M450 310 C380 370 280 375 200 330 C130 290 135 230 200 195" strokeWidth="7" opacity=".64"/>
              <path d="M450 310 C485 270 540 260 585 280 C635 302 632 350 590 373 C525 409 430 382 400 325 C365 258 420 207 490 205" strokeWidth="3" opacity=".85"/>
            </g>
            <circle cx="450" cy="310" r="92" fill="url(#leonGalaxyNucleus)" />
            <circle cx="450" cy="310" r="9" fill="#fff9ed" opacity=".95" />
            <g fill="#dceaff">
              <circle cx="190" cy="226" r="2.2"/><circle cx="245" cy="390" r="1.5"/><circle cx="325" cy="178" r="2"/>
              <circle cx="625" cy="190" r="1.8"/><circle cx="710" cy="340" r="2.3"/><circle cx="565" cy="448" r="1.7"/>
              <circle cx="360" cy="450" r="1.2"/><circle cx="755" cy="250" r="1.4"/><circle cx="275" cy="280" r="1.3"/>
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
      <button type="button" className="intro-skip" onClick={onComplete}>SKIP</button>
    </div>
  )
}
