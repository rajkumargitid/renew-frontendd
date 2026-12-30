import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Download, Eye, FileMinus2, PlusCircle, Printer, RotateCw } from 'lucide-react'
import {
  fetchSellerCreditNoteDetail,
  fetchSellerCreditNotePdf,
  fetchSellerCreditNotes,
  fetchSellerInvoiceDetail,
  fetchSellerInvoices,
  gstKeys,
  openOrDownloadPdfBlob,
  requestSellerCreditNoteAdjustment,
  retrySellerCreditNotePdf,
} from '@/api/gst.js'
import { ConfirmDialog, DashboardPageHeader, DashboardState, DataTable } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { useDocumentTitle } from '@/hooks/useDocumentTitle.js'
import { SellerDashboardLayout } from '@/layouts/Dashboard/SellerDashboardLayout.jsx'
import { formatINR } from '@/utils/format.js'

const ADJUSTMENT_TYPES = [
  { value: 'return', label: 'Customer Return' },
  { value: 'price_correction', label: 'Price Correction' },
  { value: 'tax_rate_correction', label: 'Tax Rate Correction' },
  { value: 'goodwill_tax_adjustment', label: 'Goodwill Tax Adjustment' },
  { value: 'post_invoice_cancellation', label: 'Post-Invoice Cancellation' },
]

