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
        <div className="leon-galaxy-arm leon-galaxy-arm-one" />
        <div className="leon-galaxy-arm leon-galaxy-arm-two" />
        <div className="leon-human-form">
          <svg viewBox="0 0 420 700" role="presentation">
            <defs>
              <linearGradient id="leonSilhouette" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fff8e9" stopOpacity=".94" />
                <stop offset=".34" stopColor="#b9d8fa" stopOpacity=".78" />
                <stop offset=".72" stopColor="#648fc4" stopOpacity=".48" />
                <stop offset="1" stopColor="#294c7b" stopOpacity=".16" />
              </linearGradient>
              <radialGradient id="leonHeartLight">
                <stop offset="0" stopColor="#fff" stopOpacity=".95" />
                <stop offset=".28" stopColor="#d6eaff" stopOpacity=".55" />
                <stop offset="1" stopColor="#8eb9ec" stopOpacity="0" />
              </radialGradient>
              <filter id="leonSilhouetteGlow" x="-80%" y="-50%" width="260%" height="200%">
                <feGaussianBlur stdDeviation="13" />
              </filter>
            </defs>
            <g className="leon-figure-aura" fill="none" stroke="#9fc9f4" opacity=".23" filter="url(#leonSilhouetteGlow)" strokeWidth="19">
              <path d="M210 135 C153 147 130 198 137 260 C143 319 169 352 184 380 C166 444 158 532 151 640 M210 135 C267 147 290 198 283 260 C277 319 251 352 236 380 C254 444 262 532 269 640" />
            </g>
            <g fill="url(#leonSilhouette)" stroke="#d7e9ff" strokeOpacity=".56" strokeWidth="1.8">
              <ellipse cx="210" cy="88" rx="30" ry="38" />
              <path d="M180 127 C157 137 139 160 133 190 L112 278 C107 300 112 319 125 323 C137 326 144 312 149 294 L166 232 C167 272 174 319 190 352 C177 389 163 435 158 487 L145 641 C144 655 153 663 164 660 C173 658 176 650 178 638 L204 475 C206 461 214 461 216 475 L242 638 C244 650 247 658 256 660 C267 663 276 655 275 641 L262 487 C257 435 243 389 230 352 C246 319 253 272 254 232 L271 294 C276 312 283 326 295 323 C308 319 313 300 308 278 L287 190 C281 160 263 137 240 127 C231 123 221 120 210 120 C199 120 189 123 180 127Z" />
            </g>
            <path d="M210 129 C194 188 191 263 210 350 C229 263 226 188 210 129Z" fill="url(#leonHeartLight)" opacity=".72" />
            <circle cx="210" cy="355" r="37" fill="url(#leonHeartLight)" />
            <g fill="none" strokeLinecap="round">
              <path d="M177 144 C103 178 72 250 44 329 M243 144 C317 178 348 250 376 329" stroke="#b8d7fb" strokeWidth="2" opacity=".45" />
              <path d="M167 166 C115 220 105 297 123 358 M253 166 C305 220 315 297 297 358" stroke="#d5e8ff" strokeWidth="1.4" opacity=".35" />
              <path d="M190 366 C137 431 108 512 93 604 M230 366 C283 431 312 512 327 604" stroke="#8db8e9" strokeWidth="1.7" opacity=".5" />
              <path d="M210 126 C190 226 190 292 210 353 C230 292 230 226 210 126" stroke="#fff4df" strokeWidth="1.3" opacity=".62" />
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
