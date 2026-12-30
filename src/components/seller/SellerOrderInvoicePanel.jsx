import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Download, Eye, Printer, ReceiptText } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  fetchSellerDispatchEligibility,
  fetchSellerInvoicePdf,
  fetchSellerInvoicePreview,
  gstKeys,
  issueSellerInvoice,
  openOrDownloadPdfBlob,
} from '@/api/gst.js'
import { ConfirmDialog } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { formatINR } from '@/utils/format.js'

function newIdemKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `inv-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function SellerOrderInvoicePanel({ suborderId }) {
  const { user } = useAuth()
  const userScope = user?.id ?? null
  const queryClient = useQueryClient()

  const [showPreview, setShowPreview] = useState(false)
  const [confirmIssue, setConfirmIssue] = useState(false)
  const [idempotencyKey] = useState(() => newIdemKey())
  const [issuedResult, setIssuedResult] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [pdfBusy, setPdfBusy] = useState(false)

  const previewQuery = useQuery({
    queryKey: gstKeys.sellerInvoicePreview(suborderId, userScope),
    queryFn: () => fetchSellerInvoicePreview(suborderId),
    enabled: Boolean(suborderId && userScope && showPreview),
    staleTime: 15_000,
  })

  const dispatchQuery = useQuery({
    queryKey: ['gst', 'seller', 'dispatch-eligibility', userScope, suborderId],
    queryFn: () => fetchSellerDispatchEligibility(suborderId),
    enabled: Boolean(suborderId && userScope),
    staleTime: 15_000,
  })

  async function handlePdfAction(invoiceId, mode) {
    setErrorMsg('')
    setPdfBusy(true)
    try {
      const res = await fetchSellerInvoicePdf(invoiceId)
      openOrDownloadPdfBlob({ ...res, mode })
    } catch (e) {
      setErrorMsg(e?.message || 'Unable to load invoice PDF.')
    } finally {
      setPdfBusy(false)
    }
  }

  const issueMutation = useMutation({
    mutationFn: () => issueSellerInvoice(suborderId, idempotencyKey),
    onSuccess: async (res) => {
      setErrorMsg('')
      setConfirmIssue(false)
      setIssuedResult(res?.invoice || null)
      await queryClient.invalidateQueries({ queryKey: gstKeys.sellerInvoicePreview(suborderId, userScope) })
      await queryClient.invalidateQueries({ queryKey: gstKeys.sellerInvoices({}, userScope) })
    },
    onError: (err) => {
      setConfirmIssue(false)
      setErrorMsg(err?.message || 'Invoice issuance is currently unavailable.')
    },
  })

  const preview = previewQuery.data || null
  const eligibility = preview?.eligibility || null

  return (
    <div className="dash-subpanel" style={{ marginTop: 14, padding: 12, borderRadius: 10, border: '1px solid var(--dash-border-subtle)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <strong style={{ fontSize: 14 }}>
          <ReceiptText size={15} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} aria-hidden="true" />
          Tax Invoice &amp; GST Preview
        </strong>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="button button-outline"
            style={{ minHeight: 44 }}
            onClick={() => setShowPreview((v) => !v)}
          >
            <Eye size={14} aria-hidden="true" /> {showPreview ? 'Hide Invoice Preview' : 'Preview Tax Invoice'}
          </button>
          <Link className="button button-outline" to="/seller/invoices" style={{ minHeight: 44 }}>
            My Invoices
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div className="auth-banner is-error" role="alert" style={{ marginTop: 10 }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {issuedResult && (
        <div className="auth-banner is-success" role="status" style={{ marginTop: 10, justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={16} aria-hidden="true" />
            Issued invoice <strong>{issuedResult.invoiceNumber}</strong> ({formatINR(issuedResult.grandTotalPaise)}) · PDF: {issuedResult.pdfStatus || 'pending'}.
          </span>
          {issuedResult.pdfStatus === 'generated' && (
            <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="button button-outline" style={{ minHeight: 44 }} disabled={pdfBusy} onClick={() => handlePdfAction(issuedResult.id, 'download')}>
                <Download size={14} aria-hidden="true" /> Download PDF
              </button>
              <button type="button" className="button button-outline" style={{ minHeight: 44 }} disabled={pdfBusy} onClick={() => handlePdfAction(issuedResult.id, 'print')}>
                <Printer size={14} aria-hidden="true" /> Print for Packaging
              </button>
            </span>
          )}
        </div>
      )}

      {dispatchQuery.data && !dispatchQuery.data.isLegacyOrder && !dispatchQuery.data.eligible && (
        <div className="auth-banner is-warning" role="status" style={{ marginTop: 10 }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>
            <strong>Dispatch readiness:</strong>{' '}
            {dispatchQuery.data.reasons?.map((r) => r.message).join(' ') || 'Dispatch requirements pending.'}
          </span>
        </div>
      )}

      {showPreview && previewQuery.isPending && (
        <p style={{ fontSize: 13, color: 'var(--dash-muted)', marginTop: 10 }}>Loading invoice preview…</p>
      )}
      {showPreview && previewQuery.isError && (
        <div className="auth-banner is-error" role="alert" style={{ marginTop: 10 }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>Unable to load invoice preview right now.</span>
        </div>
      )}

      {showPreview && preview && (
        <div style={{ marginTop: 12, display: 'grid', gap: 10, fontSize: 13 }}>
          <div className="auth-banner is-warning" role="status" style={{ margin: 0 }}>
            <strong>{preview.bannerLabel || 'Invoice Preview — Not a Tax Invoice'}</strong>
          </div>

          {eligibility && !eligibility.eligible && (
            <p style={{ margin: 0, color: 'var(--dash-muted)' }}>
              <strong>Issuance status:</strong> {eligibility.reason}
            </p>
          )}

          {preview.totals && (
            <div className="auth-grid-2">
              <div>
                <p style={{ margin: '2px 0' }}><strong>Supplier:</strong> {preview.supplier?.legalName} ({preview.supplier?.gstin || 'Unregistered'})</p>
                <p style={{ margin: '2px 0' }}><strong>Place of Supply:</strong> State {preview.placeOfSupplyStateCode} ({preview.supplyType})</p>
              </div>
              <div>
                <p style={{ margin: '2px 0' }}><strong>Taxable Value:</strong> {formatINR(preview.totals.taxableValuePaise)}</p>
                <p style={{ margin: '2px 0' }}><strong>Total GST:</strong> {formatINR(preview.totals.totalGstPaise)}</p>
                <p style={{ margin: '2px 0' }}><strong>Seller Invoice Total:</strong> <strong>{formatINR(preview.totals.grandTotalPaise)}</strong></p>
              </div>
            </div>
          )}

          <div>
            <button
              type="button"
              className="button button-amber"
              style={{ minHeight: 44 }}
              disabled={!eligibility?.eligible || issueMutation.isPending}
              title={!eligibility?.eligible ? eligibility?.reason : 'Issue seller tax invoice'}
              onClick={() => setConfirmIssue(true)}
            >
              {issueMutation.isPending ? 'Issuing…' : 'Issue Tax Invoice'}
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmIssue}
        title="Issue seller tax invoice?"
        message={`Issue an immutable tax invoice for sub-order ${preview?.suborderNo || ''} (${preview?.totals ? formatINR(preview.totals.grandTotalPaise) : ''})? This allocates an official financial-year invoice number.`}
        confirmLabel="Issue Invoice"
        isPending={issueMutation.isPending}
        onCancel={() => setConfirmIssue(false)}
        onConfirm={() => issueMutation.mutate()}
      />
    </div>
  )
}
