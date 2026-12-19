import { useCallback, useEffect, useRef, useState } from 'react'

interface Props { onComplete: () => void }

export function LeonIntro({ onComplete }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playbackBlocked, setPlaybackBlocked] = useState(false)

  const startPlayback = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    setPlaybackBlocked(false)
    void video.play().catch(() => setPlaybackBlocked(true))
  }, [])

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onComplete()
      return
    }
    startPlayback()
  }, [onComplete, startPlayback])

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
        onLoadedData={startPlayback}
        onCanPlay={startPlayback}
        onEnded={onComplete}
        onError={() => setPlaybackBlocked(true)}
        aria-label="LEON cinematic opening"
      />
      <div className="leon-intro-identity" aria-label="LEON — Learning Engine for Organization and Navigation">
        <span>LEON</span>
        <small>LEARNING ENGINE FOR ORGANIZATION AND NAVIGATION</small>
      </div>
      {playbackBlocked && (
        <button type="button" className="leon-intro-play" onClick={startPlayback}>PLAY INTRO</button>
      )}
      <button type="button" className="intro-skip" onClick={onComplete}>SKIP</button>
    </div>
  )
}
