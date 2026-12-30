import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertCircle, BarChart3, CheckCircle2, Download, Info } from 'lucide-react'
import {
  exportAdminGstReportCsv,
  fetchAdminGstReconciliation,
  fetchAdminGstReportSummary,
  gstKeys,
} from '@/api/gst.js'
import IndianStateSelect from '@/components/common/IndianStateSelect.jsx'
import { DashboardPageHeader, DashboardState, DataTable } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { useDocumentTitle } from '@/hooks/useDocumentTitle.js'
import { AdminDashboardLayout } from '@/layouts/Dashboard/AdminDashboardLayout.jsx'
import { formatINR } from '@/utils/format.js'

export function AdminGstReportsPage() {
  useDocumentTitle('GST Reports', 'Management GST summary, operational compliance metrics, and multi-seller reconciliation.')
  const { user } = useAuth()
  const userScope = user?.id ?? null

  const [financialYear, setFinancialYear] = useState('')
  const [month, setMonth] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [sellerId, setSellerId] = useState('')
  const [state, setState] = useState('')
  const [buyerType, setBuyerType] = useState('')
  const [page, setPage] = useState(1)
  const [exportBusy, setExportBusy] = useState(false)
  const [exportMsg, setExportMsg] = useState('')
  const [exportErr, setExportErr] = useState('')

  const baseFilters = {
    financialYear: financialYear.trim(),
    month: month.trim(),
    fromDate,
    toDate,
    sellerId: sellerId.trim(),
    state,
    buyerType,
  }
  const reconFilters = { ...baseFilters, page, pageSize: 20 }

  const summaryQuery = useQuery({
    queryKey: gstKeys.adminGstReportSummary(baseFilters, userScope),
    queryFn: () => fetchAdminGstReportSummary(baseFilters),
    enabled: Boolean(userScope),
    staleTime: 30_000,
    retry: false,
  })

  const reconQuery = useQuery({
    queryKey: gstKeys.adminGstReconciliation(reconFilters, userScope),
    queryFn: () => fetchAdminGstReconciliation(reconFilters),
    enabled: Boolean(userScope),
    staleTime: 30_000,
    retry: false,
  })

  async function handleExport(reportType) {
    setExportErr('')
    setExportMsg('')
    setExportBusy(true)
    try {
      const res = await exportAdminGstReportCsv({ ...baseFilters, reportType })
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
    summaryQuery.isError &&
    (summaryQuery.error?.status === 503 || summaryQuery.error?.code === 'gst_reports_unavailable')

  const summary = summaryQuery.data?.summary || null
  const reportLabel = summaryQuery.data?.reportLabel || reconQuery.data?.reportLabel || 'Management report - not a filed return'
  const reconItems = reconQuery.data?.items || []
  const pagination = reconQuery.data?.pagination || { page: 1, totalPages: 1, total: 0 }

  const reconColumns = [
    { key: 'orderId', label: 'Order #', render: (r) => <strong>#{r.orderId}</strong> },
    { key: 'sellerId', label: 'Seller #', render: (r) => `Seller #${r.sellerId}` },
    { key: 'orderDateIst', label: 'Order Date (IST)', render: (r) => r.orderDateIst || '—' },
    { key: 'orderValuePaise', label: 'Order Value', render: (r) => formatINR(r.orderValuePaise) },
    { key: 'confirmedPaymentPaise', label: 'Confirmed Payment', render: (r) => formatINR(r.confirmedPaymentPaise) },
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

  return (
    <AdminDashboardLayout breadcrumbs={[{ label: 'GST & Invoices' }, { label: 'GST Reports' }]}>
      <DashboardPageHeader
        title="GST Reports & Reconciliation"
        subtitle="Review platform GST totals, compliance health, and order-to-document reconciliation."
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
          <div style={{ minWidth: 120 }}>
            <label className="auth-label" htmlFor="agr-fy">Financial Year</label>
            <input
              id="agr-fy"
              className="auth-input"
              value={financialYear}
              onChange={(e) => { setFinancialYear(e.target.value); setPage(1) }}
              placeholder="2026-27"
            />
          </div>
          <div style={{ minWidth: 130 }}>
            <label className="auth-label" htmlFor="agr-month">Month (IST)</label>
            <input
              id="agr-month"
              type="month"
              className="auth-input"
              value={month}
              onChange={(e) => { setMonth(e.target.value); setPage(1) }}
            />
          </div>
          <div>
            <label className="auth-label" htmlFor="agr-from">From Date</label>
            <input
              id="agr-from"
              type="date"
              className="auth-input"
              value={fromDate}
              onChange={(e) => { setFromDate(e.target.value); setPage(1) }}
            />
          </div>
          <div>
            <label className="auth-label" htmlFor="agr-to">To Date</label>
            <input
              id="agr-to"
              type="date"
              className="auth-input"
              value={toDate}
              onChange={(e) => { setToDate(e.target.value); setPage(1) }}
            />
          </div>
          <div style={{ minWidth: 100 }}>
            <label className="auth-label" htmlFor="agr-seller">Seller ID</label>
            <input
              id="agr-seller"
              className="auth-input"
              value={sellerId}
              onChange={(e) => { setSellerId(e.target.value); setPage(1) }}
              placeholder="All"
            />
          </div>
          <div style={{ minWidth: 220 }}>
            <label className="auth-label" htmlFor="agr-state">Place of Supply</label>
            <IndianStateSelect
              id="agr-state"
              name="placeOfSupplyStateCode"
              valueFormat="gstCode"
              value={state}
              allowAllStates
              allStatesLabel="All States"
              onChange={(nextVal) => { setState(nextVal); setPage(1) }}
            />
          </div>
          <div style={{ minWidth: 110 }}>
            <label className="auth-label" htmlFor="agr-btype">Buyer Type</label>
            <select
              id="agr-btype"
              className="auth-input"
              value={buyerType}
              onChange={(e) => { setBuyerType(e.target.value); setPage(1) }}
            >
              <option value="">All</option>
              <option value="b2b">B2B</option>
              <option value="b2c">B2C</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="button button-outline"
            style={{ minHeight: 44 }}
            disabled={exportBusy}
            onClick={() => handleExport('summary')}
          >
            <Download size={15} aria-hidden="true" /> {exportBusy ? 'Exporting…' : 'Export Summary CSV'}
          </button>
          <button
            type="button"
            className="button button-outline"
            style={{ minHeight: 44 }}
            disabled={exportBusy}
            onClick={() => handleExport('reconciliation')}
          >
            <Download size={15} aria-hidden="true" /> {exportBusy ? 'Exporting…' : 'Export Reconciliation CSV'}
          </button>
        </div>

        {summaryQuery.isPending && <DashboardState state="loading" title="Loading GST summary" />}
        {isUnavailable && (
          <DashboardState
            state="empty"
            title="GST reports are currently unavailable"
            message="GST reporting will activate once GST schemas and invoicing are enabled."
          />
        )}
        {summaryQuery.isError && !isUnavailable && (
          <DashboardState
            state="error"
            title="Could not load GST summary"
            message={summaryQuery.error?.message || 'Unable to load GST summary.'}
            onRetry={() => summaryQuery.refetch()}
          />
        )}
        {summary && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 12,
            }}
          >
            <div className="dash-subpanel" style={{ padding: 12, borderRadius: 10, border: '1px solid var(--dash-border-subtle)' }}>
              <div style={{ fontSize: 12, color: 'var(--dash-muted)' }}>Gross Invoiced Sales</div>
              <strong style={{ fontSize: 18 }}>{formatINR(summary.grossInvoicedSalesPaise)}</strong>
            </div>
            <div className="dash-subpanel" style={{ padding: 12, borderRadius: 10, border: '1px solid var(--dash-border-subtle)' }}>
              <div style={{ fontSize: 12, color: 'var(--dash-muted)' }}>Net Taxable Sales</div>
              <strong style={{ fontSize: 18 }}>{formatINR(summary.netTaxableSalesPaise)}</strong>
            </div>
            <div className="dash-subpanel" style={{ padding: 12, borderRadius: 10, border: '1px solid var(--dash-border-subtle)' }}>
              <div style={{ fontSize: 12, color: 'var(--dash-muted)' }}>Net GST Liability</div>
              <strong style={{ fontSize: 18 }}>{formatINR(summary.netGstPaise)}</strong>
            </div>
            <div className="dash-subpanel" style={{ padding: 12, borderRadius: 10, border: '1px solid var(--dash-border-subtle)' }}>
              <div style={{ fontSize: 12, color: 'var(--dash-muted)' }}>Invoices / Credit Notes</div>
              <strong style={{ fontSize: 18 }}>{summary.invoiceCount} / {summary.creditNoteCount}</strong>
            </div>
            <div className="dash-subpanel" style={{ padding: 12, borderRadius: 10, border: '1px solid var(--dash-border-subtle)' }}>
              <div style={{ fontSize: 12, color: 'var(--dash-muted)' }}>Pending Docs / Failed PDFs</div>
              <strong style={{ fontSize: 18 }}>{summary.pendingDocumentsCount} / {summary.failedPdfsCount}</strong>
            </div>
            <div className="dash-subpanel" style={{ padding: 12, borderRadius: 10, border: '1px solid var(--dash-border-subtle)' }}>
              <div style={{ fontSize: 12, color: 'var(--dash-muted)' }}>Missing Compliance / Unreconciled</div>
              <strong style={{ fontSize: 18 }}>{summary.missingComplianceInfoCount} / {summary.unreconciledAdjustmentsCount}</strong>
            </div>
          </div>
        )}
      </section>

      <section className="dash-card" style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <BarChart3 size={18} aria-hidden="true" />
          <h2 style={{ margin: 0, fontSize: 16 }}>Order-to-GST Reconciliation</h2>
        </div>

        {reconQuery.isPending && <DashboardState state="loading" title="Loading reconciliation" />}
        {reconQuery.isError && !isUnavailable && (
          <DashboardState
            state="error"
            title="Could not load reconciliation"
            message={reconQuery.error?.message || 'Unable to load reconciliation rows.'}
            onRetry={() => reconQuery.refetch()}
          />
        )}
        {reconQuery.data && reconItems.length === 0 && (
          <DashboardState
            state="empty"
            title="No reconciliation records found"
            message="Orders and GST documents matching your filters will appear here."
          />
        )}
        {reconItems.length > 0 && (
          <>
            <DataTable columns={reconColumns} rows={reconItems} getRowKey={(r) => `${r.orderId}-${r.sellerOrderId}`} />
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
    </AdminDashboardLayout>
  )
}
