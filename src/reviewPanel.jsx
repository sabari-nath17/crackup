// M7: Implementation review panel for verifying AI-built changes
import React, { useState, useMemo, useRef, memo } from 'react'
import { Button } from '@ui-sdk/react/button'
import {
  Check,
  X,
  Upload,
  FileDown,
  ArrowUp,
  Clock,
  CheckCircle,
  AlertCircle,
  RotateCcw,
  Eye,
} from 'lucide-react'
import {
  getRevisionTimeline,
  getLatestRevision,
  getAnnotationVerifications,
  getEffectiveStatus,
  getUnresolvedAnnotations,
  getProtectedRegions,
  addRevision,
  addVerification,
} from './review.ts'
import { SideBySide, SliderCompare, OpacityOverlay, RegionZoom, TimelineScrubber } from './compare.jsx'
import { screenInfo } from './intent.ts'
import { promoteRule } from './intent.ts'
import { B } from './ui'

const statusIcons = {
  open: Clock,
  in_review: Eye,
  approved: CheckCircle,
  reopened: RotateCcw,
  needs_adjustment: AlertCircle,
}

const statusLabels = {
  open: 'Open',
  in_review: 'In Review',
  approved: 'Approved',
  reopened: 'Reopened',
  needs_adjustment: 'Needs Adjustment',
}

