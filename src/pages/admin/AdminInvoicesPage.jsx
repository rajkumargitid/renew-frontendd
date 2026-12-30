import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Download, Eye, ReceiptText, RotateCw } from 'lucide-react'
import {
  fetchAdminInvoiceDetail,
  fetchAdminInvoiceEvents,
  fetchAdminInvoicePdf,
  fetchAdminInvoices,
  gstKeys,
  openOrDownloadPdfBlob,
  retryAdminInvoicePdf,
} from '@/api/gst.js'
import { ConfirmDialog, DashboardPageHeader, DashboardState, DataTable } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { useDocumentTitle } from '@/hooks/useDocumentTitle.js'
import { AdminDashboardLayout } from '@/layouts/Dashboard/AdminDashboardLayout.jsx'
import { formatINR } from '@/utils/format.js'

export function AdminInvoicesPage() {
  useDocumentTitle('Invoice Management', 'Review seller-issued tax invoices, GST breakups, and audit events.')
  const { user } = useAuth()
  const userScope = user?.id ?? null

  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [retryTarget, setRetryTarget] = useState(null)
  const [actionMsg, setActionMsg] = useState('')
  const [actionErr, setActionErr] = useState('')
  const [pdfBusyId, setPdfBusyId] = useState(null)
  const queryClient = useQueryClient()

  const filters = { status: statusFilter, search: search.trim(), fromDate, toDate }

  const listQuery = useQuery({
    queryKey: gstKeys.adminInvoices(filters, userScope),
    queryFn: () => fetchAdminInvoices(filters),
    enabled: Boolean(userScope),
    staleTime: 30_000,
  })

  const detailQuery = useQuery({
    queryKey: gstKeys.adminInvoiceDetail(selectedId, userScope),
    queryFn: () => fetchAdminInvoiceDetail(selectedId),
    enabled: Boolean(selectedId && userScope),
    staleTime: 30_000,
  })

  const eventsQuery = useQuery({
    queryKey: gstKeys.adminInvoiceEvents(selectedId, userScope),
    queryFn: () => fetchAdminInvoiceEvents(selectedId),
    enabled: Boolean(selectedId && userScope),
    staleTime: 30_000,
  })

  const items = listQuery.data?.items || []
  const detail = detailQuery.data || null
  const events = eventsQuery.data?.items || []

  const retryMutation = useMutation({
    mutationFn: (invoiceId) => retryAdminInvoicePdf(invoiceId),
    onSuccess: async () => {
      setActionErr('')
      setActionMsg('Invoice PDF generation retried successfully.')
      setRetryTarget(null)
      await queryClient.invalidateQueries({ queryKey: gstKeys.adminInvoices(filters, userScope) })
      if (selectedId) {
        await queryClient.invalidateQueries({ queryKey: gstKeys.adminInvoiceDetail(selectedId, userScope) })
        await queryClient.invalidateQueries({ queryKey: gstKeys.adminInvoiceEvents(selectedId, userScope) })
      }
    },
    onError: (err) => {
      setRetryTarget(null)
      setActionMsg('')
      setActionErr(err?.message || 'Unable to retry invoice PDF generation.')
    },
  })

  async function handlePdfAction(invoiceId, mode) {
    setActionErr('')
    setPdfBusyId(invoiceId)
    try {
      const res = await fetchAdminInvoicePdf(invoiceId)
      openOrDownloadPdfBlob({ ...res, mode })
    } catch (err) {
      setActionErr(err?.message || 'Unable to load invoice PDF.')
    } finally {
      setPdfBusyId(null)
    }
  }

  return (
    <AdminDashboardLayout breadcrumbs={[{ label: 'GST & Invoices' }, { label: 'Invoice Management' }]}>
      <DashboardPageHeader
        title="Invoice Management"
        description="Inspect seller-issued tax invoices, GST tax breakups, and immutable invoice lifecycle events."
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

      <section className="dash-panel" aria-labelledby="admin-invoices-heading">
        <div className="dash-panel-header">
          <h2 id="admin-invoices-heading">
            <ReceiptText size={17} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} aria-hidden="true" />
            Issued Invoices ({listQuery.data?.total ?? items.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              aria-label="Search invoices"
              className="auth-input"
              placeholder="Invoice #, order #, or seller…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Filter by invoice status"
              className="auth-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="issued">Issued</option>
              <option value="cancelled">Cancelled</option>
              <option value="superseded">Superseded</option>
            </select>
            <input type="date" aria-label="From date" className="auth-input" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            <input type="date" aria-label="To date" className="auth-input" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>

        {listQuery.isPending && <DashboardState state="loading" title="Loading invoices" />}
        {listQuery.isError && (
          <DashboardState
            state="error"
            title="Could not load invoices"
            message="Please retry loading the invoice list."
            onRetry={() => listQuery.refetch()}
          />
        )}
        {listQuery.data && items.length === 0 && (
          <DashboardState
            state="empty"
            title="No invoices found"
            message="No tax invoices match the selected filters yet."
          />
        )}
        {listQuery.data && items.length > 0 && (
          <DataTable
            getRowKey={(r) => r.id}
            columns={[
              { key: 'num', header: 'Invoice #', render: (r) => <strong>{r.invoiceNumber}</strong> },
              { key: 'seller', header: 'Seller', render: (r) => r.storeName || `Seller #${r.sellerId}` },
              { key: 'order', header: 'Order / Suborder', render: (r) => `${r.orderNo} / ${r.suborderNo}` },
              { key: 'taxable', header: 'Taxable', render: (r) => formatINR(r.taxableValuePaise) },
              { key: 'gst', header: 'GST', render: (r) => formatINR(r.totalTaxPaise) },
              { key: 'total', header: 'Total', render: (r) => <strong>{formatINR(r.grandTotalPaise)}</strong> },
              {
                key: 'status',
                header: 'Status',
                render: (r) => <span className="dash-status-pill is-approved">{r.invoiceStatus}</span>,
              },
              {
                key: 'pdf',
                header: 'PDF',
                render: (r) => (
                  <span className={`dash-status-pill ${r.pdfStatus === 'generated' ? 'is-approved' : r.pdfStatus === 'failed' ? 'is-rejected' : 'is-warning'}`}>
                    {r.pdfStatus || 'not_generated'}
                  </span>
                ),
              },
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
                      Inspect
                    </button>
                    {r.pdfStatus === 'generated' && (
                      <button
                        type="button"
                        className="button button-outline"
                        style={{ minHeight: 44 }}
                        disabled={pdfBusyId === r.id}
                        onClick={() => handlePdfAction(r.id, 'download')}
                      >
                        <Download size={14} aria-hidden="true" /> Download PDF
                      </button>
                    )}
                    {(r.pdfStatus === 'failed' || r.pdfStatus === 'not_generated') && r.invoiceStatus === 'issued' && (
                      <button
                        type="button"
                        className="button button-amber"
                        style={{ minHeight: 44 }}
                        disabled={retryMutation.isPending}
                        onClick={() => setRetryTarget(r)}
                      >
                        <RotateCw size={14} aria-hidden="true" /> Retry PDF
                      </button>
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
        <section className="dash-panel" aria-labelledby="admin-inv-detail-heading">
          <div className="dash-panel-header">
            <h2 id="admin-inv-detail-heading">Invoice Details</h2>
            <button type="button" className="button button-outline" style={{ minHeight: 44 }} onClick={() => setSelectedId(null)}>
              Close
            </button>
          </div>
          {detailQuery.isPending && <DashboardState state="loading" title="Loading invoice details" />}
          {detailQuery.isError && (
            <DashboardState state="error" title="Unable to load invoice details" onRetry={() => detailQuery.refetch()} />
          )}
          {detail && (
            <div style={{ display: 'grid', gap: 16 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <span className={`dash-status-pill ${detail.pdfStatus === 'generated' ? 'is-approved' : detail.pdfStatus === 'failed' ? 'is-rejected' : 'is-warning'}`}>
                  PDF: {detail.pdfStatus}
                </span>
                {detail.pdfStatus === 'generated' && (
                  <>
                    <button type="button" className="button button-outline" style={{ minHeight: 44 }} disabled={pdfBusyId === detail.id} onClick={() => handlePdfAction(detail.id, 'view')}>
                      <Eye size={14} aria-hidden="true" /> View PDF
                    </button>
                    <button type="button" className="button button-outline" style={{ minHeight: 44 }} disabled={pdfBusyId === detail.id} onClick={() => handlePdfAction(detail.id, 'download')}>
                      <Download size={14} aria-hidden="true" /> Download PDF
                    </button>
                  </>
                )}
                {(detail.pdfStatus === 'failed' || detail.pdfStatus === 'not_generated') && detail.invoiceStatus === 'issued' && (
                  <button type="button" className="button button-amber" style={{ minHeight: 44 }} disabled={retryMutation.isPending} onClick={() => setRetryTarget(detail)}>
                    <RotateCw size={14} aria-hidden="true" /> Retry PDF Generation
                  </button>
                )}
              </div>
              {(detail.pdfMetadata?.retryExhausted || Number(detail.pdfMetadata?.retryCount || 0) >= 5) && (
                <div className="auth-banner is-error" role="alert">
                  <AlertCircle size={16} aria-hidden="true" />
                  <span><strong>Retry limit reached:</strong> Automatic/manual PDF retries exhausted ({detail.pdfMetadata?.retryCount ?? 5}/5). Manual intervention required.</span>
                </div>
              )}
              {detail.pdfMetadata?.failureReason && (
                <div className="auth-banner is-error" role="alert">
                  <AlertCircle size={16} aria-hidden="true" />
                  <span><strong>PDF Failure Reason:</strong> {detail.pdfMetadata.failureReason}</span>
                </div>
              )}
              <div className="auth-grid-2" style={{ fontSize: 13 }}>
                <div>
                  <p><strong>Invoice Number:</strong> {detail.invoiceNumber} (FY {detail.financialYear})</p>
                  <p><strong>Supplier:</strong> {detail.supplierSnapshot?.legalName} ({detail.supplierGstin})</p>
                  <p><strong>Place of Supply:</strong> State {detail.placeOfSupplyStateCode} ({detail.supplyType})</p>
                </div>
                <div>
                  <p><strong>Taxable Value:</strong> {formatINR(detail.taxableValuePaise)}</p>
                  <p><strong>Tax Breakup:</strong> CGST {formatINR(detail.cgstPaise)} · SGST {formatINR(detail.sgstPaise)} · UTGST {formatINR(detail.utgstPaise)} · IGST {formatINR(detail.igstPaise)}</p>
                  <p><strong>Grand Total:</strong> {formatINR(detail.grandTotalPaise)}</p>
                </div>
              </div>

              <div>
                <h3 style={{ fontSize: 14, marginBottom: 8 }}>Event History ({events.length})</h3>
                {events.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--dash-muted)' }}>No events recorded.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                    {events.map((ev) => (
                      <li key={ev.id}>
                        <strong>{ev.eventType}</strong> — {new Date(ev.createdAt).toLocaleString()}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(retryTarget)}
        title="Retry invoice PDF generation?"
        message={`Retry generating the encrypted PDF for invoice ${retryTarget?.invoiceNumber || ''}? This will not allocate a new invoice number.`}
        confirmLabel="Retry PDF Generation"
        isLoading={retryMutation.isPending}
        onCancel={() => setRetryTarget(null)}
        onConfirm={() => retryTarget && retryMutation.mutate(retryTarget.id)}
      />
    </AdminDashboardLayout>
  )
}
