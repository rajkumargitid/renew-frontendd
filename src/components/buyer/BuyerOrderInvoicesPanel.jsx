import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Download, Eye, Printer, ReceiptText } from 'lucide-react'
import {
  correctBuyerOrderBilling,
  fetchBuyerCreditNoteDetail,
  fetchBuyerCreditNotePdf,
  fetchBuyerInvoiceDetail,
  fetchBuyerInvoicePdf,
  fetchBuyerOrderCreditNotes,
  fetchBuyerOrderInvoices,
  gstKeys,
  openOrDownloadPdfBlob,
  validateGstinClient,
} from '@/api/gst.js'
import IndianStateSelect from '@/components/common/IndianStateSelect.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { formatINR } from '@/utils/format.js'

const LOCKED_STATUSES = new Set(['packed', 'shipped', 'delivered', 'completed'])

export function BuyerOrderInvoicesPanel({ orderId, activeOrder }) {
  const { user } = useAuth()
  const userScope = user?.id ?? null
  const queryClient = useQueryClient()

  const [selectedInvoiceId, setSelectedInvoiceId] = useState(null)
  const [selectedCreditNoteId, setSelectedCreditNoteId] = useState(null)
  const [showBillingForm, setShowBillingForm] = useState(false)
  const [billingForm, setBillingForm] = useState({
    isBusinessPurchase: true,
    businessLegalName: '',
    buyerGstin: '',
    sameAsDelivery: true,
    billingAddressLine1: '',
    billingCity: '',
    billingStateCode: '',
    billingPincode: '',
  })
  const [billingMsg, setBillingMsg] = useState('')
  const [billingErr, setBillingErr] = useState('')
  const [pdfBusyId, setPdfBusyId] = useState(null)
  const [pdfErr, setPdfErr] = useState('')
  const [cnPdfBusyId, setCnPdfBusyId] = useState(null)
  const [cnPdfErr, setCnPdfErr] = useState('')

  async function handlePdfAction(invoiceId, mode) {
    setPdfErr('')
    setPdfBusyId(invoiceId)
    try {
      const res = await fetchBuyerInvoicePdf(invoiceId)
      openOrDownloadPdfBlob({ ...res, mode })
    } catch (e) {
      setPdfErr(e?.message || 'Unable to load invoice PDF right now.')
    } finally {
      setPdfBusyId(null)
    }
  }

  async function handleCreditNotePdfAction(creditNoteId, mode) {
    setCnPdfErr('')
    setCnPdfBusyId(creditNoteId)
    try {
      const res = await fetchBuyerCreditNotePdf(creditNoteId)
      openOrDownloadPdfBlob({ ...res, mode })
    } catch (e) {
      setCnPdfErr(e?.message || 'Unable to load credit note PDF right now.')
    } finally {
      setCnPdfBusyId(null)
    }
  }

  const invoicesQuery = useQuery({
    queryKey: gstKeys.buyerOrderInvoices(orderId, userScope),
    queryFn: () => fetchBuyerOrderInvoices(orderId),
    enabled: Boolean(orderId && userScope),
    staleTime: 30_000,
  })

  const detailQuery = useQuery({
    queryKey: gstKeys.buyerInvoiceDetail(selectedInvoiceId, userScope),
    queryFn: () => fetchBuyerInvoiceDetail(selectedInvoiceId),
    enabled: Boolean(selectedInvoiceId && userScope),
    staleTime: 30_000,
  })

  const creditNotesQuery = useQuery({
    queryKey: gstKeys.buyerOrderCreditNotes(orderId, userScope),
    queryFn: () => fetchBuyerOrderCreditNotes(orderId),
    enabled: Boolean(orderId && userScope),
    staleTime: 30_000,
    retry: false,
  })

  const creditNoteDetailQuery = useQuery({
    queryKey: gstKeys.buyerCreditNoteDetail(selectedCreditNoteId, userScope),
    queryFn: () => fetchBuyerCreditNoteDetail(selectedCreditNoteId),
    enabled: Boolean(selectedCreditNoteId && userScope),
    staleTime: 30_000,
  })

  const billingMutation = useMutation({
    mutationFn: (payload) => correctBuyerOrderBilling(orderId, payload),
    onSuccess: async () => {
      setBillingErr('')
      setBillingMsg('Order billing details updated.')
      setShowBillingForm(false)
      await queryClient.invalidateQueries({ queryKey: ['buyer', 'order', orderId] })
    },
    onError: (err) => {
      setBillingMsg('')
      setBillingErr(err?.message || 'Unable to update billing details for this order.')
    },
  })

  const invoices = invoicesQuery.data?.items || []
  const detail = detailQuery.data || null
  const creditNotes = creditNotesQuery.data?.items || []
  const creditNoteDetail = creditNoteDetailQuery.data || null
  const isCreditNotesUnavailable =
    creditNotesQuery.isError &&
    (creditNotesQuery.error?.status === 503 || creditNotesQuery.error?.code === 'gst_credit_notes_unavailable')
  const sellerOrders = activeOrder?.sellerOrders || []
  const hasLockedSuborder = sellerOrders.some((so) => LOCKED_STATUSES.has(so.status))
  const canEditBilling = !hasLockedSuborder && invoices.length === 0

  function handleBillingSubmit(e) {
    e.preventDefault()
    setBillingErr('')
    setBillingMsg('')
    if (billingForm.isBusinessPurchase) {
      if (!billingForm.businessLegalName.trim()) {
        setBillingErr('Enter a business legal name.')
        return
      }
      const check = validateGstinClient(billingForm.buyerGstin)
      if (!check.valid) {
        setBillingErr(check.message)
        return
      }
    }
    billingMutation.mutate({
      ...billingForm,
      businessLegalName: billingForm.businessLegalName.trim(),
      buyerGstin: billingForm.buyerGstin.trim().toUpperCase(),
    })
  }

  return (
    <div className="dash-subpanel" style={{ marginTop: 14, padding: 12, borderRadius: 10, border: '1px solid var(--dash-border-subtle)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <strong style={{ fontSize: 14 }}>
          <ReceiptText size={15} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} aria-hidden="true" />
          Tax Invoices &amp; Billing
        </strong>
        {canEditBilling && (
          <button
            type="button"
            className="button button-outline"
            style={{ minHeight: 44 }}
            onClick={() => setShowBillingForm((v) => !v)}
          >
            {showBillingForm ? 'Cancel Billing Update' : 'Update Billing Details'}
          </button>
        )}
      </div>

      {billingErr && (
        <div className="auth-banner is-error" role="alert" style={{ marginTop: 10 }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>{billingErr}</span>
        </div>
      )}
      {billingMsg && (
        <div className="auth-banner is-success" role="status" style={{ marginTop: 10 }}>
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>{billingMsg}</span>
        </div>
      )}
      {pdfErr && (
        <div className="auth-banner is-error" role="alert" style={{ marginTop: 10 }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>{pdfErr}</span>
        </div>
      )}

      {showBillingForm && (
        <form onSubmit={handleBillingSubmit} className="auth-grid-2" style={{ marginTop: 12 }}>
          <div className="auth-field">
            <label className="auth-label" htmlFor="b-corr-legal">Business legal name</label>
            <input
              id="b-corr-legal"
              className="auth-input"
              value={billingForm.businessLegalName}
              onChange={(e) => setBillingForm({ ...billingForm, businessLegalName: e.target.value })}
              required
            />
          </div>
          <div className="auth-field">
            <label className="auth-label" htmlFor="b-corr-gstin">Buyer GSTIN</label>
            <input
              id="b-corr-gstin"
              className="auth-input"
              maxLength={15}
              value={billingForm.buyerGstin}
              onChange={(e) => setBillingForm({ ...billingForm, buyerGstin: e.target.value.toUpperCase() })}
              required
            />
          </div>
          <div className="auth-field">
            <label className="auth-label" htmlFor="b-corr-state">Billing GST state</label>
            <IndianStateSelect
              id="b-corr-state"
              name="billingStateCode"
              valueFormat="gstCode"
              value={billingForm.billingStateCode}
              onChange={(nextVal) => setBillingForm({ ...billingForm, billingStateCode: nextVal })}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="button button-navy" style={{ minHeight: 44 }} disabled={billingMutation.isPending}>
              {billingMutation.isPending ? 'Saving…' : 'Save Billing Details'}
            </button>
          </div>
        </form>
      )}

      {invoicesQuery.isPending && <p style={{ fontSize: 13, color: 'var(--dash-muted)', marginTop: 10 }}>Checking seller invoices…</p>}
      {invoicesQuery.isError && (
        <p style={{ fontSize: 13, color: 'var(--dash-muted)', marginTop: 10 }}>Invoice details are currently unavailable.</p>
      )}
      {invoicesQuery.data && invoices.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--dash-muted)', marginTop: 10, marginBottom: 0 }}>
          No tax invoices have been issued for this order yet. Seller invoices become available once packed and issued under GST billing.
        </p>
      )}

      {invoices.length > 0 && (
        <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
          {invoices.map((inv) => (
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
                <strong>{inv.storeName || 'Seller'}</strong> · Invoice <strong>{inv.invoiceNumber}</strong> ·{' '}
                <span>{inv.issuedAt ? new Date(inv.issuedAt).toLocaleDateString() : ''}</span>
                <div style={{ fontSize: 12, color: 'var(--dash-muted)' }}>
                  Taxable {formatINR(inv.taxableValuePaise)} · Included GST {formatINR(inv.totalTaxPaise)} · Total{' '}
                  <strong>{formatINR(inv.grandTotalPaise)}</strong> · Status: {inv.invoiceStatus}
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                {inv.pdfStatus === 'generated' ? (
                  <>
                    <button
                      type="button"
                      className="button button-outline"
                      style={{ minHeight: 44 }}
                      disabled={pdfBusyId === inv.id}
                      onClick={() => handlePdfAction(inv.id, 'view')}
                    >
                      <Eye size={14} aria-hidden="true" /> View PDF
                    </button>
                    <button
                      type="button"
                      className="button button-outline"
                      style={{ minHeight: 44 }}
                      disabled={pdfBusyId === inv.id}
                      onClick={() => handlePdfAction(inv.id, 'download')}
                    >
                      <Download size={14} aria-hidden="true" /> Download PDF
                    </button>
                    <button
                      type="button"
                      className="button button-outline"
                      style={{ minHeight: 44 }}
                      disabled={pdfBusyId === inv.id}
                      onClick={() => handlePdfAction(inv.id, 'print')}
                    >
                      <Printer size={14} aria-hidden="true" /> Print Invoice
                    </button>
                  </>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--dash-muted)' }}>
                    {inv.pdfStatus === 'pending' ? 'PDF generating…' : 'PDF unavailable'}
                  </span>
                )}
                <button
                  type="button"
                  className="button button-outline"
                  style={{ minHeight: 44 }}
                  onClick={() => setSelectedInvoiceId(inv.id)}
                >
                  View Invoice
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedInvoiceId && detail && (
        <div style={{ marginTop: 12, padding: 10, borderRadius: 8, border: '1px solid var(--dash-border-subtle)', fontSize: 13 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <strong>Invoice {detail.invoiceNumber} (FY {detail.financialYear})</strong>
            <button type="button" className="button button-outline" style={{ minHeight: 44 }} onClick={() => setSelectedInvoiceId(null)}>
              Close
            </button>
          </div>
          <p style={{ margin: '2px 0' }}><strong>Supplier:</strong> {detail.supplierSnapshot?.legalName} ({detail.supplierGstin})</p>
          <p style={{ margin: '2px 0' }}>
            <strong>Tax Breakup:</strong> CGST {formatINR(detail.cgstPaise)} · SGST {formatINR(detail.sgstPaise)} · UTGST {formatINR(detail.utgstPaise)} · IGST {formatINR(detail.igstPaise)}
          </p>
          <p style={{ margin: '2px 0' }}><strong>Invoice Total:</strong> {formatINR(detail.grandTotalPaise)}</p>
        </div>
      )}

      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--dash-border-subtle)' }}>
        <strong style={{ fontSize: 13 }}>GST Credit Notes</strong>
        {cnPdfErr && (
          <div className="auth-banner is-error" role="alert" style={{ marginTop: 8 }}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>{cnPdfErr}</span>
          </div>
        )}
        {creditNotesQuery.isPending && (
          <p style={{ fontSize: 13, color: 'var(--dash-muted)', marginTop: 8 }}>Loading credit notes…</p>
        )}
        {isCreditNotesUnavailable && (
          <p style={{ fontSize: 13, color: 'var(--dash-muted)', marginTop: 8, marginBottom: 0 }}>
            GST credit notes are currently unavailable.
          </p>
        )}
        {creditNotesQuery.isError && !isCreditNotesUnavailable && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 8 }}>
            <span style={{ fontSize: 13, color: 'var(--dash-muted)' }}>
              {creditNotesQuery.error?.message || 'Could not load credit notes.'}
            </span>
            <button
              type="button"
              className="button button-outline"
              style={{ minHeight: 44 }}
              onClick={() => creditNotesQuery.refetch()}
            >
              Retry
            </button>
          </div>
        )}
        {creditNotesQuery.data && creditNotes.length === 0 && (
          <p style={{ fontSize: 13, color: 'var(--dash-muted)', marginTop: 8, marginBottom: 0 }}>
            No GST credit notes have been issued for this order yet.
          </p>
        )}
        {creditNotes.length > 0 && (
          <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
            {creditNotes.map((cn) => (
              <div
                key={cn.id}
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
                  <strong>{cn.creditNoteNumber}</strong> · Original Invoice:{' '}
                  <strong>{cn.originalInvoiceNumber || `#${cn.invoiceId}`}</strong> ·{' '}
                  <span>{cn.issuedAt ? new Date(cn.issuedAt).toLocaleDateString() : ''}</span>
                  <div style={{ fontSize: 12, color: 'var(--dash-muted)' }}>
                    Credit Total: <strong>{formatINR(cn.grandTotalPaise)}</strong> · Adjustment Status:{' '}
                    <span>{cn.adjustmentStatus || cn.status}</span>
                    {cn.reasonCode ? ` (${cn.reasonCode})` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  {cn.pdfStatus === 'generated' ? (
                    <>
                      <button
                        type="button"
                        className="button button-outline"
                        style={{ minHeight: 44 }}
                        disabled={cnPdfBusyId === cn.id}
                        onClick={() => handleCreditNotePdfAction(cn.id, 'download')}
                      >
                        <Download size={14} aria-hidden="true" /> Download Credit Note
                      </button>
                      <button
                        type="button"
                        className="button button-outline"
                        style={{ minHeight: 44 }}
                        disabled={cnPdfBusyId === cn.id}
                        onClick={() => handleCreditNotePdfAction(cn.id, 'print')}
                      >
                        <Printer size={14} aria-hidden="true" /> Print Credit Note
                      </button>
                    </>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--dash-muted)' }}>
                      {cn.pdfStatus === 'pending' ? 'PDF generating…' : 'PDF unavailable'}
                    </span>
                  )}
                  <button
                    type="button"
                    className="button button-outline"
                    style={{ minHeight: 44 }}
                    onClick={() => setSelectedCreditNoteId(cn.id)}
                  >
                    View Details
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        {selectedCreditNoteId && creditNoteDetail && (
          <div style={{ marginTop: 10, padding: 10, borderRadius: 8, border: '1px solid var(--dash-border-subtle)', fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <strong>Credit Note {creditNoteDetail.creditNoteNumber}</strong>
              <button type="button" className="button button-outline" style={{ minHeight: 44 }} onClick={() => setSelectedCreditNoteId(null)}>
                Close
              </button>
            </div>
            <p style={{ margin: '2px 0' }}>
              <strong>Original Invoice:</strong> {creditNoteDetail.originalInvoiceNumber || `#${creditNoteDetail.invoiceId}`}
            </p>
            <p style={{ margin: '2px 0' }}>
              <strong>Tax Breakup:</strong> CGST {formatINR(creditNoteDetail.cgstPaise)} · SGST {formatINR(creditNoteDetail.sgstPaise)} · UTGST {formatINR(creditNoteDetail.utgstPaise)} · IGST {formatINR(creditNoteDetail.igstPaise)}
            </p>
            <p style={{ margin: '2px 0' }}><strong>Credit Total:</strong> {formatINR(creditNoteDetail.grandTotalPaise)}</p>
          </div>
        )}
      </div>
    </div>
  )
}
