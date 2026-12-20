import { useEffect, useState } from 'react'

interface Props { onComplete: () => void }

const scenes = [
  { src: '/leon/opening-screen.svg', alt: 'The LEON celestial opening', className: 'opening' },
  { src: '/leon/leon-reveal.svg', alt: 'The LEON identity reveal', className: 'reveal' },
  { src: '/leon/transformation.svg', alt: 'The transformation into LEON', className: 'transformation' },
  { src: '/leon/desktop-home.svg', alt: 'The LEON workspace', className: 'workspace' },
]

const sceneDuration = 3500

export function LeonIntro({ onComplete }: Props) {
  const [scene, setScene] = useState(0)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onComplete()
      return
    }

    const timer = window.setTimeout(() => {
      if (scene === scenes.length - 1) onComplete()
      else setScene(current => current + 1)
    }, sceneDuration)

    return () => window.clearTimeout(timer)
  }, [scene, onComplete])

  return (
    <div className={`leon-cinematic leon-cinematic-recreated leon-cinematic-stage-${scene}`} role="dialog" aria-label="LEON cinematic opening">
      <div className="leon-cinematic-scenes" aria-hidden="true">
        {scenes.map((item, index) => (
          <img
            key={item.src}
            className={`leon-cinematic-scene leon-cinematic-scene-${item.className}${scene === index ? ' is-active' : ''}`}
            src={item.src}
            alt=""
            draggable={false}
            fetchPriority={index === 0 ? 'high' : 'auto'}
          />
        ))}
      </div>
      <div className="leon-cinematic-stars" aria-hidden="true" />
      <div className="leon-cinematic-shade" aria-hidden="true" />
      <div className="leon-cinematic-wordmark" aria-hidden="true">
        <span>L.E.O.N</span>
        <small>LEARNING ENGINE FOR ORGANIZATION &amp; NAVIGATION</small>
      </div>
      <div className="leon-cinematic-progress" aria-hidden="true">
        <span>{String(scene + 1).padStart(2, '0')}</span>
        <i><b key={scene} /></i>
        <span>04</span>
      </div>
      <button type="button" className="intro-skip" onClick={onComplete}>SKIP</button>
    </div>
  )
}
