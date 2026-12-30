import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Download, Eye, Printer, ReceiptText, RotateCw } from 'lucide-react'
import {
  fetchSellerInvoiceDetail,
  fetchSellerInvoicePdf,
  fetchSellerInvoices,
  gstKeys,
  openOrDownloadPdfBlob,
  recordSellerEwayBill,
  retrySellerInvoicePdf,
} from '@/api/gst.js'
import { AuthField } from '@/components/auth/AuthField.jsx'
import { DashboardPageHeader, DashboardState, DataTable } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { useDocumentTitle } from '@/hooks/useDocumentTitle.js'
import { SellerDashboardLayout } from '@/layouts/Dashboard/SellerDashboardLayout.jsx'
import { formatINR } from '@/utils/format.js'

export function SellerInvoicesPage() {
  useDocumentTitle('My Invoices', 'View issued seller tax invoices, GST breakups, and manual e-way bill details.')
  const { user } = useAuth()
  const userScope = user?.id ?? null
  const queryClient = useQueryClient()

  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [ewayBillNo, setEwayBillNo] = useState('')
  const [validUntil, setValidUntil] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [pdfBusyId, setPdfBusyId] = useState(null)

  async function handlePdfAction(invoiceId, mode) {
    setErr('')
    setPdfBusyId(invoiceId)
    try {
      const res = await fetchSellerInvoicePdf(invoiceId)
      openOrDownloadPdfBlob({ ...res, mode })
    } catch (e) {
      setErr(e?.message || 'Unable to load invoice PDF.')
    } finally {
      setPdfBusyId(null)
    }
  }

  const filters = { status: statusFilter, search: search.trim() }

  const listQuery = useQuery({
    queryKey: gstKeys.sellerInvoices(filters, userScope),
    queryFn: () => fetchSellerInvoices(filters),
    enabled: Boolean(userScope),
    staleTime: 30_000,
  })

  const detailQuery = useQuery({
    queryKey: gstKeys.sellerInvoiceDetail(selectedId, userScope),
    queryFn: () => fetchSellerInvoiceDetail(selectedId),
    enabled: Boolean(selectedId && userScope),
    staleTime: 30_000,
  })

  const ewayMutation = useMutation({
    mutationFn: ({ invoiceId, payload }) => recordSellerEwayBill(invoiceId, payload),
    onSuccess: async () => {
      setErr('')
      setMsg('Manual e-way bill details recorded (not government-verified).')
      setEwayBillNo('')
      setValidUntil('')
      await queryClient.invalidateQueries({ queryKey: gstKeys.sellerInvoiceDetail(selectedId, userScope) })
    },
    onError: (e) => {
      setMsg('')
      setErr(e?.message || 'Unable to record e-way bill details.')
    },
  })

  const retryPdfMutation = useMutation({
    mutationFn: (invoiceId) => retrySellerInvoicePdf(invoiceId),
    onSuccess: async () => {
      setErr('')
      setMsg('Invoice PDF generation retried.')
      await queryClient.invalidateQueries({ queryKey: gstKeys.sellerInvoices(filters, userScope) })
      if (selectedId) {
        await queryClient.invalidateQueries({ queryKey: gstKeys.sellerInvoiceDetail(selectedId, userScope) })
      }
    },
    onError: (e) => {
      setMsg('')
      setErr(e?.message || 'Unable to retry invoice PDF generation.')
    },
  })

  const items = listQuery.data?.items || []
  const detail = detailQuery.data || null
  const ewayRules = detail?.ewayBillRules || null

  function handleSaveEway(e) {
    e.preventDefault()
    setErr('')
    setMsg('')
    if (ewayRules?.pattern && !new RegExp(ewayRules.pattern).test(ewayBillNo.trim())) {
      setErr(`Enter a valid ${ewayRules.digitLength}-digit e-way bill number.`)
      return
    }
    if (!ewayBillNo.trim()) {
      setErr('Enter an e-way bill number.')
      return
    }
    if (!validUntil) {
      setErr('Enter the e-way bill valid-until date and time.')
      return
    }
    ewayMutation.mutate({ invoiceId: selectedId, payload: { ewayBillNo: ewayBillNo.trim(), validUntil } })
  }

  return (
    <SellerDashboardLayout breadcrumbs={[{ label: 'My Invoices' }]}>
      <DashboardPageHeader
        title="My Invoices"
        description="View tax invoices issued for your seller sub-orders, GST tax breakups, and manual e-way bill entries."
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

      <section className="dash-panel" aria-labelledby="seller-invoices-heading">
        <div className="dash-panel-header">
          <h2 id="seller-invoices-heading">
            <ReceiptText size={17} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} aria-hidden="true" />
            Issued Invoices ({listQuery.data?.total ?? items.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              aria-label="Search my invoices"
              className="auth-input"
              placeholder="Invoice # or suborder #…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Filter my invoices by status"
              className="auth-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="issued">Issued</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        {listQuery.isPending && <DashboardState state="loading" title="Loading your invoices" />}
        {listQuery.isError && (
          <DashboardState state="error" title="Could not load invoices" onRetry={() => listQuery.refetch()} />
        )}
        {listQuery.data && items.length === 0 && (
          <DashboardState
            state="empty"
            title="No invoices issued yet"
            message="Invoices issued from packed seller orders will appear here."
          />
        )}
        {listQuery.data && items.length > 0 && (
          <DataTable
            getRowKey={(r) => r.id}
            columns={[
              { key: 'num', header: 'Invoice #', render: (r) => <strong>{r.invoiceNumber}</strong> },
              { key: 'sub', header: 'Suborder', render: (r) => r.suborderNo },
              { key: 'taxable', header: 'Taxable', render: (r) => formatINR(r.taxableValuePaise) },
              { key: 'gst', header: 'GST', render: (r) => formatINR(r.totalTaxPaise) },
              { key: 'total', header: 'Total', render: (r) => <strong>{formatINR(r.grandTotalPaise)}</strong> },
              { key: 'status', header: 'Status', render: (r) => <span className="dash-status-pill is-approved">{r.invoiceStatus}</span> },
              { key: 'pdf', header: 'PDF', render: (r) => <span className={`dash-status-pill ${r.pdfStatus === 'generated' ? 'is-approved' : 'is-warning'}`}>{r.pdfStatus}</span> },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <button
                      type="button"
                      className="button button-outline"
                      style={{ minHeight: 44 }}
                      onClick={() => setSelectedId(r.id)}
                    >
                      View
                    </button>
                    {r.pdfStatus === 'generated' && (
                      <>
                        <button
                          type="button"
                          className="button button-outline"
                          style={{ minHeight: 44 }}
                          disabled={pdfBusyId === r.id}
                          onClick={() => handlePdfAction(r.id, 'download')}
                        >
                          <Download size={14} aria-hidden="true" /> Download PDF
                        </button>
                        <button
                          type="button"
                          className="button button-outline"
                          style={{ minHeight: 44 }}
                          disabled={pdfBusyId === r.id}
                          onClick={() => handlePdfAction(r.id, 'print')}
                        >
                          <Printer size={14} aria-hidden="true" /> Print
                        </button>
                      </>
                    )}
                  </div>
                ),
              },
            ]}
            rows={items}
          />
        )}
      </section>

      {selectedId && (
        <section className="dash-panel" aria-labelledby="seller-inv-detail-heading">
          <div className="dash-panel-header">
            <h2 id="seller-inv-detail-heading">Invoice &amp; E-Way Bill Details</h2>
            <button type="button" className="button button-outline" style={{ minHeight: 44 }} onClick={() => setSelectedId(null)}>
              Close
            </button>
          </div>

          {detailQuery.isPending && <DashboardState state="loading" title="Loading invoice details" />}
          {detailQuery.isError && (
            <DashboardState state="error" title="Could not load invoice details" onRetry={() => detailQuery.refetch()} />
          )}
          {detail && (
            <div style={{ display: 'grid', gap: 16 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {detail.pdfStatus === 'generated' ? (
                  <>
                    <button type="button" className="button button-outline" style={{ minHeight: 44 }} disabled={pdfBusyId === detail.id} onClick={() => handlePdfAction(detail.id, 'view')}>
                      <Eye size={14} aria-hidden="true" /> View PDF
                    </button>
                    <button type="button" className="button button-outline" style={{ minHeight: 44 }} disabled={pdfBusyId === detail.id} onClick={() => handlePdfAction(detail.id, 'download')}>
                      <Download size={14} aria-hidden="true" /> Download PDF
                    </button>
                    <button type="button" className="button button-outline" style={{ minHeight: 44 }} disabled={pdfBusyId === detail.id} onClick={() => handlePdfAction(detail.id, 'print')}>
                      <Printer size={14} aria-hidden="true" /> Print for Packaging
                    </button>
                  </>
                ) : (
                  <>
                    <span style={{ fontSize: 13, color: 'var(--dash-muted)' }}>
                      PDF status: <strong>{detail.pdfStatus}</strong>
                    </span>
                    {(detail.pdfStatus === 'failed' || detail.pdfStatus === 'not_generated') && detail.invoiceStatus === 'issued' && (
                      <button
                        type="button"
                        className="button button-amber"
                        style={{ minHeight: 44 }}
                        disabled={retryPdfMutation.isPending}
                        onClick={() => retryPdfMutation.mutate(detail.id)}
                      >
                        <RotateCw size={14} aria-hidden="true" /> {retryPdfMutation.isPending ? 'Retrying…' : 'Retry PDF'}
                      </button>
                    )}
                  </>
                )}
              </div>
              <div className="auth-grid-2" style={{ fontSize: 13 }}>
                <div>
                  <p><strong>Invoice #:</strong> {detail.invoiceNumber} (FY {detail.financialYear})</p>
                  <p><strong>Place of Supply:</strong> State {detail.placeOfSupplyStateCode} ({detail.supplyType})</p>
                </div>
                <div>
                  <p><strong>Taxable Value:</strong> {formatINR(detail.taxableValuePaise)}</p>
                  <p><strong>GST Breakup:</strong> CGST {formatINR(detail.cgstPaise)} · SGST {formatINR(detail.sgstPaise)} · UTGST {formatINR(detail.utgstPaise)} · IGST {formatINR(detail.igstPaise)}</p>
                  <p><strong>Invoice Total:</strong> {formatINR(detail.grandTotalPaise)}</p>
                </div>
              </div>

              <div className="dash-subpanel" style={{ padding: 12, borderRadius: 10, border: '1px solid var(--dash-border-subtle)' }}>
                <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>E-Way Bill (Manual Entry Only)</h3>
                {detail.ewayBill ? (
                  <p style={{ fontSize: 13, margin: '0 0 10px' }}>
                    <strong>Recorded E-Way Bill #:</strong> {detail.ewayBill.ewayBillNo} ·{' '}
                    <strong>Valid until:</strong> {new Date(detail.ewayBill.validUntil).toLocaleString()} ·{' '}
                    <em>Manually entered — not government verified</em>
                  </p>
                ) : (
                  <p style={{ fontSize: 13, color: 'var(--dash-muted)', margin: '0 0 10px' }}>
                    No manual e-way bill number recorded yet.
                  </p>
                )}

                <form onSubmit={handleSaveEway} className="auth-grid-2">
                  <AuthField id="s-eway-no" label={ewayRules?.digitLength ? `${ewayRules.digitLength}-digit E-Way Bill number` : 'E-Way Bill number'} required>
                    {({ id }) => (
                      <input
                        id={id}
                        className="auth-input"
                        maxLength={ewayRules?.digitLength || undefined}
                        inputMode="numeric"
                        placeholder={ewayRules?.digitLength ? `${ewayRules.digitLength}-digit e-way bill #` : 'E-way bill #'}
                        value={ewayBillNo}
                        onChange={(e) => setEwayBillNo(e.target.value)}
                      />
                    )}
                  </AuthField>
                  <AuthField id="s-eway-valid" label="Valid until" required>
                    {({ id }) => (
                      <input
                        id={id}
                        type="datetime-local"
                        className="auth-input"
                        value={validUntil}
                        onChange={(e) => setValidUntil(e.target.value)}
                      />
                    )}
                  </AuthField>
                  <div>
                    <button type="submit" className="button button-navy" style={{ minHeight: 44 }} disabled={ewayMutation.isPending}>
                      {ewayMutation.isPending ? 'Saving…' : 'Record Manual E-Way Bill'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </section>
      )}
    </SellerDashboardLayout>
  )
}
