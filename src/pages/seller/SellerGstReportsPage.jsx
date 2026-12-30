import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Download, Info } from 'lucide-react'
import {
  exportSellerGstReportCsv,
  fetchSellerGstReconciliation,
  fetchSellerGstReport,
  gstKeys,
} from '@/api/gst.js'
import IndianStateSelect from '@/components/common/IndianStateSelect.jsx'
import { DashboardPageHeader, DashboardState, DataTable } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { useDocumentTitle } from '@/hooks/useDocumentTitle.js'
import { SellerDashboardLayout } from '@/layouts/Dashboard/SellerDashboardLayout.jsx'
import { formatINR } from '@/utils/format.js'

const SELLER_REPORT_OPTIONS = [
  { value: 'sales_register', label: 'Sales Register' },
  { value: 'invoice_register', label: 'Invoice Register' },
  { value: 'credit_note_register', label: 'Credit Note Register' },
  { value: 'rate_wise', label: 'Rate-wise Summary' },
  { value: 'hsn_sac_wise', label: 'HSN / SAC-wise Summary' },
  { value: 'inter_intra_state', label: 'Inter / Intra-state Summary' },
  { value: 'b2b_b2c', label: 'B2B / B2C Summary' },
  { value: 'monthly', label: 'Monthly Summary' },
  { value: 'reconciliation', label: 'Order & Refund Reconciliation' },
]

