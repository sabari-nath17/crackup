// M12: Guest review mode - read-only presentation with inline comments and approvals
import React, { useState, useMemo } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Check, X, MessageSquare, ChevronLeft, ChevronRight, User } from 'lucide-react'
import { applyIntent, reviewStatuses } from './intent.ts'
import { uid } from './model'

/** M12: Guest review mode component.
 * Provides read-only view with comment threads and approval controls.
 * Guests can ONLY mutate reviews, nothing else. */
export function GuestReviewMode({ E: e, guestName = 'Guest' }) {
  const [currentScreenIdx, setCurrentScreenIdx] = useState(0)
  const [selectedAnnotation, setSelectedAnnotation] = useState(null)
  const [commentText, setCommentText] = useState('')

  // Get screens in order
  const screens = useMemo(() => {
    return e.items
      .filter(item => item.type === 'frame')
      .map(frame => ({
        id: String(frame.id),
        name: frame.name || 'Untitled',
        frame,
      }))
  }, [e.items])

  const currentScreen = screens[currentScreenIdx]

  // Get annotations for current screen
  const annotations = useMemo(() => {
    if (!currentScreen || !e.intent?.annotations) return []
    return e.intent.annotations.filter(ann => ann.screen === currentScreen.id && !ann.orphaned)
  }, [currentScreen, e.intent?.annotations])

  // Get reviews
  const reviews = useMemo(() => {
    return e.intent?.reviews || []
  }, [e.intent?.reviews])

  const handleAddReview = (annotation, status) => {
    if (!annotation || !e.intent) return

    const review = {
      id: uid(),
      annotation: annotation.id,
      guest: guestName,
      status,
      comment: commentText.trim() || undefined,
      created: Date.now(),
      updated: Date.now(),
    }

    // Add review through applyIntent to ensure it goes through the guard
    const result = applyIntent(e.project, (intent) => ({
      ...intent,
      reviews: [...(intent.reviews || []), review],
    }))

    if (result.ok) {
      e.commit({ intent: result.intent })
      setCommentText('')
    } else {
      alert(`Failed to add review: ${result.message}`)
    }
  }

  const getAnnotationReviews = (annotationId) => {
    return reviews.filter(r => r.annotation === annotationId)
  }

  if (screens.length === 0) {
    return (
      <div className="guest-review-empty">
        <p>No screens to review</p>
      </div>
    )
  }

  return (
    <div className="guest-review-mode">
      {/* Screen navigation */}
      <header className="review-header">
        <Button
          onClick={() => setCurrentScreenIdx(Math.max(0, currentScreenIdx - 1))}
          disabled={currentScreenIdx === 0}
        >
          <ChevronLeft size={20} />
          Previous
        </Button>
        <div className="screen-indicator">
          Screen {currentScreenIdx + 1} of {screens.length}
          {currentScreen && <h3>{currentScreen.name}</h3>}
        </div>
        <Button
          onClick={() => setCurrentScreenIdx(Math.min(screens.length - 1, currentScreenIdx + 1))}
          disabled={currentScreenIdx === screens.length - 1}
        >
          Next
          <ChevronRight size={20} />
        </Button>
      </header>

      {/* Main content area */}
      <div className="review-content">
        {/* Canvas view (read-only) */}
        <div className="review-canvas">
          <p className="review-note">
            Read-only view • {annotations.length} annotation{annotations.length === 1 ? '' : 's'}
          </p>
          {/* In production, this would render the actual canvas in read-only mode */}
          <div className="canvas-placeholder">
            <p>Screen: {currentScreen?.name}</p>
            <p>{annotations.length} annotations to review</p>
          </div>
        </div>

        {/* Annotations sidebar */}
        <aside className="review-sidebar">
          <h4>Annotations</h4>
          {annotations.length === 0 ? (
            <p className="empty-state">No annotations on this screen</p>
          ) : (
            <div className="annotations-list">
              {annotations.map(annotation => (
                <AnnotationReviewCard
                  key={annotation.id}
                  annotation={annotation}
                  reviews={getAnnotationReviews(annotation.id)}
                  isSelected={selectedAnnotation?.id === annotation.id}
                  onSelect={() => setSelectedAnnotation(annotation)}
                  commentText={commentText}
                  onCommentChange={setCommentText}
                  onAddReview={handleAddReview}
                  guestName={guestName}
                />
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* Review history */}
      <footer className="review-footer">
        <ReviewHistory reviews={reviews} annotations={e.intent?.annotations || []} />
      </footer>
    </div>
  )
}

function AnnotationReviewCard({
  annotation,
  reviews,
  isSelected,
  onSelect,
  commentText,
  onCommentChange,
  onAddReview,
  guestName,
}) {
  const [showComments, setShowComments] = useState(false)

  const approvalStatus = useMemo(() => {
    if (reviews.length === 0) return 'pending'
    const latestReview = reviews[reviews.length - 1]
    return latestReview.status
  }, [reviews])

  return (
    <div
      className={`annotation-review-card ${isSelected ? 'selected' : ''} ${approvalStatus}`}
      onClick={onSelect}
    >
      <div className="annotation-header">
        <span className="annotation-code">{annotation.code}</span>
        <span className="annotation-action">{annotation.action}</span>
        <Button
          onClick={(e) => {
            e.stopPropagation()
            setShowComments(!showComments)
          }}
          title="Comments"
        >
          <MessageSquare size={16} />
          {reviews.length > 0 && <span className="count">{reviews.length}</span>}
        </Button>
      </div>

      <p className="annotation-text">{annotation.text || 'No description'}</p>

      {isSelected && (
        <div className="review-actions">
          <textarea
            placeholder="Add comment (optional)"
            value={commentText}
            onChange={(e) => onCommentChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
          />
          <div className="action-buttons">
            <Button
              onClick={(e) => {
                e.stopPropagation()
                onAddReview(annotation, 'approved')
              }}
              className="approve-btn"
            >
              <Check size={16} />
              Approve
            </Button>
            <Button
              onClick={(e) => {
                e.stopPropagation()
                onAddReview(annotation, 'request_changes')
              }}
              className="request-changes-btn"
            >
              <X size={16} />
              Request Changes
            </Button>
          </div>
        </div>
      )}

      {showComments && reviews.length > 0 && (
        <div className="review-comments" onClick={(e) => e.stopPropagation()}>
          {reviews.map(review => (
            <div key={review.id} className="review-comment">
              <div className="comment-header">
                <User size={14} />
                <span className="guest-name">{review.guest}</span>
                <span className={`status ${review.status}`}>
                  {review.status === 'approved' ? 'Approved' : 'Requested Changes'}
                </span>
              </div>
              {review.comment && <p className="comment-text">{review.comment}</p>}
              <time>{new Date(review.created).toLocaleDateString()}</time>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ReviewHistory({ reviews, annotations }) {
  const stats = useMemo(() => {
    const annotationMap = new Map(annotations.map(a => [a.id, a]))
    const approved = reviews.filter(r => r.status === 'approved').length
    const requestedChanges = reviews.filter(r => r.status === 'request_changes').length
    const totalAnnotations = annotations.filter(a => !a.orphaned).length

    return {
      approved,
      requestedChanges,
      totalAnnotations,
      reviewedAnnotations: new Set(reviews.map(r => r.annotation)).size,
    }
  }, [reviews, annotations])

  return (
    <div className="review-history">
      <h4>Review Summary</h4>
      <div className="stats">
        <div className="stat">
          <span className="value">{stats.reviewedAnnotations}</span>
          <span className="label">/ {stats.totalAnnotations} reviewed</span>
        </div>
        <div className="stat approved">
          <Check size={16} />
          <span className="value">{stats.approved}</span>
          <span className="label">approved</span>
        </div>
        <div className="stat requested">
          <X size={16} />
          <span className="value">{stats.requestedChanges}</span>
          <span className="label">changes requested</span>
        </div>
      </div>
    </div>
  )
}

/** Check if the app is in guest review mode (via ?review URL parameter) */
export function isReviewMode() {
  if (typeof window === 'undefined') return false
  return new URLSearchParams(window.location.search).has('review')
}
