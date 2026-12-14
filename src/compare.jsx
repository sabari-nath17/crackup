// M7: Visual comparison components for implementation review
import React, { useState, useRef, useEffect, memo } from 'react'
import { Button } from '@ui-sdk/react/button'
import { ChevronLeft, ChevronRight, ZoomIn, Maximize2 } from 'lucide-react'

/** Side-by-side comparison of two images */
export const SideBySide = memo(({ original, revised, annotations = [], onAnnotationClick }) => {
  return (
    <div className="compare-side-by-side">
      <div className="compare-panel">
        <div className="compare-label">Original</div>
        <div className="compare-image-container">
          <img src={original} alt="Original" />
          {annotations.map((ann) => (
            <div
              key={ann.id}
              className="compare-annotation"
              style={{
                left: `${ann.region[0] * 100}%`,
                top: `${ann.region[1] * 100}%`,
                width: `${ann.region[2] * 100}%`,
                height: `${ann.region[3] * 100}%`,
              }}
              onClick={() => onAnnotationClick?.(ann)}
            />
          ))}
        </div>
      </div>
      <div className="compare-panel">
        <div className="compare-label">Revised</div>
        <div className="compare-image-container">
          <img src={revised} alt="Revised" />
          {annotations.map((ann) => (
            <div
              key={ann.id}
              className="compare-annotation"
              style={{
                left: `${ann.region[0] * 100}%`,
                top: `${ann.region[1] * 100}%`,
                width: `${ann.region[2] * 100}%`,
                height: `${ann.region[3] * 100}%`,
              }}
              onClick={() => onAnnotationClick?.(ann)}
            />
          ))}
        </div>
      </div>
    </div>
  )
})

