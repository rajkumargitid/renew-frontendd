import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Truck } from 'lucide-react'
import {
  createAdminEwayThreshold,
  fetchAdminEwayThresholds,
  gstKeys,
  toggleAdminEwayThreshold,
} from '@/api/gst.js'
import { AuthField } from '@/components/auth/AuthField.jsx'
import IndianStateSelect from '@/components/common/IndianStateSelect.jsx'
import { DashboardPageHeader, DashboardState, DataTable } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { useDocumentTitle } from '@/hooks/useDocumentTitle.js'
import { AdminDashboardLayout } from '@/layouts/Dashboard/AdminDashboardLayout.jsx'
import { formatINR, inrToPaise } from '@/utils/format.js'

export function AdminEwayBillConfigPage() {
  useDocumentTitle('E-Way Bill Configuration', 'Configure approved e-way bill thresholds by movement scope and state.')
  const { user } = useAuth()
  const userScope = user?.id ?? null
  const queryClient = useQueryClient()

  const [form, setForm] = useState({
    scope: 'inter_state',
    stateCode: '',
    thresholdInr: '',
    effectiveFrom: '',
    effectiveTo: '',
    approvalStatus: 'pending_ca_confirmation',
    officialReference: '',
    exemptionsNote: '',
  })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const query = useQuery({
    queryKey: gstKeys.adminEwayThresholds(userScope),
    queryFn: fetchAdminEwayThresholds,
    enabled: Boolean(userScope),
    staleTime: 30_000,
  })

  const createMutation = useMutation({
    mutationFn: createAdminEwayThreshold,
    onSuccess: async () => {
      setError('')
      setMessage('E-way bill threshold configuration saved.')
      setForm({
        scope: 'inter_state',
        stateCode: '',
        thresholdInr: '',
        effectiveFrom: '',
        effectiveTo: '',
        approvalStatus: 'pending_ca_confirmation',
        officialReference: '',
        exemptionsNote: '',
      })
      await queryClient.invalidateQueries({ queryKey: gstKeys.adminEwayThresholds(userScope) })
    },
    onError: (err) => {
      setMessage('')
      setError(err?.message || 'Unable to save e-way bill threshold.')
    },
  })

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }) => toggleAdminEwayThreshold(id, isActive),
    onSuccess: async () => {
      setError('')
      setMessage('E-way bill threshold status updated.')
      await queryClient.invalidateQueries({ queryKey: gstKeys.adminEwayThresholds(userScope) })
    },
    onError: (err) => {
      setMessage('')
      setError(err?.message || 'Unable to update threshold status.')
    },
  })

  function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setMessage('')
    const thresholdPaise = inrToPaise(form.thresholdInr)
    if (!thresholdPaise || thresholdPaise <= 0) {
      setError('Enter a valid positive threshold amount in INR.')
      return
    }
    if (form.scope === 'intra_state' && !form.stateCode) {
      setError('Select an applicable state for intra-state thresholds.')
      return
    }
    createMutation.mutate({
      scope: form.scope,
      stateCode: form.scope === 'intra_state' ? form.stateCode : null,
      thresholdPaise,
      effectiveFrom: form.effectiveFrom,
      effectiveTo: form.effectiveTo || null,
      approvalStatus: form.approvalStatus,
      isActive: form.approvalStatus === 'approved',
      officialReference: form.officialReference.trim() || null,
      exemptionsNote: form.exemptionsNote.trim() || null,
    })
  }

  const items = query.data?.items || []

  return (
    <AdminDashboardLayout breadcrumbs={[{ label: 'GST & Invoices' }, { label: 'E-Way Bill Configuration' }]}>
      <DashboardPageHeader
        title="E-Way Bill Configuration"
        description="Manage approved e-way bill thresholds by movement scope and state. No statutory thresholds are invented or pre-seeded."
      />

      {error && (
        <div className="auth-banner is-error" role="alert">
          <AlertCircle size={17} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="auth-banner is-success" role="status">
          <CheckCircle2 size={17} aria-hidden="true" />
          <span>{message}</span>
        </div>
      )}

      <section className="dash-panel" aria-labelledby="eway-create-heading">
        <div className="dash-panel-header">
          <h2 id="eway-create-heading">
            <Truck size={17} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} aria-hidden="true" />
            Add E-Way Bill Threshold
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="dash-form-stack">
          <div className="auth-grid-2">
            <AuthField id="ew-scope" label="Movement scope" required>
              {({ id }) => (
                <select id={id} className="auth-input" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
                  <option value="inter_state">Inter-state movement</option>
                  <option value="intra_state">Intra-state movement</option>
                </select>
              )}
            </AuthField>
            <AuthField id="ew-state" label="Applicable state (required for intra-state)">
              {({ id, describedBy }) => (
                <IndianStateSelect
                  id={id}
                  name="stateCode"
                  valueFormat="gstCode"
                  value={form.stateCode}
                  disabled={form.scope === 'inter_state'}
                  allowAllStates
                  allStatesLabel="All / Not state-specific"
                  onChange={(nextVal) => setForm({ ...form, stateCode: nextVal })}
                  ariaDescribedBy={describedBy}
                />
              )}
            </AuthField>
          </div>
          <div className="auth-grid-2">
            <AuthField id="ew-amount" label="Threshold consignment value (INR)" required>
              {({ id }) => (
                <input
                  id={id}
                  className="auth-input"
                  inputMode="decimal"
                  placeholder="Enter CA-approved threshold in INR"
                  value={form.thresholdInr}
                  onChange={(e) => setForm({ ...form, thresholdInr: e.target.value })}
                  required
                />
              )}
            </AuthField>
            <AuthField id="ew-status" label="Approval status" required>
              {({ id }) => (
                <select
                  id={id}
                  className="auth-input"
                  value={form.approvalStatus}
                  onChange={(e) => setForm({ ...form, approvalStatus: e.target.value })}
                >
                  <option value="pending_ca_confirmation">Pending CA confirmation</option>
                  <option value="approved">Approved</option>
                </select>
              )}
            </AuthField>
          </div>
          <div className="auth-grid-2">
            <AuthField id="ew-from" label="Effective from" required>
              {({ id }) => (
                <input id={id} type="date" className="auth-input" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} required />
              )}
            </AuthField>
            <AuthField id="ew-to" label="Effective until (optional)">
              {({ id }) => (
                <input id={id} type="date" className="auth-input" value={form.effectiveTo} onChange={(e) => setForm({ ...form, effectiveTo: e.target.value })} />
              )}
            </AuthField>
          </div>
          <div className="auth-grid-2">
            <AuthField id="ew-ref" label="Official notification reference">
              {({ id }) => (
                <input id={id} className="auth-input" value={form.officialReference} onChange={(e) => setForm({ ...form, officialReference: e.target.value })} />
              )}
            </AuthField>
            <AuthField id="ew-exempt" label="Exemptions note (optional)">
              {({ id }) => (
                <input id={id} className="auth-input" value={form.exemptionsNote} onChange={(e) => setForm({ ...form, exemptionsNote: e.target.value })} />
              )}
            </AuthField>
          </div>
          <div>
            <button type="submit" className="button button-amber" style={{ minHeight: 44 }} disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving…' : 'Save Threshold Configuration'}
            </button>
          </div>
        </form>
      </section>

      <section className="dash-panel" aria-labelledby="eway-list-heading">
        <div className="dash-panel-header">
          <h2 id="eway-list-heading">Configured Thresholds ({items.length})</h2>
        </div>

        {query.isPending && <DashboardState state="loading" title="Loading e-way bill thresholds" />}
        {query.isError && (
          <DashboardState state="error" title="Could not load thresholds" onRetry={() => query.refetch()} />
        )}
        {query.data && items.length === 0 && (
          <DashboardState
            state="empty"
            title="No e-way bill thresholds configured"
            message="Missing approved threshold configurations will trigger a compliance review requirement during dispatch checks."
          />
        )}
        {query.data && items.length > 0 && (
          <DataTable
            getRowKey={(r) => r.id}
            columns={[
              { key: 'scope', header: 'Scope', render: (r) => `${r.scope}${r.stateCode ? ` (${r.stateCode})` : ''}` },
              { key: 'amt', header: 'Threshold', render: (r) => <strong>{formatINR(r.thresholdPaise)}</strong> },
              { key: 'dates', header: 'Effective', render: (r) => `${r.effectiveFrom}${r.effectiveTo ? ` → ${r.effectiveTo}` : ' onwards'}` },
              { key: 'status', header: 'Approval', render: (r) => <span className="dash-status-pill is-warning">{r.approvalStatus}</span> },
              {
                key: 'active',
                header: 'Actions',
                render: (r) => (
                  <button
                    type="button"
                    className="button button-outline"
                    style={{ minHeight: 44 }}
                    disabled={toggleMutation.isPending || (!r.isActive && r.approvalStatus !== 'approved')}
                    onClick={() => toggleMutation.mutate({ id: r.id, isActive: !r.isActive })}
                  >
                    {r.isActive ? 'Deactivate' : r.approvalStatus === 'approved' ? 'Enable' : 'Approval required'}
                  </button>
                ),
              },
            ]}
            rows={items}
          />
        )}
      </section>
    </AdminDashboardLayout>
  )
}
