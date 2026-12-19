import { useEffect, useRef } from 'react'

interface Props { onComplete: () => void }

export function LeonIntro({ onComplete }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onComplete()
      return
    }

    const video = videoRef.current
    if (!video) return
    const playPromise = video.play()
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Keep the intro available with its skip control if autoplay is blocked.
      })
    }
  }, [onComplete])

  return (
    <div className="leon-cinematic leon-cinematic-video-shell" role="dialog" aria-label="LEON cinematic introduction">
      <video
        ref={videoRef}
        className="leon-cinematic-video"
        src="/leon/leon-intro.mp4"
        autoPlay
        muted
        playsInline
        preload="auto"
        onEnded={onComplete}
        aria-label="LEON cinematic opening"
      />
      <button type="button" className="intro-skip" onClick={onComplete}>SKIP</button>
    </div>
  )
}
