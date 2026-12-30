import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Star } from 'lucide-react'
import { fetchBuyerSellerReviewEligibility } from '@/api/reviews.js'
import { useAuth } from '@/context/AuthContext.jsx'
import { SellerReviewModal } from './SellerReviewModal.jsx'

export function SuborderSellerReviewAction({ suborder, orderId = null }) {
  const { user } = useAuth()
  const buyerScope = user?.id ?? null
  const queryClient = useQueryClient()
  const triggerRef = useRef(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const isDelivered = ['delivered', 'completed'].includes(suborder?.status)

  const eligibilityQuery = useQuery({
    queryKey: ['buyer-seller-review-eligibility', buyerScope, suborder?.id],
    queryFn: () => fetchBuyerSellerReviewEligibility(suborder.id),
    enabled: Boolean(isDelivered && suborder?.id && buyerScope),
    staleTime: 60_000,
    retry: false,
  })

  if (!isDelivered || !suborder?.id) return null

  const data = eligibilityQuery.data
  const myReview = data?.myReview || null
  const storeName = data?.storeName || suborder.storeName || 'this seller'

  function handleSuccess(message) {
    setModalOpen(false)
    setNotice(message)
    queryClient.invalidateQueries({ queryKey: ['buyer-seller-review-eligibility', buyerScope, suborder.id] })
    queryClient.invalidateQueries({ queryKey: ['buyer-orders'] })
    if (orderId) {
      queryClient.invalidateQueries({ queryKey: ['buyer-order', orderId] })
    }
  }

  return (
    <div className="sr-suborder-bar">
      {notice && (
        <div className="auth-banner is-success" role="status" aria-live="polite">
          <span>{notice}</span>
        </div>
      )}

      {eligibilityQuery.isPending ? (
        <span className="text-xs text-[var(--aw-grey)]">Checking seller review status…</span>
      ) : eligibilityQuery.isError ? (
        <div className="sr-suborder-row">
          <span className="text-xs text-[var(--aw-grey)]">Could not load seller review option.</span>
          <button
            type="button"
            className="button button-outline text-xs sr-action-btn"
            onClick={() => eligibilityQuery.refetch()}
          >
            Retry
          </button>
        </div>
      ) : data?.tableAvailable === false ? null : myReview ? (
        <div className="sr-suborder-row">
          <div className="sr-your-review">
            <span className="font-bold text-[var(--aw-navy)]">Your review:</span>
            <span className="sr-your-stars" aria-label={`${myReview.rating} out of 5 stars`}>
              {'★'.repeat(myReview.rating)}
              {'☆'.repeat(5 - myReview.rating)}
            </span>
            {myReview.editedAt && <span className="sr-edited-tag">Edited</span>}
            {myReview.status !== 'published' && (
              <span className="text-xs text-[var(--aw-grey)]">(Not publicly visible)</span>
            )}
          </div>
          {myReview.status === 'published' && myReview.canEdit && (
            <button
              ref={triggerRef}
              type="button"
              className="button button-outline text-xs sr-action-btn"
              onClick={() => setModalOpen(true)}
            >
              Edit
            </button>
          )}
        </div>
      ) : data?.eligible ? (
        <div className="sr-suborder-row">
          <span className="text-xs text-[var(--aw-slate)]">How was your experience with {storeName}?</span>
          <button
            ref={triggerRef}
            type="button"
            className="button button-outline text-xs sr-action-btn"
            onClick={() => setModalOpen(true)}
          >
            <Star size={13} aria-hidden="true" /> Rate this seller
          </button>
        </div>
      ) : data?.reason === 'window_expired' ? (
        <span className="text-xs text-[var(--aw-grey)]">The 90-day seller rating window has closed.</span>
      ) : null}

      {modalOpen && (
        <SellerReviewModal
          open={modalOpen}
          sellerOrderId={suborder.id}
          storeName={storeName}
          existingReview={myReview}
          triggerRef={triggerRef}
          onClose={() => setModalOpen(false)}
          onSuccess={handleSuccess}
        />
      )}
    </div>
  )
}
