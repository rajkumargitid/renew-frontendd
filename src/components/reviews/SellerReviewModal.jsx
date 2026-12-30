import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Star, X } from 'lucide-react'
import { createBuyerSellerReview, updateBuyerSellerReview } from '@/api/reviews.js'
import { formatDate } from '@/utils/format.js'

const ERROR_MESSAGES = {
  not_delivered: 'You can rate this seller after your order is delivered.',
  window_expired: 'The 90-day window for rating this seller order has expired.',
  already_reviewed: 'You have already submitted a review for this seller order.',
  not_paid: 'Only paid orders can be reviewed.',
  own_store: 'You cannot review your own store.',
  not_your_order: 'This order could not be found in your account.',
  edit_window_expired: 'Reviews can only be edited within 7 days of submission.',
  review_not_editable: 'This review can no longer be edited.',
  review_rate_limited: 'You have submitted too many reviews recently. Please wait a little while and try again.',
  seller_reviews_unavailable: 'Seller reviews are temporarily unavailable. Please try again shortly.',
}

function mapSellerReviewError(err) {
  const code = err?.code || ''
  if (ERROR_MESSAGES[code]) return ERROR_MESSAGES[code]
  if (err?.status === 429) return ERROR_MESSAGES.review_rate_limited
  if (err?.status >= 500 || !err?.status) {
    return 'Could not connect to the server. Please check your connection and try again.'
  }
  return err?.message || 'Could not save your seller review. Please try again.'
}

