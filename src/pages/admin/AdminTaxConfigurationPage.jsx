import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Clock,
  FileEdit,
  GitBranch,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { fetchAdminCategories } from '@/api/admin.js'
import {
  activateAdminTaxProfile,
  createAdminCategoryTaxDefault,
  createAdminTaxProfile,
  deactivateAdminCategoryTaxDefault,
  deleteAdminTaxProfile,
  fetchAdminCategoryTaxDefaults,
  fetchAdminTaxProfileRetirementImpact,
  fetchAdminTaxProfiles,
  gstKeys,
  retireAdminTaxProfile,
  submitAdminTaxProfile,
  updateAdminTaxProfile,
} from '@/api/gst.js'
import { AuthField } from '@/components/auth/AuthField.jsx'
import { ConfirmDialog, DashboardPageHeader, DashboardState, DataTable, SummaryCard } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { useDocumentTitle } from '@/hooks/useDocumentTitle.js'
import { AdminDashboardLayout } from '@/layouts/Dashboard/AdminDashboardLayout.jsx'

const EMPTY_PROFILE = {
  profileKeyId: '',
  profileCode: '',
  profileName: '',
  codeType: 'HSN',
  hsnSacCode: '',
  taxability: 'taxable',
  gstRatePercent: '',
  uqc: 'NOS',
  effectiveFrom: '',
  effectiveTo: '',
  officialReference: '',
  internalNotes: '',
}

const WORKFLOW_META = {
  draft: { label: 'Draft', cls: 'is-draft', Icon: FileEdit },
  pending_activation: { label: 'Pending activation', cls: 'is-pending_review', Icon: Clock },
  active: { label: 'Active', cls: 'is-approved', Icon: ShieldCheck },
  retired: { label: 'Retired', cls: 'is-archived', Icon: Archive },
}

