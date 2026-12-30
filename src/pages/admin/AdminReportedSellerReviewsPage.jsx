import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, EyeOff } from 'lucide-react'
import { fetchAdminSellerReports, resolveAdminSellerReport } from '@/api/reviews.js'
import { ConfirmDialog, DashboardPageHeader, DashboardState, TableSkeleton } from '@/components/shared/DashboardPrimitives.jsx'
import { StatusBadge } from '@/components/shared/StatusBadge.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { AdminDashboardLayout } from '@/layouts/Dashboard/AdminDashboardLayout.jsx'
import { formatDate } from '@/utils/format.js'

const REPORT_TABS = [
  { key: 'open', label: 'Open' },
  { key: 'reviewed', label: 'Reviewed' },
  { key: 'dismissed', label: 'Dismissed' },
]

export function AdminReportedSellerReviewsPage() {
  const { user } = useAuth()
  const adminScope = user?.id ?? null
  const queryClient = useQueryClient()

  const [statusTab, setStatusTab] = useState('open')
  const [page, setPage] = useState(1)
  const [notice, setNotice] = useState('')
  const [dialogTarget, setDialogTarget] = useState(null) // { report, status: 'dismissed'|'reviewed', hideReview: boolean }
  const [resolutionNote, setResolutionNote] = useState('')
  const [dialogError, setDialogError] = useState('')

  const reportsQuery = useQuery({
    queryKey: ['admin', 'seller-review-reports', adminScope, { status: statusTab, page }],
    queryFn: () => fetchAdminSellerReports({ page, pageSize: 10, status: statusTab }),
    enabled: Boolean(adminScope),
  })

  const resolveMutation = useMutation({
    mutationFn: ({ reportId, status, resolutionNote: note, hideReview }) =>
      resolveAdminSellerReport(reportId, { status, resolutionNote: note, hideReview }),
    onSuccess: (_data, vars) => {
      setDialogTarget(null)
      setResolutionNote('')
      setDialogError('')
      setNotice(
        vars.hideReview
          ? 'Report resolved and seller review hidden.'
          : `Report marked as ${vars.status}.`,
      )
      queryClient.invalidateQueries({ queryKey: ['admin', 'seller-review-reports'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'seller-reviews'] })
      queryClient.invalidateQueries({ queryKey: ['public-seller-profile'] })
      queryClient.invalidateQueries({ queryKey: ['public-seller-reviews'] })
    },
    onError: (err) => {
      setDialogError(err?.message || 'Could not resolve report.')
    },
  })

  function openResolveDialog(report, status, hideReview) {
    setDialogError('')
    setResolutionNote('')
    setDialogTarget({ report, status, hideReview })
  }

  function handleConfirm() {
    if (!dialogTarget) return
    const trimmed = resolutionNote.trim()
    if (trimmed.length < 3) {
      setDialogError('Resolution note must be at least 3 characters.')
      return
    }
    if (/<[^>]*>/.test(trimmed)) {
      setDialogError('Plain text only; HTML tags are not allowed.')
      return
    }
    resolveMutation.mutate({
      reportId: dialogTarget.report.id,
      status: dialogTarget.status,
      resolutionNote: trimmed,
      hideReview: dialogTarget.hideReview,
    })
  }

  const items = reportsQuery.data?.items || []
  const pagination = reportsQuery.data?.pagination || { page: 1, totalPages: 1, total: 0 }

  return (
    <AdminDashboardLayout breadcrumbs={[{ label: 'Reported Reviews' }]}>
      <DashboardPageHeader
        title="Reported Seller Reviews"
        description="Review seller-flagged buyer reviews, dismiss unfounded flags, or hide violating reviews in one action."
      />

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Report status tabs">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={statusTab === tab.key}
            className={`button text-xs sr-action-btn ${statusTab === tab.key ? 'button-navy' : 'button-outline'}`}
            onClick={() => {
              setStatusTab(tab.key)
              setPage(1)
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="auth-banner is-success mb-4" role="status" aria-live="polite">
          <span>{notice}</span>
        </div>
      )}

      {reportsQuery.isPending ? (
        <TableSkeleton rows={4} />
      ) : reportsQuery.isError ? (
        <DashboardState
          state="error"
          title="Could not load reported reviews"
          message={reportsQuery.error?.message || 'Unable to load reported reviews.'}
          onRetry={() => reportsQuery.refetch()}
        />
      ) : reportsQuery.data?.tableAvailable === false ? (
        <DashboardState
          state="empty"
          title="Seller reviews schema unavailable"
          message="Migration 026 tables are not available on this database yet."
        />
      ) : items.length === 0 ? (
        <DashboardState
          state="empty"
          title={`No ${statusTab} reports`}
          message={`There are no ${statusTab} seller review reports right now.`}
        />
      ) : (
        <div className="grid gap-3">
          {items.map((rep) => (
            <article key={rep.id} className="dash-card grid gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="grid gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm text-[var(--aw-navy)]">{rep.seller.storeName}</strong>
                    <span className="text-xs text-[var(--aw-grey)]">/{rep.seller.storeSlug}</span>
                    <StatusBadge status={rep.status} />
                    <span className="text-xs font-semibold text-[var(--aw-slate)]">Reason: {rep.reason}</span>
                  </div>
                  <div className="text-xs text-[var(--aw-grey)]">Reported {formatDate(rep.createdAt)}</div>
                </div>

                {rep.status === 'open' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="button button-outline text-xs sr-action-btn"
                      onClick={() => openResolveDialog(rep, 'dismissed', false)}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" /> Dismiss report
                    </button>
                    <button
                      type="button"
                      className="button button-amber text-xs sr-action-btn"
                      onClick={() => openResolveDialog(rep, 'reviewed', true)}
                    >
                      <EyeOff size={14} aria-hidden="true" /> Hide review and resolve
                    </button>
                  </div>
                )}
              </div>

              {rep.details && <p className="m-0 text-xs text-[var(--aw-slate)]">Seller details: {rep.details}</p>}

              <div className="rounded-xl border border-slate-200/80 bg-white/60 p-3 grid gap-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <strong className="text-[var(--aw-navy)]">
                    Reported review ({rep.review.rating}/5) by {rep.review.buyerFullName}
                  </strong>
                  <StatusBadge status={rep.review.status} />
                </div>
                <p className="m-0 text-sm text-[var(--aw-slate)]">
                  {rep.review.comment || 'No written comment provided.'}
                </p>
              </div>

              {rep.resolutionNote && (
                <p className="m-0 text-xs text-[var(--aw-grey)]">Resolution note: {rep.resolutionNote}</p>
              )}
            </article>
          ))}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-xs text-[var(--aw-grey)]">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} reports)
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
        title={dialogTarget?.hideReview ? 'Hide review and resolve report' : 'Dismiss report'}
        message={
          dialogTarget?.hideReview
            ? `Hide this review for ${dialogTarget?.report?.seller?.storeName} and mark the report reviewed?`
            : `Dismiss this report for ${dialogTarget?.report?.seller?.storeName}?`
        }
        confirmLabel={dialogTarget?.hideReview ? 'Hide review and resolve' : 'Dismiss report'}
        busy={resolveMutation.isPending}
        onCancel={() => {
          setDialogTarget(null)
          setResolutionNote('')
          setDialogError('')
        }}
        onConfirm={handleConfirm}
      >
        <div className="grid gap-2 mt-2">
          <label className="text-xs font-bold text-[var(--aw-navy)]" htmlFor="admin-report-note">
            Resolution note (required, min 3 chars)
          </label>
          <textarea
            id="admin-report-note"
            className="dash-input min-h-[84px]"
            maxLength={500}
            value={resolutionNote}
            onChange={(e) => setResolutionNote(e.target.value)}
            placeholder="Enter plain-text resolution note…"
            disabled={resolveMutation.isPending}
          />
          <span className="text-xs text-[var(--aw-grey)]">{resolutionNote.length}/500</span>
          {dialogError && (
            <div className="auth-banner is-error" role="alert">
              <span>{dialogError}</span>
            </div>
          )}
        </div>
      </ConfirmDialog>
    </AdminDashboardLayout>
  )
}