/** Slider comparison with adjustable split position */
export const SliderCompare = memo(({ original, revised, annotations = [] }) => {
  const [position, setPosition] = useState(50)
  const containerRef = useRef(null)
  const isDragging = useRef(false)

  const handleMouseDown = () => {
    isDragging.current = true
  }

  const handleMouseUp = () => {
    isDragging.current = false
  }

  const handleMouseMove = (e) => {
    if (!isDragging.current || !containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const x = e.clientX - rect.left
    const newPosition = Math.max(0, Math.min(100, (x / rect.width) * 100))
    setPosition(newPosition)
  }

  useEffect(() => {
    document.addEventListener('mouseup', handleMouseUp)
    document.addEventListener('mousemove', handleMouseMove)
    return () => {
      document.removeEventListener('mouseup', handleMouseUp)
      document.removeEventListener('mousemove', handleMouseMove)
    }
  }, [])

  return (
    <div className="compare-slider" ref={containerRef}>
      <div className="compare-slider-container">
        <div className="compare-slider-original">
          <img src={original} alt="Original" />
          {annotations.map((ann) => (
            <div
              key={ann.id}
              className="compare-annotation"
              style={{
                left: `${ann.region[0] * 100}%`,
                top: `${ann.region[1] * 100}%`,
                width: `${ann.region[2] * 100}%`,
                height: `${ann.region[3] * 100}%`,
              }}
            />
          ))}
        </div>
        <div className="compare-slider-revised" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
          <img src={revised} alt="Revised" />
          {annotations.map((ann) => (
            <div
              key={ann.id}
              className="compare-annotation"
              style={{
                left: `${ann.region[0] * 100}%`,
                top: `${ann.region[1] * 100}%`,
                width: `${ann.region[2] * 100}%`,
                height: `${ann.region[3] * 100}%`,
              }}
            />
          ))}
        </div>
      </div>
      <div
        className="compare-slider-handle"
        style={{ left: `${position}%` }}
        onMouseDown={handleMouseDown}
      >
        <div className="compare-slider-line" />
        <div className="compare-slider-grip">
          <ChevronLeft size={16} />
          <ChevronRight size={16} />
        </div>
      </div>
    </div>
  )
})

/** Opacity overlay comparison */
export const OpacityOverlay = memo(({ original, revised, annotations = [] }) => {
  const [opacity, setOpacity] = useState(50)

  return (
    <div className="compare-opacity">
      <div className="compare-opacity-container">
        <div className="compare-opacity-base">
          <img src={original} alt="Original" />
          {annotations.map((ann) => (
            <div
              key={ann.id}
              className="compare-annotation"
              style={{
                left: `${ann.region[0] * 100}%`,
                top: `${ann.region[1] * 100}%`,
                width: `${ann.region[2] * 100}%`,
                height: `${ann.region[3] * 100}%`,
              }}
            />
          ))}
        </div>
        <div className="compare-opacity-overlay" style={{ opacity: opacity / 100 }}>
          <img src={revised} alt="Revised" />
        </div>
      </div>
      <div className="compare-opacity-controls">
        <input
          type="range"
          min="0"
          max="100"
          value={opacity}
          onChange={(e) => setOpacity(Number(e.target.value))}
          className="compare-opacity-slider"
        />
        <span className="compare-opacity-label">{opacity}%</span>
      </div>
    </div>
  )
})

/** Region zoom - focuses on a specific annotation region */
export const RegionZoom = memo(({ original, revised, region, onClose }) => {
  const [mode, setMode] = useState('side-by-side')

  if (!region) return null

  const [x, y, w, h] = region
  const style = {
    clipPath: `inset(${y * 100}% ${(1 - x - w) * 100}% ${(1 - y - h) * 100}% ${x * 100}%)`,
  }

  return (
    <div className="compare-region-zoom">
      <div className="compare-region-header">
        <div className="compare-region-title">Region Detail</div>
        <div className="compare-region-actions">
          <Button size="sm" variant="ghost" onClick={() => setMode('side-by-side')}>
            Side by Side
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMode('overlay')}>
            Overlay
          </Button>
          {onClose && (
            <Button size="sm" variant="ghost" onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      </div>
      <div className="compare-region-content">
        {mode === 'side-by-side' ? (
          <div className="compare-region-side-by-side">
            <div className="compare-region-panel">
              <div className="compare-region-image" style={style}>
                <img src={original} alt="Original region" />
              </div>
            </div>
            <div className="compare-region-panel">
              <div className="compare-region-image" style={style}>
                <img src={revised} alt="Revised region" />
              </div>
            </div>
          </div>
        ) : (
          <SliderCompare original={original} revised={revised} annotations={[]} />
        )}
      </div>
    </div>
  )
})

/** Timeline scrubber for navigating revision history */
export const TimelineScrubber = memo(({ revisions, currentIndex, onSelect }) => {
  if (!revisions || revisions.length === 0) return null

  return (
    <div className="compare-timeline">
      <div className="compare-timeline-label">Revision History</div>
      <div className="compare-timeline-track">
        {revisions.map((rev, i) => (
          <div
            key={rev.id}
            className={`compare-timeline-marker ${i === currentIndex ? 'active' : ''}`}
            onClick={() => onSelect(i)}
            title={`${rev.code}${rev.note ? `: ${rev.note}` : ''}`}
          >
            <div className="compare-timeline-dot" />
            <div className="compare-timeline-code">{rev.code}</div>
            {rev.note && <div className="compare-timeline-note">{rev.note}</div>}
          </div>
        ))}
      </div>
      <div className="compare-timeline-nav">
        <Button
          size="sm"
          variant="ghost"
          disabled={currentIndex <= 0}
          onClick={() => onSelect(currentIndex - 1)}
        >
          <ChevronLeft size={16} />
          Previous
        </Button>
        <span className="compare-timeline-current">
          {currentIndex + 1} of {revisions.length}
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={currentIndex >= revisions.length - 1}
          onClick={() => onSelect(currentIndex + 1)}
        >
          Next
          <ChevronRight size={16} />
        </Button>
      </div>
    </div>
  )
})
