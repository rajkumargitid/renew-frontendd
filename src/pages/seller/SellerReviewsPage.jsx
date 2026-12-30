import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Flag, MessageSquareReply, Pencil, Star } from 'lucide-react'
import {
  createSellerReviewResponse,
  fetchSellerReviews,
  reportSellerReview,
  updateSellerReviewResponse,
} from '@/api/reviews.js'
import { DashboardPageHeader, DashboardState, SummaryCard, TableSkeleton } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { SellerDashboardLayout } from '@/layouts/Dashboard/SellerDashboardLayout.jsx'
import { formatDate } from '@/utils/format.js'

const REPORT_REASONS = [
  { value: 'spam', label: 'Spam or promotional content' },
  { value: 'abusive', label: 'Abusive or inappropriate language' },
  { value: 'off_topic', label: 'Off-topic / unrelated to store service' },
  { value: 'false_claim', label: 'False or misleading claim' },
  { value: 'other', label: 'Other' },
]

function renderStars(rating) {
  const safe = Math.max(0, Math.min(5, Number(rating) || 0))
  return `${'★'.repeat(safe)}${'☆'.repeat(5 - safe)}`
}

export function SellerReviewsPage() {
  const { sellerProfile, user } = useAuth()
  const sellerScope = sellerProfile?.id ?? user?.id ?? null
  const queryClient = useQueryClient()
  const isApproved = sellerProfile?.kycStatus === 'approved'

  const [page, setPage] = useState(1)
  const [ratingFilter, setRatingFilter] = useState('')
  const [repliedFilter, setRepliedFilter] = useState('all')
  const [sort, setSort] = useState('newest')
  const [notice, setNotice] = useState('')
  const [errorNotice, setErrorNotice] = useState('')

  const [replyTarget, setReplyTarget] = useState(null) // { reviewId, mode: 'create'|'edit' }
  const [replyBody, setReplyBody] = useState('')
  const [reportTarget, setReportTarget] = useState(null) // reviewId
  const [reportReason, setReportReason] = useState('false_claim')
  const [reportDetails, setReportDetails] = useState('')

  const reviewsQuery = useQuery({
    queryKey: ['seller', 'reviews', sellerScope, { page, rating: ratingFilter || null, replied: repliedFilter, sort }],
    queryFn: () =>
      fetchSellerReviews({
        page,
        pageSize: 10,
        rating: ratingFilter ? Number(ratingFilter) : undefined,
        replied: repliedFilter,
        sort,
      }),
    enabled: Boolean(isApproved && sellerScope),
  })

  const replyMutation = useMutation({
    mutationFn: ({ reviewId, mode, body }) =>
      mode === 'edit'
        ? updateSellerReviewResponse(reviewId, { body })
        : createSellerReviewResponse(reviewId, { body }),
    onSuccess: (_data, vars) => {
      setReplyTarget(null)
      setReplyBody('')
      setErrorNotice('')
      setNotice(vars.mode === 'edit' ? 'Your reply was updated.' : 'Your public reply has been posted.')
      queryClient.invalidateQueries({ queryKey: ['seller', 'reviews', sellerScope] })
    },
    onError: (err) => {
      setErrorNotice(err?.message || 'Could not save your reply. Please try again.')
    },
  })

  const reportMutation = useMutation({
    mutationFn: ({ reviewId, reason, details }) =>
      reportSellerReview(reviewId, { reason, details: details.trim() || null }),
    onSuccess: () => {
      setReportTarget(null)
      setReportDetails('')
      setErrorNotice('')
      setNotice('Review reported for moderator inspection.')
      queryClient.invalidateQueries({ queryKey: ['seller', 'reviews', sellerScope] })
    },
    onError: (err) => {
      setErrorNotice(err?.message || 'Could not submit your report. Please try again.')
    },
  })

  function openReply(review, mode) {
    setNotice('')
    setErrorNotice('')
    setReportTarget(null)
    setReplyTarget({ reviewId: review.id, mode })
    setReplyBody(mode === 'edit' ? review.response?.body || '' : '')
  }

  function handleReplySubmit(e) {
    e.preventDefault()
    if (!replyTarget) return
    const trimmed = replyBody.trim()
    if (!trimmed) {
      setErrorNotice('Please enter a reply before submitting.')
      return
    }
    if (/<[^>]*>/.test(trimmed)) {
      setErrorNotice('Plain text only; HTML tags are not allowed.')
      return
    }
    replyMutation.mutate({ reviewId: replyTarget.reviewId, mode: replyTarget.mode, body: trimmed })
  }

  function openReport(reviewId) {
    setNotice('')
    setErrorNotice('')
    setReplyTarget(null)
    setReportTarget(reviewId)
    setReportReason('false_claim')
    setReportDetails('')
  }

  function handleReportSubmit(e) {
    e.preventDefault()
    if (!reportTarget) return
    if (/<[^>]*>/.test(reportDetails)) {
      setErrorNotice('Plain text only; HTML tags are not allowed.')
      return
    }
    reportMutation.mutate({ reviewId: reportTarget, reason: reportReason, details: reportDetails })
  }

  const data = reviewsQuery.data
  const summary = data?.summary
  const items = data?.items || []
  const pagination = data?.pagination || { page: 1, totalPages: 1, total: 0 }

  return (
    <SellerDashboardLayout breadcrumbs={[{ label: 'Reviews' }]}>
      <DashboardPageHeader
        title="Seller Reviews"
        description="Monitor verified buyer feedback, post public replies, and flag policy-violating reviews."
      />

      {!isApproved ? (
        <DashboardState
          state="empty"
          title="Store reviews open after KYC approval"
          message="Once your seller verification is approved, verified buyers can rate your store and you can respond to reviews here."
        />
      ) : reviewsQuery.isPending ? (
        <TableSkeleton rows={4} />
      ) : reviewsQuery.isError ? (
        <DashboardState
          state="error"
          title="Could not load seller reviews"
          message={reviewsQuery.error?.message || 'Unable to load store reviews right now.'}
          onRetry={() => reviewsQuery.refetch()}
        />
      ) : (
        <div className="grid gap-4">
          {notice && (
            <div className="auth-banner is-success" role="status" aria-live="polite">
              <span>{notice}</span>
            </div>
          )}
          {errorNotice && (
            <div className="auth-banner is-error" role="alert">
              <span>{errorNotice}</span>
            </div>
          )}

          <div className="dash-kpi-grid">
            <SummaryCard
              label="Store rating"
              value={summary?.ratingCount > 0 ? `${Number(summary.ratingAvg).toFixed(1)} / 5` : 'New'}
              note={
                summary?.ratingCount >= (summary?.threshold || 3)
                  ? 'Displayed on your public store profile'
                  : `Public average displays after ${summary?.threshold || 3} reviews`
              }
              icon={Star}
            />
            <SummaryCard label="Published reviews" value={String(summary?.ratingCount || 0)} note="Verified delivered orders" icon={Star} />
            <SummaryCard label="Awaiting reply" value={String(summary?.unrepliedCount || 0)} note="Unreplied buyer reviews" icon={MessageSquareReply} />
          </div>

          <section className="dash-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-semibold text-[var(--aw-slate)]">
                  Rating
                  <select
                    aria-label="Filter by rating"
                    className="dash-input ml-2"
                    value={ratingFilter}
                    onChange={(e) => {
                      setRatingFilter(e.target.value)
                      setPage(1)
                    }}
                  >
                    <option value="">All ratings</option>
                    {[5, 4, 3, 2, 1].map((r) => (
                      <option key={r} value={String(r)}>
                        {r} stars ({summary?.distribution?.[r] || 0})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs font-semibold text-[var(--aw-slate)]">
                  Reply status
                  <select
                    aria-label="Filter by reply status"
                    className="dash-input ml-2"
                    value={repliedFilter}
                    onChange={(e) => {
                      setRepliedFilter(e.target.value)
                      setPage(1)
                    }}
                  >
                    <option value="all">All</option>
                    <option value="false">Unreplied</option>
                    <option value="true">Replied</option>
                  </select>
                </label>
              </div>

              <label className="text-xs font-semibold text-[var(--aw-slate)]">
                Sort
                <select
                  aria-label="Sort reviews"
                  className="dash-input ml-2"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value)
                    setPage(1)
                  }}
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="rating_desc">Highest rating</option>
                  <option value="rating_asc">Lowest rating</option>
                </select>
              </label>
            </div>
          </section>

          {items.length === 0 ? (
            <DashboardState
              state="empty"
              title="No reviews match your filters"
              message="Verified buyer reviews appear here once customers rate delivered orders."
            />
          ) : (
            <div className="grid gap-3">
              {items.map((review) => {
                const isReplying = replyTarget?.reviewId === review.id
                const isReporting = reportTarget === review.id
                return (
                  <article key={review.id} className="dash-card grid gap-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="sr-your-stars" aria-label={`${review.rating} out of 5 stars`}>
                            {renderStars(review.rating)}
                          </span>
                          <strong className="text-sm text-[var(--aw-navy)]">{review.reviewerLabel}</strong>
                          {review.editedAt && <span className="sr-edited-tag">Edited</span>}
                        </div>
                        <div className="text-xs text-[var(--aw-grey)]">{formatDate(review.createdAt)}</div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!review.response && (
                          <button
                            type="button"
                            className="button button-outline text-xs sr-action-btn"
                            onClick={() => openReply(review, 'create')}
                          >
                            <MessageSquareReply size={14} aria-hidden="true" /> Reply
                          </button>
                        )}
                        {review.response?.canEdit && (
                          <button
                            type="button"
                            className="button button-outline text-xs sr-action-btn"
                            onClick={() => openReply(review, 'edit')}
                          >
                            <Pencil size={14} aria-hidden="true" /> Edit reply
                          </button>
                        )}
                        {review.report ? (
                          <span className="text-xs font-semibold text-[var(--aw-slate)]">
                            Reported ({review.report.status})
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="button button-outline text-xs sr-action-btn"
                            onClick={() => openReport(review.id)}
                          >
                            <Flag size={14} aria-hidden="true" /> Report
                          </button>
                        )}
                      </div>
                    </div>

                    {review.comment ? (
                      <p className="m-0 text-sm text-[var(--aw-slate)]">{review.comment}</p>
                    ) : (
                      <p className="m-0 text-xs italic text-[var(--aw-grey)]">No written comment provided.</p>
                    )}

                    {review.response && !isReplying && (
                      <div className="rounded-xl border border-slate-200/80 bg-white/60 p-3">
                        <div className="mb-1 flex flex-wrap items-center gap-2 text-xs font-bold text-[var(--aw-navy)]">
                          <span>{review.response.status === 'hidden' ? 'Reply hidden by moderator' : 'Your public reply'}</span>
                          {review.response.editedAt && <span className="sr-edited-tag">Edited</span>}
                          <span className="font-normal text-[var(--aw-grey)]">{formatDate(review.response.createdAt)}</span>
                        </div>
                        <p className="m-0 text-sm text-[var(--aw-slate)]">{review.response.body}</p>
                      </div>
                    )}

                    {isReplying && (
                      <form onSubmit={handleReplySubmit} className="grid gap-2 rounded-xl border border-slate-200/90 bg-white/70 p-3">
                        <label className="text-xs font-bold text-[var(--aw-navy)]" htmlFor={`reply-body-${review.id}`}>
                          {replyTarget.mode === 'edit' ? 'Edit your public reply (within 24h)' : 'Write a public reply'}
                        </label>
                        <textarea
                          id={`reply-body-${review.id}`}
                          className="dash-input min-h-[84px]"
                          maxLength={1000}
                          value={replyBody}
                          onChange={(e) => setReplyBody(e.target.value)}
                          placeholder="Thank the buyer or share helpful follow-up details (plain text only)…"
                          disabled={replyMutation.isPending}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-[var(--aw-grey)]">{replyBody.length}/1000</span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              className="button button-outline text-xs sr-action-btn"
                              disabled={replyMutation.isPending}
                              onClick={() => {
                                setReplyTarget(null)
                                setReplyBody('')
                              }}
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="button button-amber text-xs sr-action-btn"
                              disabled={replyMutation.isPending || !replyBody.trim()}
                            >
                              {replyMutation.isPending ? 'Saving…' : replyTarget.mode === 'edit' ? 'Save reply' : 'Post reply'}
                            </button>
                          </div>
                        </div>
                      </form>
                    )}

                    {isReporting && (
                      <form onSubmit={handleReportSubmit} className="grid gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                        <label className="text-xs font-bold text-[var(--aw-navy)]" htmlFor={`report-reason-${review.id}`}>
                          Report this review to moderators
                        </label>
                        <select
                          id={`report-reason-${review.id}`}
                          className="dash-input"
                          value={reportReason}
                          onChange={(e) => setReportReason(e.target.value)}
                          disabled={reportMutation.isPending}
                        >
                          {REPORT_REASONS.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                        <textarea
                          className="dash-input min-h-[72px]"
                          maxLength={1000}
                          value={reportDetails}
                          onChange={(e) => setReportDetails(e.target.value)}
                          placeholder="Optional context for moderators (plain text only)…"
                          disabled={reportMutation.isPending}
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            className="button button-outline text-xs sr-action-btn"
                            disabled={reportMutation.isPending}
                            onClick={() => setReportTarget(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="button button-amber text-xs sr-action-btn"
                            disabled={reportMutation.isPending}
                          >
                            {reportMutation.isPending ? 'Submitting…' : 'Submit report'}
                          </button>
                        </div>
                      </form>
                    )}
                  </article>
                )
              })}
            </div>
          )}

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-[var(--aw-grey)]">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} reviews)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="button button-outline text-xs sr-action-btn"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="button button-outline text-xs sr-action-btn"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </SellerDashboardLayout>
  )
}