export function SellerCreditNotesPage() {
  useDocumentTitle('Credit Notes', 'View issued GST credit notes, eligible invoices, and submit adjustment requests.')
  const { user } = useAuth()
  const userScope = user?.id ?? null
  const queryClient = useQueryClient()

  const [statusFilter, setStatusFilter] = useState('')
  const [invoiceNumberFilter, setInvoiceNumberFilter] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [requestInvoiceId, setRequestInvoiceId] = useState(null)
  const [adjustmentType, setAdjustmentType] = useState('return')
  const [reasonCode, setReasonCode] = useState('CUSTOMER_RETURN')
  const [reasonNote, setReasonNote] = useState('')
  const [lineQtyMap, setLineQtyMap] = useState({})
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [pdfBusyId, setPdfBusyId] = useState(null)

  const filters = {
    status: statusFilter,
    invoiceNumber: invoiceNumberFilter.trim(),
    fromDate,
    toDate,
  }

  const listQuery = useQuery({
    queryKey: gstKeys.sellerCreditNotes(filters, userScope),
    queryFn: () => fetchSellerCreditNotes(filters),
    enabled: Boolean(userScope),
    staleTime: 30_000,
    retry: false,
  })

  const eligibleInvoicesQuery = useQuery({
    queryKey: gstKeys.sellerInvoices({ status: 'issued' }, userScope),
    queryFn: () => fetchSellerInvoices({ status: 'issued' }),
    enabled: Boolean(userScope),
    staleTime: 30_000,
  })

  const detailQuery = useQuery({
    queryKey: gstKeys.sellerCreditNoteDetail(selectedId, userScope),
    queryFn: () => fetchSellerCreditNoteDetail(selectedId),
    enabled: Boolean(selectedId && userScope),
    staleTime: 30_000,
  })

  const requestInvoiceDetailQuery = useQuery({
    queryKey: gstKeys.sellerInvoiceDetail(requestInvoiceId, userScope),
    queryFn: () => fetchSellerInvoiceDetail(requestInvoiceId),
    enabled: Boolean(requestInvoiceId && userScope),
    staleTime: 30_000,
  })

  const requestMutation = useMutation({
    mutationFn: (payload) => requestSellerCreditNoteAdjustment(payload),
    onSuccess: async () => {
      setErr('')
      setMsg('Credit note adjustment request submitted for admin review.')
      setRequestInvoiceId(null)
      setLineQtyMap({})
      setReasonNote('')
      await queryClient.invalidateQueries({ queryKey: ['gst', 'seller', 'credit-notes'] })
    },
    onError: (e) => {
      setMsg('')
      setErr(e?.message || 'Unable to submit credit note adjustment request.')
    },
  })

  const retryPdfMutation = useMutation({
    mutationFn: (id) => retrySellerCreditNotePdf(id),
    onSuccess: async () => {
      setErr('')
      setMsg('Credit note PDF generation retried.')
      await queryClient.invalidateQueries({ queryKey: ['gst', 'seller', 'credit-notes'] })
      if (selectedId) {
        await queryClient.invalidateQueries({ queryKey: gstKeys.sellerCreditNoteDetail(selectedId, userScope) })
      }
    },
    onError: (e) => {
      setMsg('')
      setErr(e?.message || 'Unable to retry credit note PDF generation.')
    },
  })

  async function handlePdfAction(creditNoteId, mode) {
    setErr('')
    setPdfBusyId(creditNoteId)
    try {
      const res = await fetchSellerCreditNotePdf(creditNoteId)
      openOrDownloadPdfBlob({ ...res, mode })
    } catch (e) {
      setErr(e?.message || 'Unable to load credit note PDF.')
    } finally {
      setPdfBusyId(null)
    }
  }

  function handleOpenRequestDialog(invoiceId) {
    setErr('')
    setMsg('')
    setLineQtyMap({})
    setAdjustmentType('return')
    setReasonCode('CUSTOMER_RETURN')
    setReasonNote('')
    setRequestInvoiceId(invoiceId)
  }

  function handleSubmitRequest() {
    const invoiceItems = requestInvoiceDetailQuery.data?.items || []
    const lineAllocations = invoiceItems
      .map((item) => ({
        invoiceItemId: item.id,
        quantity: Number(lineQtyMap[item.id] || 0),
      }))
      .filter((l) => Number.isInteger(l.quantity) && l.quantity > 0)

    if (lineAllocations.length === 0) {
      setErr('Enter at least one positive item quantity to request a credit note adjustment.')
      return
    }
    if (!reasonCode.trim()) {
      setErr('Reason code is required.')
      return
    }
    if (adjustmentType === 'goodwill_tax_adjustment' && reasonNote.trim().length < 10) {
      setErr('Goodwill tax adjustments require a reason note of at least 10 characters.')
      return
    }
    requestMutation.mutate({
      invoiceId: requestInvoiceId,
      adjustmentType,
      reasonCode: reasonCode.trim(),
      reasonNote: reasonNote.trim(),
      lineAllocations,
    })
  }

  const isUnavailable =
    listQuery.isError &&
    (listQuery.error?.status === 503 || listQuery.error?.code === 'gst_credit_notes_unavailable')

  const items = listQuery.data?.items || []
  const eligibleAdjustments = listQuery.data?.adjustments || []
  const eligibleInvoices = eligibleInvoicesQuery.data?.items || []
  const detail = detailQuery.data || null

  const columns = [
    { key: 'creditNoteNumber', label: 'Credit Note #', render: (row) => <strong>{row.creditNoteNumber}</strong> },
    {
      key: 'originalInvoiceNumber',
      label: 'Original Invoice',
      render: (row) => row.originalInvoiceNumber || `#${row.invoiceId}`,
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
            <>
              <button
                type="button"
                className="button button-outline"
                style={{ minHeight: 44 }}
                disabled={pdfBusyId === row.id}
                onClick={() => handlePdfAction(row.id, 'download')}
              >
                <Download size={14} aria-hidden="true" /> Download
              </button>
              <button
                type="button"
                className="button button-outline"
                style={{ minHeight: 44 }}
                disabled={pdfBusyId === row.id}
                onClick={() => handlePdfAction(row.id, 'print')}
              >
                <Printer size={14} aria-hidden="true" /> Print
              </button>
            </>
          ) : (
            <button
              type="button"
              className="button button-outline"
              style={{ minHeight: 44 }}
              disabled={retryPdfMutation.isPending}
              onClick={() => retryPdfMutation.mutate(row.id)}
            >
              <RotateCw size={14} aria-hidden="true" /> Retry PDF
            </button>
          )}
        </div>
      ),
    },
  ]

  return (
    <SellerDashboardLayout breadcrumbs={[{ label: 'Credit Notes' }]}>
      <DashboardPageHeader
        title="Credit Notes"
        subtitle="Review issued GST credit notes, track adjustment status, and request new credit note adjustments."
      />

      {err && (
        <div className="auth-banner is-error" role="alert">
          <AlertCircle size={17} aria-hidden="true" />
          <span>{err}</span>
        </div>
      )}
      {msg && (
        <div className="auth-banner is-success" role="status">
          <CheckCircle2 size={17} aria-hidden="true" />
          <span>{msg}</span>
        </div>
      )}

      <section className="dash-card" style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          <div style={{ minWidth: 150 }}>
            <label className="auth-label" htmlFor="scn-status">Status</label>
            <select
              id="scn-status"
              className="auth-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="issued">Issued</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div style={{ minWidth: 180, flex: '1 1 180px' }}>
            <label className="auth-label" htmlFor="scn-invoice">Original Invoice #</label>
            <input
              id="scn-invoice"
              className="auth-input"
              value={invoiceNumberFilter}
              onChange={(e) => setInvoiceNumberFilter(e.target.value)}
              placeholder="e.g. GHE/2026/..."
            />
          </div>
          <div>
            <label className="auth-label" htmlFor="scn-from">From Date</label>
            <input
              id="scn-from"
              type="date"
              className="auth-input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div>
            <label className="auth-label" htmlFor="scn-to">To Date</label>
            <input
              id="scn-to"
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
            message="This feature is not enabled yet. Credit notes will appear here once GST credit note issuance is activated."
          />
        )}
        {listQuery.isError && !isUnavailable && (
          <DashboardState
            state="error"
            title="Could not load credit notes"
            message={listQuery.error?.message || 'Unable to fetch seller credit notes.'}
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

      {!isUnavailable && (
        <section className="dash-card" style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileMinus2 size={18} aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: 16 }}>Eligible Invoices &amp; Adjustments</h2>
          </div>
          {eligibleAdjustments.length > 0 && (
            <div style={{ display: 'grid', gap: 8 }}>
              <strong style={{ fontSize: 13 }}>Pending / Recent Adjustments</strong>
              {eligibleAdjustments.map((adj) => (
                <div
                  key={adj.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid var(--dash-border-subtle)',
                    fontSize: 13,
                  }}
                >
                  <span>
                    Adjustment #{adj.id} · Invoice #{adj.invoiceId} · {adj.adjustmentType} ({adj.reasonCode})
                  </span>
                  <strong>{adj.status}</strong>
                </div>
              ))}
            </div>
          )}
          {eligibleInvoices.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--dash-muted)' }}>
              No issued invoices available for credit note adjustment requests.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {eligibleInvoices.map((inv) => (
                <div
                  key={inv.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid var(--dash-border-subtle)',
                    fontSize: 13,
                  }}
                >
                  <div>
                    <strong>{inv.invoiceNumber}</strong> · Total {formatINR(inv.grandTotalPaise)}
                  </div>
                  <button
                    type="button"
                    className="button button-outline"
                    style={{ minHeight: 44 }}
                    onClick={() => handleOpenRequestDialog(inv.id)}
                  >
                    <PlusCircle size={14} aria-hidden="true" /> Request Adjustment
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {selectedId && detail && (
        <section className="dash-card" style={{ display: 'grid', gap: 10 }}>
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
            <strong>Original Invoice:</strong> {detail.originalInvoiceNumber || `#${detail.invoiceId}`} ·{' '}
            <strong>FY:</strong> {detail.financialYear} · <strong>Status:</strong> {detail.status}
          </p>
          <p style={{ margin: 0, fontSize: 13 }}>
            <strong>Taxable:</strong> {formatINR(detail.taxableValuePaise)} ·{' '}
            <strong>Total Tax:</strong> {formatINR(detail.totalTaxPaise)} ·{' '}
            <strong>Grand Total:</strong> {formatINR(detail.grandTotalPaise)}
          </p>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(requestInvoiceId)}
        title="Request Credit Note Adjustment"
        description="Specify item quantities and reason. Tax and credit totals are calculated server-side from the original invoice."
        confirmLabel={requestMutation.isPending ? 'Submitting…' : 'Submit Request'}
        busy={requestMutation.isPending}
        onConfirm={handleSubmitRequest}
        onCancel={() => setRequestInvoiceId(null)}
      >
        <div style={{ display: 'grid', gap: 12, marginTop: 10 }}>
          <div>
            <label className="auth-label" htmlFor="cn-adj-type">Adjustment Type</label>
            <select
              id="cn-adj-type"
              className="auth-input"
              value={adjustmentType}
              onChange={(e) => setAdjustmentType(e.target.value)}
            >
              {ADJUSTMENT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="auth-label" htmlFor="cn-reason-code">Reason Code</label>
            <input
              id="cn-reason-code"
              className="auth-input"
              value={reasonCode}
              onChange={(e) => setReasonCode(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="auth-label" htmlFor="cn-reason-note">Reason Note</label>
            <textarea
              id="cn-reason-note"
              className="auth-input"
              rows={2}
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
              placeholder="Explain the return or correction reason"
            />
          </div>
          {requestInvoiceDetailQuery.isPending && (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--dash-muted)' }}>Loading invoice items…</p>
          )}
          {(requestInvoiceDetailQuery.data?.items || []).map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid var(--dash-border-subtle)',
                fontSize: 13,
              }}
            >
              <span>
                {item.titleSnapshot} (Max qty: {item.quantity})
              </span>
              <input
                type="number"
                min={0}
                max={item.quantity}
                aria-label={`Quantity for ${item.titleSnapshot}`}
                className="auth-input"
                style={{ width: 90, minHeight: 44 }}
                value={lineQtyMap[item.id] ?? ''}
                onChange={(e) => setLineQtyMap((prev) => ({ ...prev, [item.id]: e.target.value }))}
              />
            </div>
          ))}
        </div>
      </ConfirmDialog>
    </SellerDashboardLayout>
  )
}