/** M7: Review panel for implementation verification */
export function ReviewPanel({ E: e, project, commit, intent }) {
  const [selectedScreen, setSelectedScreen] = useState(null)
  const [compareMode, setCompareMode] = useState('side-by-side')
  const [selectedRevisionIndex, setSelectedRevisionIndex] = useState(0)
  const [selectedAnnotation, setSelectedAnnotation] = useState(null)
  const [showRegionZoom, setShowRegionZoom] = useState(false)
  const fileInputRef = useRef(null)

  const frames = project.items.filter((o) => o.type === 'frame')

  // Get screens with revisions
  const screensWithRevisions = useMemo(() => {
    return frames
      .map((f) => {
        const timeline = getRevisionTimeline(intent, String(f.id))
        const info = screenInfo(intent, f)
        return {
          id: String(f.id),
          frame: f,
          info,
          timeline,
          hasRevisions: timeline.length > 0,
        }
      })
      .filter((s) => s.hasRevisions)
  }, [frames, intent])

  // Current screen data
  const currentScreen = useMemo(() => {
    if (!selectedScreen) return null
    const timeline = getRevisionTimeline(intent, selectedScreen)
    if (timeline.length === 0) return null

    const revision = timeline[selectedRevisionIndex] || timeline[timeline.length - 1]
    const frame = frames.find((f) => String(f.id) === selectedScreen)
    const annotations = intent.annotations.filter(
      (a) => a.screen === selectedScreen && !a.orphaned
    )
    const protectedRegions = getProtectedRegions(intent, selectedScreen)

    return {
      frame,
      timeline,
      revision,
      annotations,
      protectedRegions,
      info: screenInfo(intent, frame),
    }
  }, [selectedScreen, selectedRevisionIndex, frames, intent])

  // Handle add revision
  const handleAddRevision = async () => {
    if (!selectedScreen) return
    fileInputRef.current?.click()
  }

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    if (!file || !selectedScreen) return

    try {
      const reader = new FileReader()
      reader.onload = (event) => {
        try {
          const image = event.target.result
          commit((p) => {
            const [rev, next] = addRevision(p.intent, {
              screen: selectedScreen,
              image,
              note: `Revision from ${new Date().toLocaleString()}`,
            })
            return { ...p, intent: next }
          })
          // Select the newly added revision
          const newTimeline = getRevisionTimeline(intent, selectedScreen)
          setSelectedRevisionIndex(newTimeline.length)
        } catch (err) {
          alert(err.message || 'Failed to add revision')
        }
      }
      reader.readAsDataURL(file)
    } catch (err) {
      alert(err.message || 'Failed to read file')
    }

    // Reset input
    e.target.value = ''
  }

  // Handle verification
  const handleVerify = (annotationId, result, note = '') => {
    commit((p) => {
      if (!currentScreen?.revision) return p
      const [verif, next] = addVerification(p.intent, {
        annotation: annotationId,
        revision: currentScreen.revision.id,
        result,
        note,
      })
      return { ...p, intent: next }
    })
  }

  // Handle promote to memory
  const handlePromoteToMemory = (annotation) => {
    // For approved annotations, offer to create a rule
    if (!annotation) return
    const trait = annotation.affects[0] || 'layout'
    commit((p) => {
      const [rule, next] = promoteRule(
        p.intent,
        {
          level: 'project',
          target: '',
          category: 'component',
          key: `${annotation.code.toLowerCase()}.approved`,
          value: annotation.text.slice(0, 100),
          note: `Promoted from ${annotation.code}`,
          status: 'approved',
        }
      )
      return { ...p, intent: next }
    })
    alert(`Promoted ${annotation.code} to design memory`)
  }

  // Export unresolved
  const handleExportUnresolved = () => {
    const unresolved = getUnresolvedAnnotations(intent)
    if (unresolved.length === 0) {
      alert('No unresolved annotations')
      return
    }

    // This would trigger a compiler run with mode: 'revision'
    // For now, just show a count
    alert(`${unresolved.length} unresolved annotations ready for export`)
    e.openPanel('compile')
  }

  if (screensWithRevisions.length === 0) {
    return (
      <div className="panel review-panel">
        <div className="panel-title">
          <B>Implementation Review</B>
        </div>
        <div className="review-empty">
          <p>No revisions yet</p>
          <p className="review-empty-hint">
            Add a revision by selecting a screen and uploading an implementation screenshot
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="panel review-panel">
      <div className="panel-title">
        <B>Implementation Review</B>
      </div>

      {/* Screen selector */}
      <div className="review-section">
        <div className="review-section-title">Screens</div>
        <div className="review-screen-list">
          {screensWithRevisions.map((s) => (
            <Button
              key={s.id}
              className={`review-screen-item ${selectedScreen === s.id ? 'active' : ''}`}
              onClick={() => {
                setSelectedScreen(s.id)
                setSelectedRevisionIndex(s.timeline.length - 1)
              }}
            >
              <span>{s.info.code}</span>
              <span className="review-screen-name">{s.info.name || 'Untitled'}</span>
              <span className="review-screen-count">{s.timeline.length} revisions</span>
            </Button>
          ))}
        </div>
      </div>

      {currentScreen && (
        <>
          {/* Timeline */}
          <div className="review-section">
            <div className="review-section-title">
              Timeline
              <Button size="sm" onClick={handleAddRevision}>
                <Upload size={14} />
                Add Revision
              </Button>
            </div>
            <TimelineScrubber
              revisions={currentScreen.timeline}
              currentIndex={selectedRevisionIndex}
              onSelect={setSelectedRevisionIndex}
            />
          </div>

          {/* Comparison view */}
          <div className="review-section">
            <div className="review-section-title">
              <span>Compare</span>
              <div className="review-mode-selector">
                <Button
                  size="sm"
                  variant={compareMode === 'side-by-side' ? 'default' : 'ghost'}
                  onClick={() => setCompareMode('side-by-side')}
                >
                  Side by Side
                </Button>
                <Button
                  size="sm"
                  variant={compareMode === 'slider' ? 'default' : 'ghost'}
                  onClick={() => setCompareMode('slider')}
                >
                  Slider
                </Button>
                <Button
                  size="sm"
                  variant={compareMode === 'opacity' ? 'default' : 'ghost'}
                  onClick={() => setCompareMode('opacity')}
                >
                  Opacity
                </Button>
              </div>
            </div>
            <div className="review-comparison">
              {currentScreen.frame.src && currentScreen.revision.image && (
                <>
                  {compareMode === 'side-by-side' && (
                    <SideBySide
                      original={currentScreen.frame.src}
                      revised={currentScreen.revision.image}
                      annotations={currentScreen.annotations}
                      onAnnotationClick={(ann) => {
                        setSelectedAnnotation(ann)
                        setShowRegionZoom(true)
                      }}
                    />
                  )}
                  {compareMode === 'slider' && (
                    <SliderCompare
                      original={currentScreen.frame.src}
                      revised={currentScreen.revision.image}
                      annotations={currentScreen.annotations}
                    />
                  )}
                  {compareMode === 'opacity' && (
                    <OpacityOverlay
                      original={currentScreen.frame.src}
                      revised={currentScreen.revision.image}
                      annotations={currentScreen.annotations}
                    />
                  )}
                </>
              )}
            </div>
          </div>

          {/* Region zoom */}
          {showRegionZoom && selectedAnnotation && (
            <RegionZoom
              original={currentScreen.frame.src}
              revised={currentScreen.revision.image}
              region={selectedAnnotation.region}
              onClose={() => {
                setShowRegionZoom(false)
                setSelectedAnnotation(null)
              }}
            />
          )}

          {/* Annotations with status */}
          <div className="review-section">
            <div className="review-section-title">Annotations</div>
            <div className="review-annotation-list">
              {currentScreen.annotations.map((ann) => {
                const status = getEffectiveStatus(intent, ann)
                const StatusIcon = statusIcons[status]
                const verifications = getAnnotationVerifications(intent, ann.id)

                return (
                  <div key={ann.id} className="review-annotation-item">
                    <div className="review-annotation-header">
                      <span className="review-annotation-code">{ann.code}</span>
                      <span className={`review-annotation-status status-${status}`}>
                        <StatusIcon size={14} />
                        {statusLabels[status]}
                      </span>
                    </div>
                    <div className="review-annotation-text">{ann.text}</div>
                    {verifications.length > 0 && (
                      <div className="review-annotation-verifications">
                        {verifications.slice(0, 1).map((v) => (
                          <div key={v.id} className="review-verification-note">
                            {v.note}
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="review-annotation-actions">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleVerify(ann.id, 'approved')}
                      >
                        <CheckCircle size={14} />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleVerify(ann.id, 'needs_adjustment')}
                      >
                        <AlertCircle size={14} />
                        Needs Adjustment
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleVerify(ann.id, 'reopened')}
                      >
                        <RotateCcw size={14} />
                        Reopen
                      </Button>
                      {status === 'approved' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handlePromoteToMemory(ann)}
                        >
                          <ArrowUp size={14} />
                          Promote
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Protected regions checklist */}
          {currentScreen.protectedRegions.length > 0 && (
            <div className="review-section">
              <div className="review-section-title">Protected Regions</div>
              <div className="review-checklist">
                {currentScreen.protectedRegions.map((ann) => (
                  <div key={ann.id} className="review-checklist-item">
                    <input type="checkbox" id={`protect-${ann.id}`} />
                    <label htmlFor={`protect-${ann.id}`}>
                      <span className="review-checklist-code">{ann.code}</span>
                      <span className="review-checklist-text">{ann.text}</span>
                    </label>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Export actions */}
          <div className="review-section">
            <div className="review-actions">
              <Button onClick={handleExportUnresolved}>
                <FileDown size={14} />
                Export Unresolved Only
              </Button>
            </div>
          </div>
        </>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />
    </div>
  )
}
