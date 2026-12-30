import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react'
import {
  fetchAdminSellerGstDetail,
  fetchAdminSellerGstQueue,
  gstKeys,
  reviewAdminSellerGst,
} from '@/api/gst.js'
import { ConfirmDialog, DashboardPageHeader, DashboardState, DataTable } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { useDocumentTitle } from '@/hooks/useDocumentTitle.js'
import { AdminDashboardLayout } from '@/layouts/Dashboard/AdminDashboardLayout.jsx'

const TURNOVER_LABELS = {
  unknown: 'Not declared',
  up_to_5cr: 'Up to ₹5 crore',
  above_5cr: 'Above ₹5 crore',
}

const REGISTRY_LABELS = {
  unknown: 'Not verified against registry',
  unregistered: 'Unregistered',
  format_verified: 'Format verified (admin)',
  active: 'Active (registry)',
  suspended: 'Suspended',
  cancelled: 'Cancelled',
}

export function AdminSellerGstQueuePage() {
  useDocumentTitle('Seller GST Verification', 'Review seller GST registrations, turnover declarations, addresses, and platform invoicing authorizations.')
  const { user } = useAuth()
  const userScope = user?.id ?? null
  const queryClient = useQueryClient()

  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selectedSellerId, setSelectedSellerId] = useState(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [confirmDecision, setConfirmDecision] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const queueQuery = useQuery({
    queryKey: gstKeys.adminSellers({ status, search, page }, userScope),
    queryFn: () => fetchAdminSellerGstQueue({ status, search, page, pageSize: 15 }),
    enabled: Boolean(userScope),
    staleTime: 20_000,
  })

  const detailQuery = useQuery({
    queryKey: gstKeys.adminSellerDetail(selectedSellerId, userScope),
    queryFn: () => fetchAdminSellerGstDetail(selectedSellerId),
    enabled: Boolean(userScope && selectedSellerId),
  })

  const reviewMutation = useMutation({
    mutationFn: ({ sellerId, decision, reason }) =>
      reviewAdminSellerGst(sellerId, {
        decision,
        rejectionReason: decision === 'reject' ? reason : null,
      }),
    onSuccess: async (_res, vars) => {
      setError('')
      setMessage(vars.decision === 'approve' ? 'Seller GST settings approved.' : 'Seller GST settings rejected with reason.')
      setConfirmDecision(null)
      setRejectionReason('')
      await queryClient.invalidateQueries({ queryKey: gstKeys.all })
    },
    onError: (err) => {
      setConfirmDecision(null)
      setMessage('')
      setError(err.message || 'Review action failed.')
    },
  })

  const schemaReady = queueQuery.data?.schemaReady !== false
  const items = queueQuery.data?.items || []
  const total = queueQuery.data?.total || 0
  const totalPages = Math.max(1, Math.ceil(total / 15))
  const detail = detailQuery.data

  return (
    <AdminDashboardLayout breadcrumbs={[{ label: 'GST & Invoices' }, { label: 'Seller GST Verification' }]}>
      <DashboardPageHeader
        title="Seller GST Verification"
        description="Verify seller-declared GSTIN format consistency, turnover declarations, addresses, and platform invoicing authorization."
      />

      {queueQuery.data && !schemaReady && (
        <div className="dash-panel" role="status">
          <div className="auth-banner is-warning">
            <ShieldAlert size={18} aria-hidden="true" />
            <span>Migration 027 is not yet applied. Seller GST verification opens once 027_gst_invoice_foundation.sql is executed.</span>
          </div>
        </div>
      )}

      {schemaReady && (
        <div className="dash-form-stack">
          {error && (
            <div className="auth-banner is-error" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          {message && (
            <div className="auth-banner is-success" role="status">
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>{message}</span>
            </div>
          )}

          <section className="dash-panel">
            <div className="dash-filter-bar">
              <input
                type="search"
                aria-label="Search seller GST settings"
                className="auth-input"
                placeholder="Search business, store, or GSTIN…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
              />
              <select
                aria-label="Filter verification status"
                className="auth-input"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value)
                  setPage(1)
                }}
              >
                <option value="">All statuses</option>
                <option value="pending_review">Pending verification</option>
                <option value="approved">Approved</option>
                <option value="rejected">Changes required</option>
                <option value="incomplete">Incomplete</option>
              </select>
            </div>

            {queueQuery.isPending ? (
              <DashboardState state="loading" title="Loading seller GST queue" />
            ) : queueQuery.isError ? (
              <DashboardState
                state="error"
                title="Could not load seller GST queue"
                message={queueQuery.error?.message}
                action={<button type="button" className="button button-navy" onClick={() => queueQuery.refetch()}>Retry</button>}
              />
            ) : (
              <DataTable
                getRowKey={(r) => r.sellerId}
                columns={[
                  {
                    key: 'biz',
                    header: 'Seller / Business',
                    render: (r) => (
                      <div>
                        <div style={{ fontWeight: 700 }}>{r.legalBusinessName}</div>
                        <div style={{ fontSize: 12, color: 'var(--dash-muted)' }}>{r.storeName} · KYC: {r.sellerKycStatus}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'gst',
                    header: 'GSTIN & State',
                    render: (r) => (
                      <span>{r.gstin || 'Unregistered'} {r.gstStateCode ? `(${r.gstStateCode})` : ''}</span>
                    ),
                  },
                  {
                    key: 'registry',
                    header: 'Registry Status',
                    render: (r) => <span>{REGISTRY_LABELS[r.gstRegistryStatus] || r.gstRegistryStatus || 'Not verified'}</span>,
                  },
                  {
                    key: 'status',
                    header: 'Submission Status',
                    render: (r) => <span className={`dash-status-pill is-${r.verificationStatus}`}>{r.verificationStatus}</span>,
                  },
                  {
                    key: 'action',
                    header: 'Action',
                    render: (r) => (
                      <button
                        type="button"
                        className="button button-navy text-xs"
                        onClick={() => {
                          setSelectedSellerId(r.sellerId)
                          setRejectionReason('')
                          setError('')
                        }}
                      >
                        Inspect
                      </button>
                    ),
                  },
                ]}
                rows={items}
                emptyTitle="No seller GST submissions"
                emptyMessage="Sellers who save or submit GST & Invoice Settings appear here."
              />
            )}

            {totalPages > 1 && (
              <div className="dash-pagination">
                <button type="button" className="button button-outline text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </button>
                <span className="text-xs">Page {page} of {totalPages}</span>
                <button type="button" className="button button-outline text-xs" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </button>
              </div>
            )}
          </section>

          {detailQuery.isError && (
            <DashboardState
              state="error"
              title="Could not load seller GST details"
              message={detailQuery.error?.message}
              action={<button type="button" className="button button-navy" onClick={() => detailQuery.refetch()}>Retry</button>}
            />
          )}

          {detail && (
            <section className="dash-panel" aria-labelledby="seller-gst-detail-heading">
              <div className="dash-panel-header">
                <h2 id="seller-gst-detail-heading">{detail.legalBusinessName}</h2>
                <span className={`dash-status-pill is-${detail.verificationStatus}`}>{detail.verificationStatus}</span>
              </div>
              <div className="auth-grid-2">
                <div>
                  <h3>Seller-Declared Details</h3>
                  <p><strong>Store:</strong> {detail.storeName}</p>
                  <p><strong>Registration Type:</strong> {detail.gstRegistrationType}</p>
                  <p><strong>GSTIN:</strong> {detail.gstin || 'None'} ({detail.gstStateCode || '—'})</p>
                  <p><strong>Preceding FY Turnover:</strong> {TURNOVER_LABELS[detail.precedingFyTurnoverBand] || 'Not declared'}</p>
                  <p><strong>Crossed ₹5 Cr Since 2017-18:</strong> {detail.crossed5crSince201718 || 'unknown'}</p>
                  <p><strong>E-invoice Applicability:</strong> {detail.eInvoiceApplicability || 'unknown'}</p>
                  <p><strong>E-invoice Declaration Date:</strong> {detail.einvoiceDeclaredAt ? new Date(detail.einvoiceDeclaredAt).toLocaleString() : 'Not declared'}</p>
                  <p><strong>Submitted At:</strong> {detail.submittedAt ? new Date(detail.submittedAt).toLocaleString() : 'Not submitted'}</p>
                  <p><strong>Platform Authorized:</strong> {detail.platformInvoiceAuthorized ? 'Yes' : 'No'}</p>
                </div>
                <div>
                  <h3>Addresses & Verification Record</h3>
                  <p><strong>Registered Address:</strong> {detail.registeredAddressLine1}{detail.registeredAddressLine2 ? `, ${detail.registeredAddressLine2}` : ''}, {detail.registeredCity}{detail.registeredDistrict ? `, ${detail.registeredDistrict}` : ''}, {detail.registeredState} - {detail.registeredPincode}</p>
                  {detail.hasSeparateDispatchAddress && (
                    <p><strong>Dispatch Address:</strong> {detail.dispatchAddressLine1}, {detail.dispatchCity}, {detail.dispatchState} ({detail.dispatchStateCode}) - {detail.dispatchPincode}</p>
                  )}
                  <p><strong>Authorized Signatory:</strong> {detail.authorizedSignatoryName}</p>
                  <p><strong>Registry Status (Admin/Verified):</strong> {REGISTRY_LABELS[detail.gstRegistryStatus] || detail.gstRegistryStatus || 'Not verified'}</p>
                  <p><strong>Previous Verification Date:</strong> {detail.lastVerifiedAt ? new Date(detail.lastVerifiedAt).toLocaleString() : 'Never verified'}</p>
                  <p><strong>Next Verification Due:</strong> {detail.nextVerificationDueAt ? new Date(detail.nextVerificationDueAt).toLocaleDateString() : 'Not scheduled'}</p>
                </div>
              </div>

              {detail.verificationStatus !== 'incomplete' && (
                <div style={{ marginTop: 16, display: 'grid', gap: 12 }}>
                  <label htmlFor="admin-gst-reject-reason" className="auth-label">
                    Rejection reason (required when rejecting, min 5 chars)
                  </label>
                  <textarea
                    id="admin-gst-reject-reason"
                    className="auth-input"
                    rows={2}
                    placeholder="Specify what the seller must correct…"
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                  />
                  <div className="dash-actions-bar">
                    <button
                      type="button"
                      className="button button-amber"
                      disabled={reviewMutation.isPending}
                      onClick={() => setConfirmDecision('approve')}
                    >
                      Approve GST Settings
                    </button>
                    <button
                      type="button"
                      className="button button-outline"
                      disabled={reviewMutation.isPending || rejectionReason.trim().length < 5}
                      onClick={() => setConfirmDecision('reject')}
                    >
                      Reject with Reason
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDecision)}
        title={confirmDecision === 'approve' ? 'Approve seller GST settings?' : 'Reject seller GST settings?'}
        message={
          confirmDecision === 'approve'
            ? `Approve GST configuration for "${detail?.legalBusinessName}"?`
            : `Reject "${detail?.legalBusinessName}" with reason: "${rejectionReason}"?`
        }
        confirmLabel={confirmDecision === 'approve' ? 'Approve' : 'Reject'}
        tone={confirmDecision === 'approve' ? 'default' : 'danger'}
        isPending={reviewMutation.isPending}
        onCancel={() => setConfirmDecision(null)}
        onConfirm={() =>
          reviewMutation.mutate({
            sellerId: detail.sellerId,
            decision: confirmDecision,
            reason: rejectionReason.trim(),
          })
        }
      />
    </AdminDashboardLayout>
  )
}