function getColumnsForReport(reportType) {
  if (reportType === 'sales_register') {
    return [
      { key: 'documentType', label: 'Type', render: (r) => r.documentType },
      { key: 'documentNumber', label: 'Document #', render: (r) => <strong>{r.documentNumber}</strong> },
      { key: 'documentDateIst', label: 'Date (IST)', render: (r) => r.documentDateIst },
      { key: 'originalInvoiceNumber', label: 'Orig. Invoice', render: (r) => r.originalInvoiceNumber || '—' },
      { key: 'buyerType', label: 'Buyer', render: (r) => r.buyerType },
      { key: 'signedTaxablePaise', label: 'Taxable', render: (r) => formatINR(r.signedTaxablePaise) },
      { key: 'signedTotalGstPaise', label: 'GST', render: (r) => formatINR(r.signedTotalGstPaise) },
      { key: 'signedGrandTotalPaise', label: 'Total', render: (r) => formatINR(r.signedGrandTotalPaise) },
    ]
  }
  if (reportType === 'invoice_register' || reportType === 'credit_note_register') {
    return [
      { key: 'documentNumber', label: 'Document #', render: (r) => <strong>{r.documentNumber}</strong> },
      { key: 'documentDateIst', label: 'Date (IST)', render: (r) => r.documentDateIst },
      ...(reportType === 'credit_note_register'
        ? [
            { key: 'originalInvoiceNumber', label: 'Orig. Invoice', render: (r) => r.originalInvoiceNumber || '—' },
            { key: 'originalInvoicePeriod', label: 'Orig. Period', render: (r) => r.originalInvoicePeriod || '—' },
          ]
        : []),
      { key: 'placeOfSupplyStateCode', label: 'State', render: (r) => r.placeOfSupplyStateCode },
      { key: 'buyerType', label: 'Buyer', render: (r) => r.buyerType },
      { key: 'taxableValuePaise', label: 'Taxable', render: (r) => formatINR(r.taxableValuePaise) },
      { key: 'totalTaxPaise', label: 'GST', render: (r) => formatINR(r.totalTaxPaise) },
      { key: 'grandTotalPaise', label: 'Total', render: (r) => formatINR(r.grandTotalPaise) },
    ]
  }
  if (reportType === 'rate_wise' || reportType === 'hsn_sac_wise') {
    return [
      reportType === 'rate_wise'
        ? { key: 'gstRateBps', label: 'GST Rate', render: (r) => `${(Number(r.gstRateBps || 0) / 100).toFixed(2)}%` }
        : { key: 'hsnSacCode', label: 'HSN / SAC', render: (r) => <strong>{r.hsnSacCode} ({r.uqc})</strong> },
      { key: 'netQuantity', label: 'Net Qty', render: (r) => r.netQuantity },
      { key: 'netTaxablePaise', label: 'Net Taxable', render: (r) => formatINR(r.netTaxablePaise) },
      { key: 'netCgstPaise', label: 'CGST', render: (r) => formatINR(r.netCgstPaise) },
      { key: 'netSgstPaise', label: 'SGST', render: (r) => formatINR(r.netSgstPaise) },
      { key: 'netIgstPaise', label: 'IGST', render: (r) => formatINR(r.netIgstPaise) },
      { key: 'netTotalPaise', label: 'Net Total', render: (r) => formatINR(r.netTotalPaise) },
    ]
  }
  if (reportType === 'reconciliation') {
    return [
      { key: 'orderId', label: 'Order #', render: (r) => <strong>#{r.orderId}</strong> },
      { key: 'orderDateIst', label: 'Order Date (IST)', render: (r) => r.orderDateIst },
      { key: 'orderValuePaise', label: 'Order Value', render: (r) => formatINR(r.orderValuePaise) },
      { key: 'invoicedAmountPaise', label: 'Invoiced', render: (r) => formatINR(r.invoicedAmountPaise) },
      { key: 'completedRefundPaise', label: 'Refunds', render: (r) => formatINR(r.completedRefundPaise) },
      { key: 'creditNoteAmountPaise', label: 'Credit Notes', render: (r) => formatINR(r.creditNoteAmountPaise) },
      { key: 'remainingBalancePaise', label: 'Remaining', render: (r) => formatINR(r.remainingBalancePaise) },
      {
        key: 'timingDifferences',
        label: 'Timing Differences',
        render: (r) => (r.timingDifferences?.length ? r.timingDifferences.join(', ') : 'Matched'),
      },
    ]
  }
  return [
    {
      key: 'group',
      label: reportType === 'monthly' ? 'Month (IST)' : reportType === 'b2b_b2c' ? 'Buyer Type' : 'Supply / State',
      render: (r) =>
        reportType === 'monthly'
          ? `${r.istMonth} (${r.financialYear})`
          : reportType === 'b2b_b2c'
            ? r.buyerType
            : `${r.supplyType} · ${r.placeOfSupplyStateCode}`,
    },
    { key: 'invoiceCount', label: 'Invoices', render: (r) => r.invoiceCount },
    { key: 'creditNoteCount', label: 'Credit Notes', render: (r) => r.creditNoteCount },
    { key: 'grossSalesPaise', label: 'Gross Sales', render: (r) => formatINR(r.grossSalesPaise) },
    { key: 'creditNotesPaise', label: 'Credit Notes', render: (r) => formatINR(r.creditNotesPaise) },
    { key: 'netTaxablePaise', label: 'Net Taxable', render: (r) => formatINR(r.netTaxablePaise) },
    { key: 'netGstPaise', label: 'Net GST', render: (r) => formatINR(r.netGstPaise) },
  ]
}

export function SellerGstReportsPage() {
  useDocumentTitle('GST Reports', 'View seller GST registers, summaries, reconciliation, and export CSVs.')
  const { user } = useAuth()
  const userScope = user?.id ?? null

  const [reportType, setReportType] = useState('sales_register')
  const [financialYear, setFinancialYear] = useState('')
  const [month, setMonth] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [state, setState] = useState('')
  const [buyerType, setBuyerType] = useState('')
  const [page, setPage] = useState(1)
  const [exportBusy, setExportBusy] = useState(false)
  const [exportMsg, setExportMsg] = useState('')
  const [exportErr, setExportErr] = useState('')

  const filters = {
    financialYear: financialYear.trim(),
    month: month.trim(),
    fromDate,
    toDate,
    state,
    buyerType,
    page,
    pageSize: 20,
  }

  const reportQuery = useQuery({
    queryKey:
      reportType === 'reconciliation'
        ? gstKeys.sellerGstReconciliation(filters, userScope)
        : gstKeys.sellerGstReport(reportType, filters, userScope),
    queryFn: () =>
      reportType === 'reconciliation'
        ? fetchSellerGstReconciliation(filters)
        : fetchSellerGstReport(reportType, filters),
    enabled: Boolean(userScope),
    staleTime: 30_000,
    retry: false,
  })

  async function handleExport() {
    setExportErr('')
    setExportMsg('')
    setExportBusy(true)
    try {
      const res = await exportSellerGstReportCsv(reportType, filters)
      setExportMsg(
        res.capped
          ? `Downloaded ${res.filename} (row cap reached; narrow filters for more rows).`
          : `Downloaded ${res.filename}.`,
      )
    } catch (e) {
      setExportErr(e?.message || 'Unable to export CSV report.')
    } finally {
      setExportBusy(false)
    }
  }

  const isUnavailable =
    reportQuery.isError &&
    (reportQuery.error?.status === 503 || reportQuery.error?.code === 'gst_reports_unavailable')

  const items = reportQuery.data?.items || []
  const pagination = reportQuery.data?.pagination || { page: 1, totalPages: 1, total: 0 }
  const reportLabel = reportQuery.data?.reportLabel || 'Management report - not a filed return'
  const columns = getColumnsForReport(reportType)

  return (
    <SellerDashboardLayout breadcrumbs={[{ label: 'GST Reports' }]}>
      <DashboardPageHeader
        title="GST Reports"
        subtitle="Inspect your GST sales registers, HSN/rate summaries, reconciliation, and download CSV exports."
      />

      <div className="auth-banner is-info" role="status">
        <Info size={17} aria-hidden="true" />
        <strong>{reportLabel}</strong>
      </div>

      {exportErr && (
        <div className="auth-banner is-error" role="alert">
          <AlertCircle size={17} aria-hidden="true" />
          <span>{exportErr}</span>
        </div>
      )}
      {exportMsg && (
        <div className="auth-banner is-success" role="status">
          <CheckCircle2 size={17} aria-hidden="true" />
          <span>{exportMsg}</span>
        </div>
      )}

      <section className="dash-card" style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          <div style={{ minWidth: 200, flex: '1 1 200px' }}>
            <label className="auth-label" htmlFor="sgr-type">Report Type</label>
            <select
              id="sgr-type"
              className="auth-input"
              value={reportType}
              onChange={(e) => { setReportType(e.target.value); setPage(1) }}
            >
              {SELLER_REPORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <div style={{ minWidth: 110 }}>
            <label className="auth-label" htmlFor="sgr-fy">Financial Year</label>
            <input
              id="sgr-fy"
              className="auth-input"
              value={financialYear}
              onChange={(e) => { setFinancialYear(e.target.value); setPage(1) }}
              placeholder="2026-27"
            />
          </div>
          <div>
            <label className="auth-label" htmlFor="sgr-month">Month (IST)</label>
            <input
              id="sgr-month"
              type="month"
              className="auth-input"
              value={month}
              onChange={(e) => { setMonth(e.target.value); setPage(1) }}
            />
          </div>
          <div>
            <label className="auth-label" htmlFor="sgr-from">From Date</label>
            <input
              id="sgr-from"
              type="date"
              className="auth-input"
              value={fromDate}
              onChange={(e) => { setFromDate(e.target.value); setPage(1) }}
            />
          </div>
          <div>
            <label className="auth-label" htmlFor="sgr-to">To Date</label>
            <input
              id="sgr-to"
              type="date"
              className="auth-input"
              value={toDate}
              onChange={(e) => { setToDate(e.target.value); setPage(1) }}
            />
          </div>
          <div style={{ minWidth: 220 }}>
            <label className="auth-label" htmlFor="sgr-state">Place of Supply</label>
            <IndianStateSelect
              id="sgr-state"
              name="placeOfSupplyStateCode"
              valueFormat="gstCode"
              value={state}
              allowAllStates
              allStatesLabel="All States"
              onChange={(nextVal) => { setState(nextVal); setPage(1) }}
            />
          </div>
          <div style={{ minWidth: 100 }}>
            <label className="auth-label" htmlFor="sgr-btype">Buyer Type</label>
            <select
              id="sgr-btype"
              className="auth-input"
              value={buyerType}
              onChange={(e) => { setBuyerType(e.target.value); setPage(1) }}
            >
              <option value="">All</option>
              <option value="b2b">B2B</option>
              <option value="b2c">B2C</option>
            </select>
          </div>
          <button
            type="button"
            className="button button-outline"
            style={{ minHeight: 44 }}
            disabled={exportBusy}
            onClick={handleExport}
          >
            <Download size={15} aria-hidden="true" /> {exportBusy ? 'Exporting…' : 'Export CSV'}
          </button>
        </div>

        {reportQuery.isPending && <DashboardState state="loading" title="Loading GST report" />}
        {isUnavailable && (
          <DashboardState
            state="empty"
            title="GST reports are currently unavailable"
            message="Seller GST reports will activate once GST invoicing is enabled."
          />
        )}
        {reportQuery.isError && !isUnavailable && (
          <DashboardState
            state="error"
            title="Could not load GST report"
            message={reportQuery.error?.message || 'Unable to load seller GST report.'}
            onRetry={() => reportQuery.refetch()}
          />
        )}
        {reportQuery.data && items.length === 0 && (
          <DashboardState
            state="empty"
            title="No records found"
            message="No issued GST documents match the selected filters."
          />
        )}
        {items.length > 0 && (
          <>
            <DataTable columns={columns} rows={items} getRowKey={(r, idx) => r.documentNumber || r.orderId || idx} />
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 13, color: 'var(--dash-muted)' }}>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="button button-outline"
                  style={{ minHeight: 44 }}
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="button button-outline"
                  style={{ minHeight: 44 }}
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </SellerDashboardLayout>
  )
}
