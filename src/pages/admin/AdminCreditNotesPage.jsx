import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, AlertTriangle, CheckCircle2, Download, Eye, RotateCw, ShieldCheck, XCircle } from 'lucide-react'
import {
  fetchAdminCreditNoteDetail,
  fetchAdminCreditNotePdf,
  fetchAdminCreditNotes,
  gstKeys,
  issueAdminCreditNote,
  openOrDownloadPdfBlob,
  retryAdminCreditNotePdf,
  reviewAdminCreditNoteAdjustment,
} from '@/api/gst.js'
import { ConfirmDialog, DashboardPageHeader, DashboardState, DataTable } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { useDocumentTitle } from '@/hooks/useDocumentTitle.js'
import { AdminDashboardLayout } from '@/layouts/Dashboard/AdminDashboardLayout.jsx'
import { formatINR } from '@/utils/format.js'

export function AdminCreditNotesPage() {
  useDocumentTitle('Credit Notes', 'Manage GST credit notes, review adjustments, inspect discrepancy alerts, and audit history.')
  const { user } = useAuth()
  const userScope = user?.id ?? null
  const queryClient = useQueryClient()

  const [sellerIdFilter, setSellerIdFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [invoiceNumberFilter, setInvoiceNumberFilter] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [reviewTarget, setReviewTarget] = useState(null) // { adjustmentId, decision: 'approve' | 'reject' }
  const [reviewNote, setReviewNote] = useState('')
  const [retryTarget, setRetryTarget] = useState(null)
  const [actionMsg, setActionMsg] = useState('')
  const [actionErr, setActionErr] = useState('')
  const [pdfBusyId, setPdfBusyId] = useState(null)

  const filters = {
    sellerId: sellerIdFilter.trim(),
    status: statusFilter,
    invoiceNumber: invoiceNumberFilter.trim(),
    fromDate,
    toDate,
  }

  const listQuery = useQuery({
    queryKey: gstKeys.adminCreditNotes(filters, userScope),
    queryFn: () => fetchAdminCreditNotes(filters),
    enabled: Boolean(userScope),
    staleTime: 30_000,
    retry: false,
  })

  const detailQuery = useQuery({
    queryKey: gstKeys.adminCreditNoteDetail(selectedId, userScope),
    queryFn: () => fetchAdminCreditNoteDetail(selectedId),
    enabled: Boolean(selectedId && userScope),
    staleTime: 30_000,
  })

  const reviewMutation = useMutation({
    mutationFn: ({ adjustmentId, decision, note }) =>
      reviewAdminCreditNoteAdjustment(adjustmentId, { decision, reviewNote: note }),
    onSuccess: async (_data, vars) => {
      setActionErr('')
      setActionMsg(
        vars.decision === 'approved'
          ? `Adjustment #${vars.adjustmentId} approved.`
          : `Adjustment #${vars.adjustmentId} rejected.`,
      )
      setReviewTarget(null)
      setReviewNote('')
      await queryClient.invalidateQueries({ queryKey: ['gst', 'admin', 'credit-notes'] })
    },
    onError: (e) => {
      setActionMsg('')
      setActionErr(e?.message || 'Unable to review credit note adjustment.')
    },
  })

  const issueMutation = useMutation({
    mutationFn: (adjustmentId) => issueAdminCreditNote(adjustmentId, {}),
    onSuccess: async () => {
      setActionErr('')
      setActionMsg('GST credit note issued successfully.')
      await queryClient.invalidateQueries({ queryKey: ['gst', 'admin', 'credit-notes'] })
    },
    onError: (e) => {
      setActionMsg('')
      setActionErr(e?.message || 'Unable to issue credit note.')
    },
  })

  const retryPdfMutation = useMutation({
    mutationFn: (id) => retryAdminCreditNotePdf(id),
    onSuccess: async () => {
      setActionErr('')
      setActionMsg('Credit note PDF generation retried.')
      setRetryTarget(null)
      await queryClient.invalidateQueries({ queryKey: ['gst', 'admin', 'credit-notes'] })
      if (selectedId) {
        await queryClient.invalidateQueries({ queryKey: gstKeys.adminCreditNoteDetail(selectedId, userScope) })
      }
    },
    onError: (e) => {
      setActionMsg('')
      setActionErr(e?.message || 'Unable to retry credit note PDF generation.')
      setRetryTarget(null)
    },
  })

  async function handleDownloadPdf(id) {
    setActionErr('')
    setPdfBusyId(id)
    try {
      const res = await fetchAdminCreditNotePdf(id)
      openOrDownloadPdfBlob({ ...res, mode: 'download' })
    } catch (e) {
      setActionErr(e?.message || 'Unable to download credit note PDF.')
    } finally {
      setPdfBusyId(null)
    }
  }

  function handleConfirmReview() {
    if (!reviewTarget) return
    const minLen = reviewTarget.requiresResolution ? 10 : 5
    if (reviewNote.trim().length < minLen) {
      setActionErr(`A review note of at least ${minLen} characters is required.`)
      return
    }
    reviewMutation.mutate({
      adjustmentId: reviewTarget.adjustmentId,
      decision: reviewTarget.decision,
      note: reviewNote.trim(),
    })
  }

  const isUnavailable =
    listQuery.isError &&
    (listQuery.error?.status === 503 || listQuery.error?.code === 'gst_credit_notes_unavailable')

  const items = listQuery.data?.items || []
  const adjustments = listQuery.data?.adjustments || []
  const detail = detailQuery.data || null

  const discrepancyAlerts = items.filter(
    (cn) =>
      cn.pdfStatus === 'failed' ||
      cn.statutoryDeadlineWarning ||
      (cn.commercialRefundPaise != null &&
        cn.grandTotalPaise != null &&
        Number(cn.commercialRefundPaise) !== Number(cn.grandTotalPaise)),
  )

  const columns = [
    { key: 'creditNoteNumber', label: 'Credit Note #', render: (row) => <strong>{row.creditNoteNumber}</strong> },
    { key: 'sellerId', label: 'Seller', render: (row) => row.storeName || `Seller #${row.sellerId}` },
    {
      key: 'originalInvoiceNumber',
      label: 'Original Invoice',
      render: (row) => (
        <Link to={`/admin/gst/invoices?search=${encodeURIComponent(row.originalInvoiceNumber || String(row.invoiceId || ''))}`}>
          {row.originalInvoiceNumber || `#${row.invoiceId}`}
        </Link>
      ),
    },
    {
      key: 'issuedAt',
      label: 'Issued',
      render: (row) => (row.issuedAt ? new Date(row.issuedAt).toLocaleDateString() : '—'),
    },
    { key: 'grandTotalPaise', label: 'Credit Total', render: (row) => formatINR(row.grandTotalPaise) },
    { key: 'status', label: 'Status', render: (row) => row.status || 'issued' },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            className="button button-outline"
            style={{ minHeight: 44 }}
            onClick={() => setSelectedId(row.id)}
          >
            <Eye size={14} aria-hidden="true" /> Details
          </button>
          {row.pdfStatus === 'generated' ? (
            <button
              type="button"
              className="button button-outline"
              style={{ minHeight: 44 }}
              disabled={pdfBusyId === row.id}
              onClick={() => handleDownloadPdf(row.id)}
            >
              <Download size={14} aria-hidden="true" /> PDF
            </button>
          ) : (
            <button
              type="button"
              className="button button-outline"
              style={{ minHeight: 44 }}
              onClick={() => setRetryTarget(row)}
            >
              <RotateCw size={14} aria-hidden="true" /> Retry PDF
            </button>
          )}
        </div>
      ),
    },
  ]

  return (
    <AdminDashboardLayout breadcrumbs={[{ label: 'GST & Invoices' }, { label: 'Credit Notes' }]}>
      <DashboardPageHeader
        title="Credit Notes Management"
        subtitle="Filter seller-wise credit notes, review adjustments with maker-checker notes, and inspect audit trails."
      />

      {actionErr && (
        <div className="auth-banner is-error" role="alert">
          <AlertCircle size={17} aria-hidden="true" />
          <span>{actionErr}</span>
        </div>
      )}
      {actionMsg && (
        <div className="auth-banner is-success" role="status">
          <CheckCircle2 size={17} aria-hidden="true" />
          <span>{actionMsg}</span>
        </div>
      )}

      {discrepancyAlerts.length > 0 && (
        <div className="auth-banner is-warning" role="status">
          <AlertTriangle size={17} aria-hidden="true" />
          <span>
            {discrepancyAlerts.length} credit note(s) have discrepancy or PDF attention alerts (refund mismatch, statutory window warning, or failed PDF).
          </span>
        </div>
      )}

      <section className="dash-card" style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          <div style={{ minWidth: 120 }}>
            <label className="auth-label" htmlFor="acn-seller">Seller ID</label>
            <input
              id="acn-seller"
              className="auth-input"
              value={sellerIdFilter}
              onChange={(e) => setSellerIdFilter(e.target.value)}
              placeholder="e.g. 22"
            />
          </div>
          <div style={{ minWidth: 150 }}>
            <label className="auth-label" htmlFor="acn-status">Status</label>
            <select
              id="acn-status"
              className="auth-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="issued">Issued</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div style={{ minWidth: 170, flex: '1 1 170px' }}>
            <label className="auth-label" htmlFor="acn-invoice">Original Invoice #</label>
            <input
              id="acn-invoice"
              className="auth-input"
              value={invoiceNumberFilter}
              onChange={(e) => setInvoiceNumberFilter(e.target.value)}
              placeholder="e.g. GHE/2026/..."
            />
          </div>
          <div>
            <label className="auth-label" htmlFor="acn-from">From Date</label>
            <input
              id="acn-from"
              type="date"
              className="auth-input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div>
            <label className="auth-label" htmlFor="acn-to">To Date</label>
            <input
              id="acn-to"
              type="date"
              className="auth-input"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
        </div>

        {listQuery.isPending && <DashboardState state="loading" title="Loading credit notes" />}
        {isUnavailable && (
          <DashboardState
            state="empty"
            title="GST credit notes are currently unavailable"
            message="This feature is not enabled yet. Credit notes management will activate once GST credit notes are enabled."
          />
        )}
        {listQuery.isError && !isUnavailable && (
          <DashboardState
            state="error"
            title="Could not load credit notes"
            message={listQuery.error?.message || 'Unable to fetch admin credit notes.'}
            onRetry={() => listQuery.refetch()}
          />
        )}
        {listQuery.data && items.length === 0 && (
          <DashboardState
            state="empty"
            title="No credit notes found"
            message="Issued GST credit notes matching your filters will appear here."
          />
        )}
        {items.length > 0 && (
          <DataTable columns={columns} rows={items} getRowKey={(row) => row.id} />
        )}
      </section>

      {!isUnavailable && adjustments.length > 0 && (
        <section className="dash-card" style={{ display: 'grid', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Pending &amp; Recent Adjustments</h2>
          <div style={{ display: 'grid', gap: 10 }}>
            {adjustments.map((adj) => (
              <div
                key={adj.id}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--dash-border-subtle)',
                  fontSize: 13,
                }}
              >
                <div>
                  <strong>Adjustment #{adj.id}</strong> · Invoice #{adj.invoiceId} · {adj.adjustmentType} ({adj.reasonCode})
                  <div style={{ fontSize: 12, color: 'var(--dash-muted)' }}>
                    Computed Credit: <strong>{formatINR(adj.computedCreditPaise)}</strong> · Status: <strong>{adj.status}</strong>
                    {adj.statutoryDeadlineWarning ? ' · Outside statutory window' : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(adj.status === 'requested' || adj.status === 'review_required') && (
                    <>
                      <button
                        type="button"
                        className="button button-outline"
                        style={{ minHeight: 44 }}
                        onClick={() => {
                          setActionErr('')
                          setReviewNote('')
                          setReviewTarget({
                            adjustmentId: adj.id,
                            decision: 'approved',
                            requiresResolution: adj.status === 'review_required',
                          })
                        }}
                      >
                        <ShieldCheck size={14} aria-hidden="true" /> Approve
                      </button>
                      <button
                        type="button"
                        className="button button-outline"
                        style={{ minHeight: 44 }}
                        onClick={() => {
                          setActionErr('')
                          setReviewNote('')
                          setReviewTarget({
                            adjustmentId: adj.id,
                            decision: 'rejected',
                            requiresResolution: false,
                          })
                        }}
                      >
                        <XCircle size={14} aria-hidden="true" /> Reject
                      </button>
                    </>
                  )}
                  {adj.status === 'approved' && (
                    <button
                      type="button"
                      className="button button-navy"
                      style={{ minHeight: 44 }}
                      disabled={issueMutation.isPending}
                      onClick={() => issueMutation.mutate(adj.id)}
                    >
                      Issue Credit Note
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {selectedId && detail && (
        <section className="dash-card" style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>Credit Note {detail.creditNoteNumber}</h2>
            <button
              type="button"
              className="button button-outline"
              style={{ minHeight: 44 }}
              onClick={() => setSelectedId(null)}
            >
              Close
            </button>
          </div>
          <p style={{ margin: 0, fontSize: 13 }}>
            <strong>Original Invoice:</strong>{' '}
            <Link to={`/admin/gst/invoices?search=${encodeURIComponent(detail.originalInvoiceNumber || String(detail.invoiceId || ''))}`}>
              {detail.originalInvoiceNumber || `#${detail.invoiceId}`}
            </Link>{' '}
            · <strong>FY:</strong> {detail.financialYear} · <strong>PDF Status:</strong> {detail.pdfStatus}
          </p>
          <p style={{ margin: 0, fontSize: 13 }}>
            <strong>Taxable:</strong> {formatINR(detail.taxableValuePaise)} ·{' '}
            <strong>Total Tax:</strong> {formatINR(detail.totalTaxPaise)} ·{' '}
            <strong>Grand Total:</strong> {formatINR(detail.grandTotalPaise)}
          </p>
          {(detail.events || detail.auditEvents || []).length > 0 && (
            <div style={{ display: 'grid', gap: 6 }}>
              <strong style={{ fontSize: 13 }}>Adjustment &amp; Audit History</strong>
              {(detail.events || detail.auditEvents).map((ev, idx) => (
                <div key={ev.id || idx} style={{ fontSize: 12, color: 'var(--dash-muted)' }}>
                  {ev.createdAt ? `${new Date(ev.createdAt).toLocaleString()} · ` : ''}
                  <strong>{ev.eventType || ev.action}</strong>
                  {ev.actorRole ? ` (${ev.actorRole})` : ''}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(reviewTarget)}
        title={reviewTarget?.decision === 'approved' ? 'Approve Credit Note Adjustment' : 'Reject Credit Note Adjustment'}
        description="Provide a mandatory review note for the GST audit trail."
        confirmLabel={
          reviewMutation.isPending
            ? 'Saving…'
            : reviewTarget?.decision === 'approved'
              ? 'Approve Adjustment'
              : 'Reject Adjustment'
        }
        tone={reviewTarget?.decision === 'rejected' ? 'danger' : 'default'}
        busy={reviewMutation.isPending}
        onConfirm={handleConfirmReview}
        onCancel={() => {
          setReviewTarget(null)
          setReviewNote('')
        }}
      >
        <div style={{ marginTop: 10 }}>
          <label className="auth-label" htmlFor="acn-review-note">Review Note (required)</label>
          <textarea
            id="acn-review-note"
            className="auth-input"
            rows={3}
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            placeholder="Enter approval or rejection justification (min 5 characters)"
            required
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(retryTarget)}
        title="Retry Credit Note PDF Generation"
        description={`Retry generating the encrypted PDF for ${retryTarget?.creditNoteNumber || 'this credit note'}?`}
        confirmLabel={retryPdfMutation.isPending ? 'Retrying…' : 'Retry PDF'}
        busy={retryPdfMutation.isPending}
        onConfirm={() => retryTarget && retryPdfMutation.mutate(retryTarget.id)}
        onCancel={() => setRetryTarget(null)}
      />
    </AdminDashboardLayout>
  )
}
