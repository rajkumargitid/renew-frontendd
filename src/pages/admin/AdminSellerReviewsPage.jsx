import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, EyeOff, History, MessageSquareOff, Trash2, X } from 'lucide-react'
import {
  fetchAdminSellerReviewHistory,
  fetchAdminSellerReviews,
  moderateAdminSellerResponse,
  moderateAdminSellerReview,
} from '@/api/reviews.js'
import { ConfirmDialog, DashboardPageHeader, DashboardState, TableSkeleton } from '@/components/shared/DashboardPrimitives.jsx'
import { StatusBadge } from '@/components/shared/StatusBadge.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { AdminDashboardLayout } from '@/layouts/Dashboard/AdminDashboardLayout.jsx'
import { formatDate } from '@/utils/format.js'

function renderStars(rating) {
  const safe = Math.max(0, Math.min(5, Number(rating) || 0))
  return `${'★'.repeat(safe)}${'☆'.repeat(5 - safe)}`
}

export function AdminSellerReviewsPage() {
  const { user } = useAuth()
  const adminScope = user?.id ?? null
  const queryClient = useQueryClient()

  const [statusFilter, setStatusFilter] = useState('all')
  const [ratingFilter, setRatingFilter] = useState('')
  const [sellerQuery, setSellerQuery] = useState('')
  const [q, setQ] = useState('')
  const [onlyOpenReports, setOnlyOpenReports] = useState(false)
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1)

  const [notice, setNotice] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  // Review moderation dialog: { kind: 'review', reviewId, targetStatus, storeName } | { kind: 'response', responseId, targetStatus, storeName }
  const [dialogTarget, setDialogTarget] = useState(null)
  const [dialogNote, setDialogNote] = useState('')
  const [dialogError, setDialogError] = useState('')

  // History drawer
  const [historyReviewId, setHistoryReviewId] = useState(null)

  const reviewsQuery = useQuery({
    queryKey: ['admin', 'seller-reviews', adminScope, { status: statusFilter, rating: ratingFilter || null, sellerQuery, q, onlyOpenReports, sort, page }],
    queryFn: () =>
      fetchAdminSellerReviews({
        page,
        pageSize: 10,
        status: statusFilter,
        rating: ratingFilter ? Number(ratingFilter) : undefined,
        sellerQuery: sellerQuery.trim() || undefined,
        onlyOpenReports,
        q: q.trim() || undefined,
        sort,
      }),
    enabled: Boolean(adminScope),
  })

  const historyQuery = useQuery({
    queryKey: ['admin', 'seller-review-history', adminScope, historyReviewId],
    queryFn: () => fetchAdminSellerReviewHistory(historyReviewId),
    enabled: Boolean(adminScope && historyReviewId),
  })

  const reviewModerationMutation = useMutation({
    mutationFn: ({ reviewId, status, note }) => moderateAdminSellerReview(reviewId, { status, note }),
    onSuccess: (_data, vars) => {
      setDialogTarget(null)
      setDialogNote('')
      setDialogError('')
      setErrorMsg('')
      setNotice(`Seller review marked as ${vars.status}.`)
      queryClient.invalidateQueries({ queryKey: ['admin', 'seller-reviews'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'seller-review-reports'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'seller-review-history'] })
      queryClient.invalidateQueries({ queryKey: ['public-seller-profile'] })
      queryClient.invalidateQueries({ queryKey: ['public-seller-reviews'] })
    },
    onError: (err) => {
      setDialogError(err?.message || 'Could not moderate seller review.')
    },
  })

  const responseModerationMutation = useMutation({
    mutationFn: ({ responseId, status, reason }) => moderateAdminSellerResponse(responseId, { status, reason }),
    onSuccess: (_data, vars) => {
      setDialogTarget(null)
      setDialogNote('')
      setDialogError('')
      setErrorMsg('')
      setNotice(`Seller reply marked as ${vars.status}.`)
      queryClient.invalidateQueries({ queryKey: ['admin', 'seller-reviews'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'seller-review-history'] })
      queryClient.invalidateQueries({ queryKey: ['public-seller-reviews'] })
    },
    onError: (err) => {
      setDialogError(err?.message || 'Could not moderate seller reply.')
    },
  })

  function openReviewDialog(review, targetStatus) {
    setDialogError('')
    setDialogNote('')
    setDialogTarget({
      kind: 'review',
      reviewId: review.id,
      targetStatus,
      storeName: review.storeName,
    })
  }

  function openResponseDialog(review, targetStatus) {
    setDialogError('')
    setDialogNote('')
    setDialogTarget({
      kind: 'response',
      responseId: review.response.id,
      targetStatus,
      storeName: review.storeName,
    })
  }

  function handleConfirmDialog() {
    if (!dialogTarget) return
    const trimmed = dialogNote.trim()
    const requiresNote =
      dialogTarget.kind === 'response' ||
      dialogTarget.targetStatus === 'hidden' ||
      dialogTarget.targetStatus === 'deleted'

    if (requiresNote && trimmed.length < 3) {
      setDialogError('Please enter a reason of at least 3 characters.')
      return
    }
    if (/<[^>]*>/.test(trimmed)) {
      setDialogError('Plain text only; HTML tags are not allowed.')
      return
    }

    if (dialogTarget.kind === 'review') {
      reviewModerationMutation.mutate({
        reviewId: dialogTarget.reviewId,
        status: dialogTarget.targetStatus,
        note: trimmed || null,
      })
    } else {
      responseModerationMutation.mutate({
        responseId: dialogTarget.responseId,
        status: dialogTarget.targetStatus,
        reason: trimmed,
      })
    }
  }

  const items = reviewsQuery.data?.items || []
  const pagination = reviewsQuery.data?.pagination || { page: 1, totalPages: 1, total: 0 }
  const busy = reviewModerationMutation.isPending || responseModerationMutation.isPending

  const dialogTitle =
    dialogTarget?.kind === 'response'
      ? dialogTarget.targetStatus === 'hidden'
        ? 'Hide seller reply'
        : 'Restore seller reply'
      : dialogTarget?.targetStatus === 'deleted'
        ? 'Delete review'
        : dialogTarget?.targetStatus === 'hidden'
          ? 'Hide review'
          : 'Restore review'

  const dialogConfirmLabel =
    dialogTarget?.kind === 'response'
      ? dialogTarget.targetStatus === 'hidden'
        ? 'Hide reply'
        : 'Restore reply'
      : dialogTarget?.targetStatus === 'deleted'
        ? 'Delete review'
        : dialogTarget?.targetStatus === 'hidden'
          ? 'Hide review'
          : 'Restore review'

  return (
    <AdminDashboardLayout breadcrumbs={[{ label: 'Seller Reviews' }]}>
      <DashboardPageHeader
        title="Seller Reviews"
        description="Inspect verified buyer ratings for sellers, moderate disputed reviews or replies, and audit moderation history."
      />

      <section className="dash-card mb-4 grid gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="dash-field">
            <span>Status</span>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="all">All statuses</option>
              <option value="published">Published</option>
              <option value="hidden">Hidden</option>
              <option value="deleted">Deleted</option>
            </select>
          </label>

          <label className="dash-field">
            <span>Rating</span>
            <select
              aria-label="Filter by rating"
              value={ratingFilter}
              onChange={(e) => {
                setRatingFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="">All ratings</option>
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={String(r)}>
                  {r} stars
                </option>
              ))}
            </select>
          </label>

          <label className="dash-field">
            <span>Sort</span>
            <select
              aria-label="Sort reviews"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value)
                setPage(1)
              }}
            >
              <option value="newest">Newest first</option>
              <option value="lowest_rating">Lowest rating</option>
              <option value="most_reports">Most reports</option>
            </select>
          </label>

          <label className="dash-field dash-field-grow">
            <span>Seller store or slug</span>
            <input
              type="search"
              placeholder="Filter by seller store name or slug"
              value={sellerQuery}
              onChange={(e) => {
                setSellerQuery(e.target.value)
                setPage(1)
              }}
            />
          </label>

          <label className="dash-field dash-field-grow">
            <span>Comment search</span>
            <input
              type="search"
              placeholder="Search review comment text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setPage(1)
              }}
            />
          </label>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--aw-slate)]">
          <input
            type="checkbox"
            checked={onlyOpenReports}
            onChange={(e) => {
              setOnlyOpenReports(e.target.checked)
              setPage(1)
            }}
          />
          <span>Only reviews with open reports</span>
        </label>
      </section>

      {notice && (
        <div className="auth-banner is-success mb-4" role="status" aria-live="polite">
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="auth-banner is-error mb-4" role="alert">
          <span>{errorMsg}</span>
        </div>
      )}

      {reviewsQuery.isPending ? (
        <TableSkeleton rows={4} />
      ) : reviewsQuery.isError ? (
        <DashboardState
          state="error"
          title="Could not load seller reviews"
          message={reviewsQuery.error?.message || 'Unable to load seller reviews.'}
          onRetry={() => reviewsQuery.refetch()}
        />
      ) : reviewsQuery.data?.tableAvailable === false ? (
        <DashboardState
          state="empty"
          title="Seller reviews schema unavailable"
          message="Migration 026 tables are not available on this database yet."
        />
      ) : items.length === 0 ? (
        <DashboardState
          state="empty"
          title="No seller reviews found"
          message="No seller reviews match your current filters."
        />
      ) : (
        <div className="grid gap-3">
          {items.map((rev) => (
            <article key={rev.id} className="dash-card grid gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="grid gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm text-[var(--aw-navy)]">{rev.storeName}</strong>
                    <span className="text-xs text-[var(--aw-grey)]">/{rev.storeSlug}</span>
                    <StatusBadge status={rev.status} />
                    <span className="sr-your-stars" aria-label={`${rev.rating} out of 5 stars`}>
                      {renderStars(rev.rating)}
                    </span>
                    <span className="text-xs font-semibold text-[var(--aw-slate)]">{rev.rating}/5</span>
                  </div>
                  <div className="text-xs text-[var(--aw-grey)]">
                    By {rev.buyerFullName} ({rev.reviewerLabel}) · {formatDate(rev.createdAt)}
                    {rev.reportCount > 0 ? ` · Reports: ${rev.reportCount} (${rev.openReportCount} open)` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="button button-outline text-xs sr-action-btn"
                    onClick={() => setHistoryReviewId(rev.id)}
                  >
                    <History size={14} aria-hidden="true" /> History
                  </button>
                  {rev.status === 'published' && (
                    <button
                      type="button"
                      className="button button-outline text-xs sr-action-btn"
                      onClick={() => openReviewDialog(rev, 'hidden')}
                    >
                      <EyeOff size={14} aria-hidden="true" /> Hide review
                    </button>
                  )}
                  {rev.status === 'hidden' && (
                    <button
                      type="button"
                      className="button button-outline text-xs sr-action-btn"
                      onClick={() => openReviewDialog(rev, 'published')}
                    >
                      <Eye size={14} aria-hidden="true" /> Restore review
                    </button>
                  )}
                  {rev.status !== 'deleted' && (
                    <button
                      type="button"
                      className="button button-danger-outline text-xs sr-action-btn"
                      onClick={() => openReviewDialog(rev, 'deleted')}
                    >
                      <Trash2 size={14} aria-hidden="true" /> Delete review
                    </button>
                  )}
                </div>
              </div>

              {rev.comment ? (
                <p className="m-0 text-sm text-[var(--aw-slate)]">{rev.comment}</p>
              ) : (
                <p className="m-0 text-xs italic text-[var(--aw-grey)]">No written comment provided.</p>
              )}

              {rev.moderationNote && (
                <p className="m-0 text-xs text-[var(--aw-grey)]">Moderation note: {rev.moderationNote}</p>
              )}

              {rev.response && (
                <div className="rounded-xl border border-slate-200/80 bg-white/60 p-3 grid gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[var(--aw-navy)]">
                      <span>Seller reply</span>
                      <StatusBadge status={rev.response.status} />
                      <span className="font-normal text-[var(--aw-grey)]">{formatDate(rev.response.createdAt)}</span>
                    </div>
                    {rev.response.status === 'published' ? (
                      <button
                        type="button"
                        className="button button-outline text-xs sr-action-btn"
                        onClick={() => openResponseDialog(rev, 'hidden')}
                      >
                        <MessageSquareOff size={14} aria-hidden="true" /> Hide reply
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="button button-outline text-xs sr-action-btn"
                        onClick={() => openResponseDialog(rev, 'published')}
                      >
                        <Eye size={14} aria-hidden="true" /> Restore reply
                      </button>
                    )}
                  </div>
                  <p className="m-0 text-sm text-[var(--aw-slate)]">{rev.response.body}</p>
                  {rev.response.hiddenReason && (
                    <p className="m-0 text-xs text-[var(--aw-grey)]">Hidden reason: {rev.response.hiddenReason}</p>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-3">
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

      <ConfirmDialog
        open={Boolean(dialogTarget)}
        title={dialogTitle}
        message={
          dialogTarget?.kind === 'review' && dialogTarget?.targetStatus === 'deleted'
            ? `Permanently delete this review for ${dialogTarget.storeName}? Deleted reviews cannot be restored.`
            : `Apply moderation action for ${dialogTarget?.storeName || 'this seller'}?`
        }
        confirmLabel={dialogConfirmLabel}
        tone={dialogTarget?.kind === 'review' && dialogTarget?.targetStatus === 'deleted' ? 'danger' : 'default'}
        busy={busy}
        onCancel={() => {
          setDialogTarget(null)
          setDialogNote('')
          setDialogError('')
        }}
        onConfirm={handleConfirmDialog}
      >
        <div className="grid gap-2 mt-2">
          <label className="text-xs font-bold text-[var(--aw-navy)]" htmlFor="admin-mod-note">
            {dialogTarget?.kind === 'response' || dialogTarget?.targetStatus !== 'published'
              ? 'Moderation note (required, min 3 chars)'
              : 'Moderation note (optional)'}
          </label>
          <textarea
            id="admin-mod-note"
            className="dash-input min-h-[84px]"
            maxLength={500}
            value={dialogNote}
            onChange={(e) => setDialogNote(e.target.value)}
            placeholder="Enter plain-text moderation reason…"
            disabled={busy}
          />
          <div className="flex items-center justify-between text-xs text-[var(--aw-grey)]">
            <span>{dialogNote.length}/500</span>
          </div>
          {dialogError && (
            <div className="auth-banner is-error" role="alert">
              <span>{dialogError}</span>
            </div>
          )}
        </div>
      </ConfirmDialog>

      {historyReviewId && (
        <div className="dash-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sr-history-title">
          <div className="dash-modal-card sr-modal-card">
            <div className="sr-modal-head">
              <h2 id="sr-history-title">Moderation History (Review #{historyReviewId})</h2>
              <button
                type="button"
                className="dash-icon-btn sr-modal-close"
                aria-label="Close history drawer"
                onClick={() => setHistoryReviewId(null)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {historyQuery.isPending ? (
              <p className="text-xs text-[var(--aw-grey)]">Loading moderation history…</p>
            ) : historyQuery.isError ? (
              <p className="text-xs text-red-700">{historyQuery.error?.message || 'Failed to load history.'}</p>
            ) : !(historyQuery.data?.items || []).length ? (
              <p className="text-xs text-[var(--aw-grey)]">No moderation events recorded yet.</p>
            ) : (
              <ul className="grid gap-2 m-0 p-0 list-none">
                {historyQuery.data.items.map((ev) => (
                  <li key={ev.id} className="rounded-lg border border-slate-200/80 bg-white/70 p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[var(--aw-navy)]">
                      <span>
                        {ev.actorRole} · {ev.action}
                      </span>
                      <span className="font-normal text-[var(--aw-grey)]">{formatDate(ev.createdAt)}</span>
                    </div>
                    {(ev.fromStatus || ev.toStatus) && (
                      <div className="text-[var(--aw-slate)]">
                        {ev.fromStatus || '—'} → {ev.toStatus || '—'}
                      </div>
                    )}
                    {ev.note && <div className="mt-1 text-[var(--aw-slate)]">Note: {ev.note}</div>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </AdminDashboardLayout>
  )
}