export function AdminTaxConfigurationPage() {
  useDocumentTitle('Tax Configuration', 'Manage versioned HSN/SAC tax profiles, maker-checker approvals, and category mappings.')
  const { user } = useAuth()
  const userScope = user?.id ?? null
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [editingId, setEditingId] = useState(null)
  const [profileForm, setProfileForm] = useState(EMPTY_PROFILE)
  const [defaultForm, setDefaultForm] = useState({
    categoryId: '',
    taxProfileId: '',
    effectiveFrom: '',
    effectiveTo: '',
    notes: '',
  })
  const [activateTarget, setActivateTarget] = useState(null)
  const [retireTarget, setRetireTarget] = useState(null)
  const [retireImpact, setRetireImpact] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  // Fetch full unpaginated tax profiles for accurate global summary counts + client filtering
  const profilesQuery = useQuery({
    queryKey: gstKeys.adminTaxProfiles({ all: true }, userScope),
    queryFn: () => fetchAdminTaxProfiles({}),
    enabled: Boolean(userScope),
    staleTime: 30_000,
  })

  const defaultsQuery = useQuery({
    queryKey: gstKeys.adminCategoryDefaults(userScope),
    queryFn: fetchAdminCategoryTaxDefaults,
    enabled: Boolean(userScope),
    staleTime: 30_000,
  })

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: fetchAdminCategories,
    enabled: Boolean(userScope),
    staleTime: 60_000,
  })

  const saveProfileMutation = useMutation({
    mutationFn: (payload) =>
      editingId ? updateAdminTaxProfile(editingId, payload) : createAdminTaxProfile(payload),
    onSuccess: async () => {
      setError('')
      setMessage(editingId ? 'Tax profile version updated.' : 'Draft tax profile version created.')
      setEditingId(null)
      setProfileForm(EMPTY_PROFILE)
      await queryClient.invalidateQueries({ queryKey: gstKeys.all })
    },
    onError: (err) => {
      setMessage('')
      setError(err.message || 'Could not save tax profile.')
    },
  })

  const submitMutation = useMutation({
    mutationFn: submitAdminTaxProfile,
    onSuccess: async () => {
      setError('')
      setMessage('Tax profile submitted for independent checker activation.')
      await queryClient.invalidateQueries({ queryKey: gstKeys.all })
    },
    onError: (err) => {
      setMessage('')
      setError(err.message || 'Could not submit tax profile for activation.')
    },
  })

  const activateMutation = useMutation({
    mutationFn: activateAdminTaxProfile,
    onSuccess: async () => {
      setError('')
      setMessage('Tax profile activated.')
      setActivateTarget(null)
      await queryClient.invalidateQueries({ queryKey: gstKeys.all })
    },
    onError: (err) => {
      setActivateTarget(null)
      setMessage('')
      setError(err.message || 'Could not activate tax profile.')
    },
  })

  const deleteProfileMutation = useMutation({
    mutationFn: deleteAdminTaxProfile,
    onSuccess: async () => {
      setError('')
      setMessage('Tax profile deleted.')
      setDeleteTarget(null)
      await queryClient.invalidateQueries({ queryKey: gstKeys.all })
    },
    onError: (err) => {
      setDeleteTarget(null)
      setMessage('')
      setError(err.message || 'Could not delete tax profile.')
    },
  })

  const createDefaultMutation = useMutation({
    mutationFn: createAdminCategoryTaxDefault,
    onSuccess: async () => {
      setError('')
      setMessage('Category tax mapping saved.')
      setDefaultForm({ categoryId: '', taxProfileId: '', effectiveFrom: '', effectiveTo: '', notes: '' })
      await queryClient.invalidateQueries({ queryKey: gstKeys.adminCategoryDefaults(userScope) })
    },
    onError: (err) => {
      setMessage('')
      setError(err.message || 'Could not save category tax mapping.')
    },
  })

  const deactivateDefaultMutation = useMutation({
    mutationFn: deactivateAdminCategoryTaxDefault,
    onSuccess: async () => {
      setError('')
      setMessage('Category tax mapping deactivated.')
      await queryClient.invalidateQueries({ queryKey: gstKeys.adminCategoryDefaults(userScope) })
    },
    onError: (err) => setError(err.message || 'Could not deactivate mapping.'),
  })

  const retireMutation = useMutation({
    mutationFn: (id) => retireAdminTaxProfile(id, {}),
    onSuccess: async () => {
      setError('')
      setMessage('Tax profile retired. Historical orders and invoices remain preserved.')
      setRetireTarget(null)
      setRetireImpact(null)
      await queryClient.invalidateQueries({ queryKey: gstKeys.adminTaxProfiles({ all: true }, userScope) })
    },
    onError: (err) => {
      setRetireTarget(null)
      setRetireImpact(null)
      setError(err.message || 'Could not retire tax profile.')
    },
  })

  async function handleStartRetire(row) {
    setError('')
    setRetireImpact(null)
    setRetireTarget(row)
    try {
      const impact = await fetchAdminTaxProfileRetirementImpact(row.id)
      setRetireImpact(impact)
    } catch {
      setRetireImpact({ activeProductAssignments: 0, activeCategoryDefaults: 0, canRetire: true })
    }
  }

  const schemaReady = profilesQuery.data?.schemaReady !== false
  const governanceStatus = profilesQuery.data?.governanceStatus || null
  const allProfiles = useMemo(() => profilesQuery.data?.items || [], [profilesQuery.data])
  const activeProfiles = useMemo(
    () => allProfiles.filter((p) => p.isActive && p.workflowStatus === 'active'),
    [allProfiles],
  )
  const defaults = defaultsQuery.data?.items || []
  const categories = categoriesQuery.data?.items || categoriesQuery.data || []

  const summary = useMemo(() => {
    const counts = { total: allProfiles.length, active: 0, pending: 0, draft: 0, retired: 0 }
    for (const p of allProfiles) {
      if (p.workflowStatus === 'active') counts.active += 1
      else if (p.workflowStatus === 'pending_activation') counts.pending += 1
      else if (p.workflowStatus === 'retired') counts.retired += 1
      else counts.draft += 1
    }
    return counts
  }, [allProfiles])

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allProfiles.filter((p) => {
      if (statusFilter !== 'all' && p.workflowStatus !== statusFilter) return false
      if (!q) return true
      return (
        String(p.profileName || '').toLowerCase().includes(q) ||
        String(p.hsnSacCode || '').toLowerCase().includes(q) ||
        String(p.profileCode || '').toLowerCase().includes(q)
      )
    })
  }, [allProfiles, search, statusFilter])

  function handleSaveProfile(e) {
    e.preventDefault()
    if (saveProfileMutation.isPending) return
    setError('')
    setMessage('')

    const rawRate = String(profileForm.gstRatePercent ?? '').trim()
    if (rawRate === '' || Number.isNaN(Number(rawRate))) {
      setError('Enter an explicit GST rate percentage (0 to 100).')
      return
    }
    const bps = Math.round(Number(rawRate) * 100)
    if (bps < 0 || bps > 10000) {
      setError('GST rate must be between 0% and 100%.')
      return
    }
    if (profileForm.taxability !== 'taxable' && bps !== 0) {
      setError('Exempt, nil-rated, or non-GST profiles must have a 0% GST rate.')
      return
    }
    if (profileForm.effectiveTo && profileForm.effectiveTo < profileForm.effectiveFrom) {
      setError('Effective-until date cannot be earlier than effective-from date.')
      return
    }

    const payload = {
      profileName: profileForm.profileName.trim(),
      codeType: profileForm.codeType,
      hsnSacCode: profileForm.hsnSacCode.trim(),
      taxability: profileForm.taxability,
      gstRateBps: bps,
      uqc: profileForm.uqc.trim().toUpperCase(),
      effectiveFrom: profileForm.effectiveFrom,
      effectiveTo: profileForm.effectiveTo || null,
      officialReference: profileForm.officialReference?.trim() || null,
      internalNotes: profileForm.internalNotes?.trim() || null,
    }
    if (profileForm.profileKeyId) {
      payload.profileKeyId = Number(profileForm.profileKeyId)
    } else if (profileForm.profileCode?.trim()) {
      payload.profileCode = profileForm.profileCode.trim()
    }
    saveProfileMutation.mutate(payload)
  }

  function startNewVersionFrom(row) {
    setEditingId(null)
    setError('')
    setMessage(`Preparing a new version under profile key #${row.profileKeyId || row.id}.`)
    setProfileForm({
      profileKeyId: row.profileKeyId ? String(row.profileKeyId) : '',
      profileCode: row.profileCode || '',
      profileName: row.profileName,
      codeType: row.codeType,
      hsnSacCode: row.hsnSacCode,
      taxability: row.taxability,
      gstRatePercent: '',
      uqc: row.uqc,
      effectiveFrom: '',
      effectiveTo: '',
      officialReference: '',
      internalNotes: '',
    })
  }

  const profileColumns = [
    {
      key: 'name',
      header: 'Profile & Code',
      render: (r) => (
        <div>
          <div style={{ fontWeight: 700 }}>{r.profileName}</div>
          <div style={{ fontSize: 12, color: 'var(--dash-muted)' }}>
            {r.codeType} {r.hsnSacCode} · UQC: {r.uqc} · v{r.versionNo || 1}
            {r.profileCode ? ` · ${r.profileCode}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'rate',
      header: 'Rate & Tax Treatment',
      render: (r) => <span>{r.gstRatePercent}% · {r.taxability.replace('_', '-')}</span>,
    },
    {
      key: 'dates',
      header: 'Effective Window',
      render: (r) => <span>{r.effectiveFrom}{r.effectiveTo ? ` → ${r.effectiveTo}` : ' onwards'}</span>,
    },
    {
      key: 'status',
      header: 'Workflow Status',
      render: (r) => {
        const meta = WORKFLOW_META[r.workflowStatus] || WORKFLOW_META.draft
        const Icon = meta.Icon
        return (
          <span className={`dash-status-pill ${meta.cls}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Icon size={13} aria-hidden="true" />
            <span>{meta.label}</span>
          </span>
        )
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => {
        const isCreator = Number(r.createdBy) === Number(user?.id)
        const isLastEditor = r.lastFinancialEditorId && Number(r.lastFinancialEditorId) === Number(user?.id)
        const canEdit = r.workflowStatus === 'draft' || r.workflowStatus === 'pending_activation'
        const canSubmit = r.workflowStatus === 'draft'
        const canActivate =
          (r.workflowStatus === 'pending_activation' || r.workflowStatus === 'draft') &&
          !isCreator &&
          !isLastEditor &&
          governanceStatus?.makerCheckerReady !== false
        const canDelete = r.workflowStatus !== 'active'

        return (
          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <button
                type="button"
                className="button button-outline text-xs"
                onClick={() => {
                  setEditingId(r.id)
                  setProfileForm({
                    profileKeyId: r.profileKeyId ? String(r.profileKeyId) : '',
                    profileCode: r.profileCode || '',
                    profileName: r.profileName,
                    codeType: r.codeType,
                    hsnSacCode: r.hsnSacCode,
                    taxability: r.taxability,
                    gstRatePercent: String(r.gstRatePercent),
                    uqc: r.uqc,
                    effectiveFrom: r.effectiveFrom,
                    effectiveTo: r.effectiveTo || '',
                    officialReference: r.officialReference || '',
                    internalNotes: r.internalNotes || '',
                  })
                }}
              >
                Edit
              </button>
            )}
            {canSubmit && (
              <button
                type="button"
                className="button button-outline text-xs"
                disabled={submitMutation.isPending}
                onClick={() => submitMutation.mutate(r.id)}
              >
                Submit
              </button>
            )}
            {(r.workflowStatus === 'pending_activation' || r.workflowStatus === 'draft') && (
              <button
                type="button"
                className="button button-navy text-xs"
                disabled={!canActivate || activateMutation.isPending}
                title={
                  isCreator || isLastEditor
                    ? 'Maker-checker: creator or last financial editor cannot activate'
                    : governanceStatus?.makerCheckerReady === false
                      ? 'At least 2 active admins are required'
                      : 'Activate this tax profile version'
                }
                onClick={() => setActivateTarget(r)}
              >
                Activate
              </button>
            )}
            {r.profileKeyId && (
              <button
                type="button"
                className="button button-outline text-xs"
                onClick={() => startNewVersionFrom(r)}
              >
                <GitBranch size={13} aria-hidden="true" /> New version
              </button>
            )}
            {r.workflowStatus === 'active' && (
              <button
                type="button"
                className="button button-outline text-xs"
                style={{ minHeight: 44 }}
                onClick={() => handleStartRetire(r)}
              >
                <Archive size={13} aria-hidden="true" /> Retire
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                className="button button-outline text-xs"
                onClick={() => setDeleteTarget(r)}
              >
                <Trash2 size={13} aria-hidden="true" /> Delete
              </button>
            )}
          </div>
        )
      },
    },
  ]

  return (
    <AdminDashboardLayout breadcrumbs={[{ label: 'GST & Invoices' }, { label: 'Tax Configuration' }]}>
      <DashboardPageHeader
        title="Tax Configuration"
        description="Manage administrator-controlled HSN/SAC tax profiles with maker-checker approval and category authorizations."
      />

      {profilesQuery.isPending && <DashboardState state="loading" title="Loading GST tax configuration" />}

      {profilesQuery.isError && (
        <DashboardState
          state="error"
          title="Could not load tax configuration"
          message={profilesQuery.error?.message}
          action={<button type="button" className="button button-navy" onClick={() => profilesQuery.refetch()}>Retry</button>}
        />
      )}

      {profilesQuery.data && !schemaReady && (
        <div className="dash-panel" role="status">
          <div className="auth-banner is-warning">
            <ShieldAlert size={18} aria-hidden="true" />
            <span>Migration 027 is not yet applied. Apply 027_gst_invoice_foundation.sql to configure GST tax profiles.</span>
          </div>
        </div>
      )}

      {profilesQuery.data && schemaReady && (
        <div className="dash-form-stack">
          {governanceStatus && (
            <div className={`auth-banner ${governanceStatus.makerCheckerReady ? 'is-success' : 'is-warning'}`} role="status">
              <ShieldAlert size={18} aria-hidden="true" />
              <div>
                <strong>Active Administrators: {governanceStatus.activeAdminCount}</strong>{' '}
                {governanceStatus.makerCheckerReady
                  ? '— Maker-checker approval is ready (independent checker required).'
                  : `— ${governanceStatus.warning || 'At least 2 active administrator accounts are required to activate tax profiles.'}`}
              </div>
            </div>
          )}

          <div className="dash-summary-grid">
            <SummaryCard label="Total Profiles" value={summary.total} />
            <SummaryCard label="Active" value={summary.active} />
            <SummaryCard label="Pending Activation" value={summary.pending} />
            <SummaryCard label="Draft" value={summary.draft} />
            <SummaryCard label="Retired" value={summary.retired} />
          </div>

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

          <section className="dash-panel" aria-labelledby="tax-profile-form-heading">
            <div className="dash-panel-header">
              <h2 id="tax-profile-form-heading">
                {editingId
                  ? 'Edit Draft / Pending Tax Profile'
                  : profileForm.profileKeyId
                    ? `Create New Version (Profile Key #${profileForm.profileKeyId})`
                    : 'Create Tax Profile'}
              </h2>
              {(editingId || profileForm.profileKeyId) && (
                <button
                  type="button"
                  className="button button-outline text-xs"
                  onClick={() => {
                    setEditingId(null)
                    setProfileForm(EMPTY_PROFILE)
                  }}
                >
                  Reset form
                </button>
              )}
            </div>
            <form onSubmit={handleSaveProfile} className="dash-form-stack">
              <div className="auth-grid-2">
                <AuthField id="tp-name" label="Profile name" required>
                  {({ id: fid }) => (
                    <input
                      id={fid}
                      className="auth-input"
                      placeholder="Enter verified profile name"
                      value={profileForm.profileName}
                      onChange={(e) => setProfileForm({ ...profileForm, profileName: e.target.value })}
                      required
                    />
                  )}
                </AuthField>
                <AuthField id="tp-code" label="Profile code (optional)">
                  {({ id: fid }) => (
                    <input
                      id={fid}
                      className="auth-input"
                      placeholder="Optional unique key code"
                      value={profileForm.profileCode}
                      disabled={Boolean(editingId || profileForm.profileKeyId)}
                      onChange={(e) => setProfileForm({ ...profileForm, profileCode: e.target.value })}
                    />
                  )}
                </AuthField>
              </div>
              <div className="auth-grid-2">
                <AuthField id="tp-code-type" label="Classification type" required>
                  {({ id: fid }) => (
                    <select
                      id={fid}
                      className="auth-input"
                      value={profileForm.codeType}
                      onChange={(e) => setProfileForm({ ...profileForm, codeType: e.target.value })}
                    >
                      <option value="HSN">HSN (Goods)</option>
                      <option value="SAC">SAC (Services)</option>
                    </select>
                  )}
                </AuthField>
                <AuthField id="tp-hsn" label="HSN / SAC code (4–8 digits)" required>
                  {({ id: fid }) => (
                    <input
                      id={fid}
                      className="auth-input"
                      placeholder="4 to 8 digit tariff code"
                      value={profileForm.hsnSacCode}
                      onChange={(e) => setProfileForm({ ...profileForm, hsnSacCode: e.target.value })}
                      required
                    />
                  )}
                </AuthField>
              </div>
              <div className="auth-grid-2">
                <AuthField id="tp-taxability" label="Tax treatment" required>
                  {({ id: fid }) => (
                    <select
                      id={fid}
                      className="auth-input"
                      value={profileForm.taxability}
                      onChange={(e) => setProfileForm({ ...profileForm, taxability: e.target.value })}
                    >
                      <option value="taxable">Taxable</option>
                      <option value="exempt">Exempt</option>
                      <option value="nil_rated">Nil-rated</option>
                      <option value="non_gst">Non-GST</option>
                    </select>
                  )}
                </AuthField>
                <AuthField id="tp-rate" label="GST rate (%)" required>
                  {({ id: fid }) => (
                    <input
                      id={fid}
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      className="auth-input"
                      placeholder="Enter rate %"
                      value={profileForm.gstRatePercent}
                      onChange={(e) => setProfileForm({ ...profileForm, gstRatePercent: e.target.value })}
                      required
                    />
                  )}
                </AuthField>
              </div>
              <div className="auth-grid-2">
                <AuthField id="tp-uqc" label="Unit Quantity Code (UQC)" required>
                  {({ id: fid }) => (
                    <input
                      id={fid}
                      className="auth-input"
                      placeholder="NOS / KWH / SET"
                      value={profileForm.uqc}
                      onChange={(e) => setProfileForm({ ...profileForm, uqc: String(e.target.value || '').toUpperCase() })}
                      required
                    />
                  )}
                </AuthField>
                <AuthField id="tp-ref" label="Official notification reference (optional)">
                  {({ id: fid }) => (
                    <input
                      id={fid}
                      className="auth-input"
                      value={profileForm.officialReference}
                      onChange={(e) => setProfileForm({ ...profileForm, officialReference: e.target.value })}
                    />
                  )}
                </AuthField>
              </div>
              <div className="auth-grid-2">
                <AuthField id="tp-from" label="Effective from" required>
                  {({ id: fid }) => (
                    <input
                      id={fid}
                      type="date"
                      className="auth-input"
                      value={profileForm.effectiveFrom}
                      onChange={(e) => setProfileForm({ ...profileForm, effectiveFrom: e.target.value })}
                      required
                    />
                  )}
                </AuthField>
                <AuthField id="tp-to" label="Effective until (optional)">
                  {({ id: fid }) => (
                    <input
                      id={fid}
                      type="date"
                      className="auth-input"
                      value={profileForm.effectiveTo}
                      onChange={(e) => setProfileForm({ ...profileForm, effectiveTo: e.target.value })}
                    />
                  )}
                </AuthField>
              </div>
              <AuthField id="tp-notes" label="Internal notes (optional)">
                {({ id: fid }) => (
                  <textarea
                    id={fid}
                    className="auth-input"
                    rows={2}
                    value={profileForm.internalNotes}
                    onChange={(e) => setProfileForm({ ...profileForm, internalNotes: e.target.value })}
                  />
                )}
              </AuthField>
              <div>
                <button type="submit" className="button button-amber" disabled={saveProfileMutation.isPending}>
                  <Plus size={15} aria-hidden="true" />
                  {saveProfileMutation.isPending ? 'Saving…' : editingId ? 'Update Tax Profile' : 'Create Draft Tax Profile'}
                </button>
              </div>
            </form>
          </section>

          <section className="dash-panel" aria-labelledby="tax-profiles-list-heading">
            <div className="dash-panel-header">
              <h2 id="tax-profiles-list-heading">Tax Profiles ({filteredProfiles.length})</h2>
              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  aria-label="Search tax profiles"
                  className="auth-input"
                  style={{ maxWidth: 240 }}
                  placeholder="Search name, code, HSN/SAC…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  aria-label="Filter tax profile workflow status"
                  className="auth-input"
                  style={{ maxWidth: 200 }}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="pending_activation">Pending activation</option>
                  <option value="draft">Draft</option>
                  <option value="retired">Retired</option>
                </select>
              </div>
            </div>
            <DataTable
              columns={profileColumns}
              rows={filteredProfiles}
              getRowKey={(r) => r.id}
              emptyTitle="No matching tax profiles"
              emptyMessage="Create a draft tax profile above or adjust your search/filter."
            />
          </section>

          <section className="dash-panel" aria-labelledby="cat-defaults-heading">
            <div className="dash-panel-header">
              <h2 id="cat-defaults-heading">Category Tax Authorizations & Defaults</h2>
            </div>
            <p className="dash-helper-text">
              Multiple active tax profiles may be authorized per category simultaneously. Sellers may only assign profiles authorized for their product&apos;s category.
            </p>
            <form
              className="auth-grid-2"
              style={{ marginBottom: 16 }}
              onSubmit={(e) => {
                e.preventDefault()
                if (createDefaultMutation.isPending) return
                createDefaultMutation.mutate({
                  categoryId: Number(defaultForm.categoryId),
                  taxProfileId: Number(defaultForm.taxProfileId),
                  effectiveFrom: defaultForm.effectiveFrom,
                  effectiveTo: defaultForm.effectiveTo || null,
                  notes: defaultForm.notes || null,
                })
              }}
            >
              <AuthField id="cd-cat" label="Category" required>
                {({ id: fid }) => (
                  <select
                    id={fid}
                    className="auth-input"
                    value={defaultForm.categoryId}
                    onChange={(e) => setDefaultForm({ ...defaultForm, categoryId: e.target.value })}
                    required
                  >
                    <option value="">Select category</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                )}
              </AuthField>
              <AuthField id="cd-prof" label="Active tax profile" required>
                {({ id: fid }) => (
                  <select
                    id={fid}
                    className="auth-input"
                    value={defaultForm.taxProfileId}
                    onChange={(e) => setDefaultForm({ ...defaultForm, taxProfileId: e.target.value })}
                    required
                  >
                    <option value="">Select active profile</option>
                    {activeProfiles.map((p) => (
                      <option key={p.id} value={p.id}>{p.profileName} ({p.codeType} {p.hsnSacCode} · {p.gstRatePercent}%)</option>
                    ))}
                  </select>
                )}
              </AuthField>
              <AuthField id="cd-from" label="Effective from" required>
                {({ id: fid }) => (
                  <input
                    id={fid}
                    type="date"
                    className="auth-input"
                    value={defaultForm.effectiveFrom}
                    onChange={(e) => setDefaultForm({ ...defaultForm, effectiveFrom: e.target.value })}
                    required
                  />
                )}
              </AuthField>
              <AuthField id="cd-to" label="Effective until (optional)">
                {({ id: fid }) => (
                  <input
                    id={fid}
                    type="date"
                    className="auth-input"
                    value={defaultForm.effectiveTo}
                    onChange={(e) => setDefaultForm({ ...defaultForm, effectiveTo: e.target.value })}
                  />
                )}
              </AuthField>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button type="submit" className="button button-navy" disabled={createDefaultMutation.isPending}>
                  {createDefaultMutation.isPending ? 'Saving…' : 'Authorize Category Profile'}
                </button>
              </div>
            </form>

            <DataTable
              getRowKey={(r) => r.id}
              columns={[
                { key: 'cat', header: 'Category', render: (r) => <strong>{r.categoryName}</strong> },
                { key: 'prof', header: 'Authorized Profile', render: (r) => <span>{r.profileName} ({r.hsnSacCode} · {r.gstRatePercent}%)</span> },
                { key: 'win', header: 'Effective', render: (r) => <span>{r.effectiveFrom}{r.effectiveTo ? ` → ${r.effectiveTo}` : ' onwards'}</span> },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => <span className={`dash-status-pill ${r.isActive ? 'is-approved' : ''}`}>{r.isActive ? 'Active' : 'Inactive'}</span>,
                },
                {
                  key: 'act',
                  header: 'Action',
                  render: (r) => (
                    <button
                      type="button"
                      className="button button-outline text-xs"
                      disabled={deactivateDefaultMutation.isPending}
                      onClick={() => deactivateDefaultMutation.mutate(r.id)}
                    >
                      Deactivate
                    </button>
                  ),
                },
              ]}
              rows={defaults}
              emptyTitle="No category tax authorizations"
              emptyMessage="Authorize active tax profiles per category above."
            />
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(activateTarget)}
        title="Activate GST tax profile version?"
        message={
          activateTarget
            ? `Activate "${activateTarget.profileName}" (v${activateTarget.versionNo || 1}, ${activateTarget.gstRatePercent}%, effective ${activateTarget.effectiveFrom}${activateTarget.effectiveTo ? ` to ${activateTarget.effectiveTo}` : ' onwards'})? Active versions become immutable.`
            : ''
        }
        confirmLabel="Activate"
        isPending={activateMutation.isPending}
        onCancel={() => setActivateTarget(null)}
        onConfirm={() => activateMutation.mutate(activateTarget.id)}
      />

      <ConfirmDialog
        open={Boolean(retireTarget)}
        title="Retire GST tax profile version?"
        message={
          retireImpact && retireImpact.activeProductAssignments > 0
            ? `Cannot retire "${retireTarget?.profileName}": ${retireImpact.activeProductAssignments} active product(s) currently depend on this profile. Reassign those products first.`
            : `Retire "${retireTarget?.profileName}" (v${retireTarget?.versionNo || 1})? Historical orders, invoices, and prior versions remain preserved.`
        }
        confirmLabel={retireImpact && retireImpact.activeProductAssignments > 0 ? 'Blocked by active products' : 'Retire profile'}
        tone="danger"
        isPending={retireMutation.isPending || (retireImpact && retireImpact.activeProductAssignments > 0)}
        onCancel={() => {
          setRetireTarget(null)
          setRetireImpact(null)
        }}
        onConfirm={() => {
          if (retireImpact && retireImpact.activeProductAssignments > 0) return
          retireMutation.mutate(retireTarget.id)
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete GST tax profile?"
        message={`Delete "${deleteTarget?.profileName}"? Referenced profiles cannot be deleted.`}
        confirmLabel="Delete profile"
        tone="danger"
        isPending={deleteProfileMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteProfileMutation.mutate(deleteTarget.id)}
      />
    </AdminDashboardLayout>
  )
}