export function SellerReviewModal({
  open,
  sellerOrderId,
  storeName,
  existingReview = null,
  triggerRef = null,
  onClose,
  onSuccess,
}) {
  const isEdit = Boolean(existingReview)
  const isEditable = !isEdit || (existingReview.status === 'published' && existingReview.canEdit)

  const [rating, setRating] = useState(existingReview?.rating || 0)
  const [comment, setComment] = useState(existingReview?.comment || '')
  const [formError, setFormError] = useState('')
  const [canRetry, setCanRetry] = useState(false)

  const dialogRef = useRef(null)
  const starRefs = useRef([])
  const wasOpenRef = useRef(false)

  const submitMutation = useMutation({
    mutationFn: (payload) =>
      isEdit ? updateBuyerSellerReview(existingReview.id, payload) : createBuyerSellerReview(sellerOrderId, payload),
    onSuccess: () => {
      setFormError('')
      setCanRetry(false)
      onSuccess?.(isEdit ? 'Your seller review was updated.' : 'Thank you! Your seller review has been published.')
    },
    onError: (err) => {
      setFormError(mapSellerReviewError(err))
      setCanRetry(!err?.status || err.status >= 500)
    },
  })

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        triggerEl?.focus()
      }
      return undefined
    }
    wasOpenRef.current = true
    const triggerEl = triggerRef?.current
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.body.classList.add('aw-focus-staged')

    const focusables = () =>
      [...(dialogRef.current?.querySelectorAll('button:not(:disabled), textarea:not(:disabled), [tabindex="0"]') ?? [])]
    window.setTimeout(() => focusables()[0]?.focus(), 0)

    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitMutation.isPending) {
        e.preventDefault()
        onClose()
        return
      }
      if (e.key === 'Tab') {
        const items = focusables()
        if (!items.length) return
        const first = items[0]
        const last = items.at(-1)
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = prevOverflow
      document.body.classList.remove('aw-focus-staged')
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        triggerEl?.focus()
      }
    }
  }, [open, submitMutation.isPending, onClose, triggerRef])

  if (!open) return null

  const editDeadline = existingReview?.createdAt
    ? formatDate(new Date(new Date(existingReview.createdAt).getTime() + 7 * 24 * 60 * 60 * 1000))
    : null

  function handleStarKeyDown(e, idx) {
    let next = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = (idx + 1) % 5
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = (idx + 4) % 5
    if (next !== null) {
      e.preventDefault()
      setRating(next + 1)
      setFormError('')
      starRefs.current[next]?.focus()
    }
  }

  function submitReview() {
    if (submitMutation.isPending || !isEditable) return
    if (rating < 1 || rating > 5) {
      setFormError('Select a star rating from 1 to 5.')
      return
    }
    const trimmed = comment.trim()
    if (/<[^>]*>/.test(trimmed)) {
      setFormError('Please enter plain text only without HTML tags.')
      return
    }
    setFormError('')
    setCanRetry(false)
    submitMutation.mutate({ rating, comment: trimmed || null })
  }

  function handleSubmit(e) {
    e.preventDefault()
    submitReview()
  }

  return (
    <div className="dash-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="seller-review-dialog-title">
      <div className="dash-modal-card sr-modal-card" ref={dialogRef}>
        <div className="sr-modal-head">
          <div>
            <h2 id="seller-review-dialog-title">
              {isEdit ? `Edit review for ${storeName}` : `Rate ${storeName}`}
            </h2>
            <p className="sr-modal-sub">Share your delivery and service experience with this verified seller.</p>
          </div>
          <button
            type="button"
            className="dash-icon-btn sr-modal-close"
            aria-label="Close review dialog"
            disabled={submitMutation.isPending}
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {isEdit && existingReview?.status !== 'published' ? (
          <div className="auth-banner is-info" role="status">
            <span>This review can no longer be edited.</span>
          </div>
        ) : isEdit && !existingReview?.canEdit ? (
          <div className="auth-banner is-info" role="status">
            <span>The 7-day edit window for this review has closed.</span>
          </div>
        ) : (
          <form className="grid gap-3" onSubmit={handleSubmit}>
            {isEdit && editDeadline && (
              <p className="sr-edit-deadline">
                You can edit this review until {editDeadline}.
                {existingReview?.editedAt ? ' (Edited)' : ''}
              </p>
            )}

            <div className="grid gap-1.5">
              <span className="text-xs font-bold text-[var(--aw-navy)]">Your rating</span>
              <div className="sr-stars-group" role="radiogroup" aria-label="Seller rating">
                {[1, 2, 3, 4, 5].map((star, idx) => {
                  const selected = rating === star
                  const filled = rating >= star
                  const tabbable = rating > 0 ? selected : star === 1
                  return (
                    <button
                      key={star}
                      ref={(el) => {
                        starRefs.current[idx] = el
                      }}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
                      tabIndex={tabbable ? 0 : -1}
                      className={`sr-star-btn${filled ? ' is-filled' : ''}${selected ? ' is-selected' : ''}`}
                      onClick={() => {
                        setRating(star)
                        setFormError('')
                      }}
                      onKeyDown={(e) => handleStarKeyDown(e, idx)}
                    >
                      <Star size={20} fill={filled ? 'currentColor' : 'none'} aria-hidden="true" />
                      <span className="sr-star-num">{star}</span>
                    </button>
                  )
                })}
              </div>
              <span className="sr-rating-caption">
                {rating > 0 ? `${rating} of 5 stars selected` : 'Select a star rating to continue.'}
              </span>
            </div>

            <label className="dash-field">
              <span>Feedback (optional, plain text)</span>
              <textarea
                className="auth-input"
                rows={3}
                maxLength={1000}
                placeholder="Comment on packaging, dispatch speed, and communication"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              <span className="sr-char-count">{comment.length} / 1000</span>
            </label>

            {formError && (
              <div className="auth-banner is-error" role="alert">
                <span>{formError}</span>
                {canRetry && (
                  <button type="button" className="button button-outline text-xs" onClick={submitReview}>
                    Retry
                  </button>
                )}
              </div>
            )}

            <div className="dash-modal-actions">
              <button type="button" className="button button-outline" disabled={submitMutation.isPending} onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className="button button-navy"
                disabled={rating < 1 || submitMutation.isPending}
                title={rating < 1 ? 'Select a star rating to continue.' : undefined}
              >
                {submitMutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Submit review'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
