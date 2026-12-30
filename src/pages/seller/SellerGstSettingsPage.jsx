import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, FileSpreadsheet, ImagePlus, ShieldAlert, Trash2 } from 'lucide-react'
import {
  fetchSellerGstSettings,
  fetchSellerInvoiceLogoBlob,
  gstKeys,
  removeSellerInvoiceLogo,
  saveSellerGstSettings,
  submitSellerGstSettings,
  uploadSellerInvoiceLogo,
  validateGstinClient,
} from '@/api/gst.js'
import { AuthField } from '@/components/auth/AuthField.jsx'
import IndianStateSelect from '@/components/common/IndianStateSelect.jsx'
import { DashboardPageHeader, DashboardState } from '@/components/shared/DashboardPrimitives.jsx'
import { useAuth } from '@/context/AuthContext.jsx'
import { useDocumentTitle } from '@/hooks/useDocumentTitle.js'
import { SellerDashboardLayout } from '@/layouts/Dashboard/SellerDashboardLayout.jsx'

const STATUS_DISPLAY = {
  incomplete: { label: 'Incomplete', badge: 'draft' },
  pending_review: { label: 'Pending review', badge: 'pending_review' },
  approved: { label: 'Approved', badge: 'approved' },
  rejected: { label: 'Rejected', badge: 'rejected' },
}

const REGISTRY_LABELS = {
  unknown: 'Not yet verified against GST registry',
  unregistered: 'Unregistered supplier',
  format_verified: 'Format verified (admin review)',
  active: 'Active (registry verified)',
  suspended: 'Suspended',
  cancelled: 'Cancelled',
}

function makeInitialForm(data) {
  const s = data?.settings
  const p = data?.sellerProfileSummary
  return {
    legalBusinessName: s?.legalBusinessName || p?.businessName || '',
    storeName: s?.storeName || p?.storeName || '',
    gstRegistrationType: s?.gstRegistrationType || (p?.gstin ? 'regular' : 'unregistered'),
    gstin: s?.gstin || p?.gstin || '',
    gstStateCode: s?.gstStateCode || (p?.gstin ? p.gstin.slice(0, 2) : '') || p?.stateCode || '',
    precedingFyTurnoverBand: s?.precedingFyTurnoverBand || 'unknown',
    crossed5crSince201718: s?.crossed5crSince201718 || 'unknown',
    eInvoiceApplicability: s?.eInvoiceApplicability || 'unknown',
    registeredAddressLine1: s?.registeredAddressLine1 || '',
    registeredAddressLine2: s?.registeredAddressLine2 || '',
    registeredCity: s?.registeredCity || '',
    registeredDistrict: s?.registeredDistrict || '',
    registeredState: s?.registeredState || '',
    registeredPincode: s?.registeredPincode || '',
    hasSeparateDispatchAddress: Boolean(s?.hasSeparateDispatchAddress),
    dispatchAddressLine1: s?.dispatchAddressLine1 || '',
    dispatchAddressLine2: s?.dispatchAddressLine2 || '',
    dispatchCity: s?.dispatchCity || '',
    dispatchDistrict: s?.dispatchDistrict || '',
    dispatchState: s?.dispatchState || '',
    dispatchStateCode: s?.dispatchStateCode || '',
    dispatchPincode: s?.dispatchPincode || '',
    invoicePrefix: s?.invoicePrefix || 'INV',
    creditNotePrefix: s?.creditNotePrefix || 'CN',
    authorizedSignatoryName: s?.authorizedSignatoryName || '',
    platformInvoiceAuthorized: Boolean(s?.platformInvoiceAuthorized),
    externalAccountingMode: s?.externalAccountingMode || 'none',
  }
}

export function SellerGstSettingsPage() {
  useDocumentTitle('GST & Invoice Settings', 'Configure supplier GST registration, turnover declarations, addresses, and invoice preferences.')
  const { user } = useAuth()
  const userScope = user?.id ?? null
  const queryClient = useQueryClient()

  const settingsQuery = useQuery({
    queryKey: gstKeys.sellerSettings(userScope),
    queryFn: fetchSellerGstSettings,
    enabled: Boolean(userScope),
    staleTime: 30_000,
  })

  const [draftForm, setDraftForm] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [logoPreviewUrl, setLogoPreviewUrl] = useState(null)
  const [logoMsg, setLogoMsg] = useState('')
  const [logoErr, setLogoErr] = useState('')

  const logoSupported = Boolean(settingsQuery.data?.logoSupported)
  const hasLogo = Boolean(settingsQuery.data?.hasLogo)

  useEffect(() => {
    let active = true
    let createdUrl = null
    if (!logoSupported || !hasLogo || !userScope) {
      return undefined
    }
    fetchSellerInvoiceLogoBlob()
      .then((blob) => {
        if (!active) return
        createdUrl = URL.createObjectURL(blob)
        setLogoPreviewUrl(createdUrl)
      })
      .catch(() => {
        if (active) setLogoPreviewUrl(null)
      })
    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [logoSupported, hasLogo, userScope])

  const uploadLogoMutation = useMutation({
    mutationFn: (file) => uploadSellerInvoiceLogo(file),
    onSuccess: async () => {
      setLogoErr('')
      setLogoMsg('Seller invoice logo updated.')
      await queryClient.invalidateQueries({ queryKey: gstKeys.sellerSettings(userScope) })
    },
    onError: (err) => {
      setLogoMsg('')
      setLogoErr(err?.message || 'Unable to upload seller invoice logo.')
    },
  })

  const removeLogoMutation = useMutation({
    mutationFn: () => removeSellerInvoiceLogo(),
    onSuccess: async () => {
      setLogoErr('')
      setLogoPreviewUrl(null)
      setLogoMsg('Seller invoice logo removed. Previously issued invoices remain unchanged.')
      await queryClient.invalidateQueries({ queryKey: gstKeys.sellerSettings(userScope) })
    },
    onError: (err) => {
      setLogoMsg('')
      setLogoErr(err?.message || 'Unable to remove seller invoice logo.')
    },
  })

  function handleLogoFileChange(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setLogoErr('')
    setLogoMsg('')
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setLogoErr('Only PNG or JPEG logo images are supported.')
      return
    }
    if (file.size > 512 * 1024) {
      setLogoErr('Logo file must be 512 KB or smaller.')
      return
    }
    uploadLogoMutation.mutate(file)
  }

  const form = draftForm ?? (settingsQuery.data ? makeInitialForm(settingsQuery.data) : null)
  const setForm = setDraftForm

  const saveMutation = useMutation({
    mutationFn: ({ payload, submit }) =>
      submit ? submitSellerGstSettings(payload) : saveSellerGstSettings(payload),
    onSuccess: async (updated, variables) => {
      setError('')
      setMessage(
        variables.submit
          ? 'GST & invoice settings submitted for administrator verification.'
          : 'GST & invoice draft saved.',
      )
      setForm(makeInitialForm({ settings: updated, sellerProfileSummary: settingsQuery.data?.sellerProfileSummary }))
      await queryClient.invalidateQueries({ queryKey: gstKeys.sellerSettings(userScope) })
    },
    onError: (err) => {
      setMessage('')
      setError(err.message || 'Unable to save GST settings.')
    },
  })

  function handleAction(submit) {
    if (!form || saveMutation.isPending) return
    setError('')
    setMessage('')

    if (form.gstRegistrationType !== 'unregistered') {
      const check = validateGstinClient(form.gstin, form.gstStateCode)
      if (!check.valid) {
        setError(check.message)
        return
      }
    }
    if (submit && !form.platformInvoiceAuthorized) {
      setError('Authorize Green Hour Energy to generate supplier invoices before submitting for verification.')
      return
    }

    const payload = {
      ...form,
      gstin: form.gstin ? form.gstin.trim().toUpperCase() : null,
      gstStateCode: form.gstStateCode || null,
      registeredAddressLine2: form.registeredAddressLine2 || null,
      registeredDistrict: form.registeredDistrict || null,
      dispatchAddressLine1: form.hasSeparateDispatchAddress ? form.dispatchAddressLine1 : null,
      dispatchAddressLine2: form.hasSeparateDispatchAddress ? form.dispatchAddressLine2 || null : null,
      dispatchCity: form.hasSeparateDispatchAddress ? form.dispatchCity : null,
      dispatchDistrict: form.hasSeparateDispatchAddress ? form.dispatchDistrict || null : null,
      dispatchState: form.hasSeparateDispatchAddress ? form.dispatchState : null,
      dispatchStateCode: form.hasSeparateDispatchAddress ? form.dispatchStateCode || null : null,
      dispatchPincode: form.hasSeparateDispatchAddress ? form.dispatchPincode : null,
    }
    saveMutation.mutate({ payload, submit })
  }

  const schemaReady = settingsQuery.data?.schemaReady !== false
  const currentSettings = settingsQuery.data?.settings
  const kycSummary = settingsQuery.data?.sellerProfileSummary
  const kycApproved = kycSummary?.kycStatus === 'approved'
  const statusInfo = STATUS_DISPLAY[currentSettings?.verificationStatus || 'incomplete'] || STATUS_DISPLAY.incomplete

  return (
    <SellerDashboardLayout breadcrumbs={[{ label: 'Finance & Account' }, { label: 'GST & Invoice Settings' }]}>
      <DashboardPageHeader
        title="GST & Invoice Settings"
        description="Configure your supplier GST registration, turnover applicability, business addresses, and invoice preferences."
        action={
          currentSettings && (
            <span className={`dash-status-pill is-${statusInfo.badge}`}>{statusInfo.label}</span>
          )
        }
      />

      {settingsQuery.isPending && (
        <DashboardState state="loading" title="Loading GST & invoice settings" message="Fetching your seller tax configuration…" />
      )}

      {settingsQuery.isError && (
        <DashboardState
          state="error"
          title="Could not load GST settings"
          message={settingsQuery.error?.message}
          onRetry={() => settingsQuery.refetch()}
        />
      )}

      {settingsQuery.data && !schemaReady && (
        <div className="dash-panel" role="status">
          <div className="auth-banner is-warning">
            <ShieldAlert size={18} aria-hidden="true" />
            <span>
              GST invoice configuration is temporarily unavailable until database migration 027 is applied by an administrator.
              Your existing seller KYC and catalog workflows remain unaffected.
            </span>
          </div>
        </div>
      )}

      {settingsQuery.data && schemaReady && form && (
        <form
          className="dash-form-stack"
          onSubmit={(e) => {
            e.preventDefault()
            handleAction(false)
          }}
        >
          {currentSettings?.verificationStatus === 'rejected' && currentSettings?.rejectionReason && (
            <div className="auth-banner is-error" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <div>
                <strong>Changes required:</strong> {currentSettings.rejectionReason}
              </div>
            </div>
          )}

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

          {/* SECTION 1 — Business Information */}
          <section className="dash-panel" aria-labelledby="gst-biz-heading">
            <div className="dash-panel-header">
              <h2 id="gst-biz-heading">Section 1 — Business Information</h2>
              <span className="dash-status-pill">KYC status: {kycSummary?.kycStatus || 'draft'}</span>
            </div>
            <p className="dash-helper-text">
              {kycApproved
                ? 'Verified KYC legal identity fields are locked to protect compliance. Legally significant changes after approval require re-verification.'
                : 'Updating GST invoice details does not overwrite your seller KYC documents. Legally significant changes after approval require re-verification.'}
            </p>
            <div className="auth-grid-2">
              <AuthField id="gst-legal-name" label="Legal business name" required>
                {({ id: fid }) => (
                  <input
                    id={fid}
                    className="auth-input"
                    value={form.legalBusinessName}
                    readOnly={Boolean(kycApproved && kycSummary?.businessName)}
                    onChange={(e) => setForm({ ...form, legalBusinessName: e.target.value })}
                    required
                  />
                )}
              </AuthField>
              <AuthField id="gst-store-name" label="Store display name" required>
                {({ id: fid }) => (
                  <input
                    id={fid}
                    className="auth-input"
                    value={form.storeName}
                    readOnly={Boolean(kycApproved && kycSummary?.storeName)}
                    onChange={(e) => setForm({ ...form, storeName: e.target.value })}
                    required
                  />
                )}
              </AuthField>
            </div>
            <div className="auth-grid-2">
              <AuthField id="gst-reg-type" label="GST registration type" required>
                {({ id: fid }) => (
                  <select
                    id={fid}
                    className="auth-input"
                    value={form.gstRegistrationType}
                    onChange={(e) => setForm({ ...form, gstRegistrationType: e.target.value })}
                  >
                    <option value="regular">Regular GSTIN</option>
                    <option value="composition">Composition Scheme</option>
                    <option value="unregistered">Unregistered</option>
                    <option value="uin">UIN Holder</option>
                    <option value="sez">SEZ Unit / Developer</option>
                    <option value="other">Other</option>
                  </select>
                )}
              </AuthField>
              <AuthField id="gst-state-code" label="GST State Code" required={form.gstRegistrationType !== 'unregistered'}>
                {({ id: fid, describedBy }) => (
                  <IndianStateSelect
                    id={fid}
                    name="gstStateCode"
                    valueFormat="gstCode"
                    value={form.gstStateCode}
                    onChange={(nextVal) => setForm({ ...form, gstStateCode: nextVal })}
                    required={form.gstRegistrationType !== 'unregistered'}
                    ariaDescribedBy={describedBy}
                  />
                )}
              </AuthField>
            </div>
            <AuthField id="gst-gstin" label="GSTIN (15 characters)" required={form.gstRegistrationType !== 'unregistered'}>
              {({ id: fid }) => (
                <input
                  id={fid}
                  className="auth-input"
                  maxLength={15}
                  placeholder="15-character GSTIN"
                  value={form.gstin}
                  readOnly={Boolean(kycApproved && kycSummary?.gstin)}
                  onChange={(e) => {
                    const next = e.target.value.toUpperCase()
                    setForm({
                      ...form,
                      gstin: next,
                      gstStateCode: next.length >= 2 && /^\d{2}/.test(next) ? next.slice(0, 2) : form.gstStateCode,
                    })
                  }}
                  required={form.gstRegistrationType !== 'unregistered'}
                />
              )}
            </AuthField>

            <AuthField id="gst-reg-line1" label="Registered business address line 1" required>
              {({ id: fid }) => (
                <input
                  id={fid}
                  className="auth-input"
                  value={form.registeredAddressLine1}
                  onChange={(e) => setForm({ ...form, registeredAddressLine1: e.target.value })}
                  required
                />
              )}
            </AuthField>
            <AuthField id="gst-reg-line2" label="Registered address line 2 (optional)">
              {({ id: fid }) => (
                <input
                  id={fid}
                  className="auth-input"
                  value={form.registeredAddressLine2}
                  onChange={(e) => setForm({ ...form, registeredAddressLine2: e.target.value })}
                />
              )}
            </AuthField>
            <div className="auth-grid-2">
              <AuthField id="gst-reg-city" label="City" required>
                {({ id: fid }) => (
                  <input
                    id={fid}
                    className="auth-input"
                    value={form.registeredCity}
                    onChange={(e) => setForm({ ...form, registeredCity: e.target.value })}
                    required
                  />
                )}
              </AuthField>
              <AuthField id="gst-reg-district" label="District (optional)">
                {({ id: fid }) => (
                  <input
                    id={fid}
                    className="auth-input"
                    value={form.registeredDistrict}
                    onChange={(e) => setForm({ ...form, registeredDistrict: e.target.value })}
                  />
                )}
              </AuthField>
            </div>
            <div className="auth-grid-2">
              <AuthField id="gst-reg-state" label="State / Union Territory" required>
                {({ id: fid, describedBy }) => (
                  <IndianStateSelect
                    id={fid}
                    name="registeredState"
                    valueFormat="name"
                    value={form.registeredState}
                    onChange={(nextVal) => setForm({ ...form, registeredState: nextVal })}
                    required
                    ariaDescribedBy={describedBy}
                  />
                )}
              </AuthField>
              <AuthField id="gst-reg-pincode" label="6-digit PIN code" required>
                {({ id: fid }) => (
                  <input
                    id={fid}
                    className="auth-input"
                    inputMode="numeric"
                    maxLength={6}
                    value={form.registeredPincode}
                    onChange={(e) => setForm({ ...form, registeredPincode: e.target.value })}
                    required
                  />
                )}
              </AuthField>
            </div>

            <label className="dash-checkbox-row" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={form.hasSeparateDispatchAddress}
                onChange={(e) => setForm({ ...form, hasSeparateDispatchAddress: e.target.checked })}
              />
              <span>Goods are dispatched from a separate warehouse/state than the registered business address</span>
            </label>
            {form.hasSeparateDispatchAddress && (
              <div style={{ marginTop: 12, display: 'grid', gap: 12 }}>
                <AuthField id="gst-disp-line1" label="Dispatch address line 1" required>
                  {({ id: fid }) => (
                    <input
                      id={fid}
                      className="auth-input"
                      value={form.dispatchAddressLine1}
                      onChange={(e) => setForm({ ...form, dispatchAddressLine1: e.target.value })}
                      required
                    />
                  )}
                </AuthField>
                <div className="auth-grid-2">
                  <AuthField id="gst-disp-city" label="Dispatch city" required>
                    {({ id: fid }) => (
                      <input
                        id={fid}
                        className="auth-input"
                        value={form.dispatchCity}
                        onChange={(e) => setForm({ ...form, dispatchCity: e.target.value })}
                        required
                      />
                    )}
                  </AuthField>
                  <AuthField id="gst-disp-state" label="Dispatch State / Union Territory" required>
                    {({ id: fid, describedBy }) => (
                      <IndianStateSelect
                        id={fid}
                        name="dispatchState"
                        valueFormat="name"
                        value={form.dispatchState}
                        onChange={(nextVal, st) =>
                          setForm({
                            ...form,
                            dispatchState: nextVal,
                            dispatchStateCode: st?.gstCode || form.dispatchStateCode,
                          })
                        }
                        required
                        ariaDescribedBy={describedBy}
                      />
                    )}
                  </AuthField>
                </div>
                <div className="auth-grid-2">
                  <AuthField id="gst-disp-state-code" label="Dispatch GST state code" required>
                    {({ id: fid, describedBy }) => (
                      <IndianStateSelect
                        id={fid}
                        name="dispatchStateCode"
                        valueFormat="gstCode"
                        value={form.dispatchStateCode}
                        onChange={(nextVal, st) =>
                          setForm({
                            ...form,
                            dispatchStateCode: nextVal,
                            dispatchState: st?.name || form.dispatchState,
                          })
                        }
                        required
                        ariaDescribedBy={describedBy}
                      />
                    )}
                  </AuthField>
                  <AuthField id="gst-disp-pincode" label="Dispatch 6-digit PIN code" required>
                    {({ id: fid }) => (
                      <input
                        id={fid}
                        className="auth-input"
                        inputMode="numeric"
                        maxLength={6}
                        value={form.dispatchPincode}
                        onChange={(e) => setForm({ ...form, dispatchPincode: e.target.value })}
                        required
                      />
                    )}
                  </AuthField>
                </div>
              </div>
            )}
          </section>

          {/* SECTION 2 — Turnover and Applicability */}
          <section className="dash-panel" aria-labelledby="gst-turnover-heading">
            <div className="dash-panel-header">
              <h2 id="gst-turnover-heading">Section 2 — Turnover and Applicability</h2>
            </div>
            <p className="dash-helper-text">
              E-invoicing (IRN/QR) rules depend on aggregate annual turnover across your PAN. Leave declarations as &quot;Not declared&quot; until confirmed by your accountant; undeclared sellers cannot receive business (B2B) GSTIN orders.
            </p>
            <div className="auth-grid-2">
              <AuthField id="gst-turnover-band" label="Preceding financial-year turnover band">
                {({ id: fid }) => (
                  <select
                    id={fid}
                    className="auth-input"
                    value={form.precedingFyTurnoverBand}
                    onChange={(e) => setForm({ ...form, precedingFyTurnoverBand: e.target.value })}
                  >
                    <option value="unknown">Not declared</option>
                    <option value="up_to_5cr">Up to ₹5 crore</option>
                    <option value="above_5cr">Above ₹5 crore</option>
                  </select>
                )}
              </AuthField>
              <AuthField id="gst-crossed-5cr" label="Crossed ₹5 crore turnover in any year since 2017-18?">
                {({ id: fid }) => (
                  <select
                    id={fid}
                    className="auth-input"
                    value={form.crossed5crSince201718}
                    onChange={(e) => setForm({ ...form, crossed5crSince201718: e.target.value })}
                  >
                    <option value="unknown">Not declared</option>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                )}
              </AuthField>
            </div>
            <div className="auth-grid-2">
              <AuthField id="gst-einvoice" label="E-invoicing applicability">
                {({ id: fid }) => (
                  <select
                    id={fid}
                    className="auth-input"
                    value={form.eInvoiceApplicability}
                    onChange={(e) => setForm({ ...form, eInvoiceApplicability: e.target.value })}
                  >
                    <option value="unknown">Not declared</option>
                    <option value="not_applicable">Not applicable</option>
                    <option value="applicable">Applicable (IRN required for B2B)</option>
                    <option value="exempt">Exempt</option>
                  </select>
                )}
              </AuthField>
              <div style={{ display: 'flex', alignItems: 'center', fontSize: 13, color: 'var(--dash-muted)' }}>
                <span>
                  <strong>Last declaration date:</strong>{' '}
                  {currentSettings?.einvoiceDeclaredAt ? new Date(currentSettings.einvoiceDeclaredAt).toLocaleString() : 'Not yet declared'}
                </span>
              </div>
            </div>
          </section>

          {/* SECTION 3 — Invoice Settings */}
          <section className="dash-panel" aria-labelledby="gst-pref-heading">
            <div className="dash-panel-header">
              <h2 id="gst-pref-heading">
                <FileSpreadsheet size={18} aria-hidden="true" style={{ marginRight: 6 }} />
                Section 3 — Invoice Settings
              </h2>
            </div>
            <div className="auth-grid-2">
              <AuthField id="gst-inv-prefix" label="Invoice prefix (1–5 chars)" required>
                {({ id: fid }) => (
                  <input
                    id={fid}
                    className="auth-input"
                    maxLength={5}
                    value={form.invoicePrefix}
                    onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })}
                    required
                  />
                )}
              </AuthField>
              <AuthField id="gst-cn-prefix" label="Credit note prefix (1–5 chars)" required>
                {({ id: fid }) => (
                  <input
                    id={fid}
                    className="auth-input"
                    maxLength={5}
                    value={form.creditNotePrefix}
                    onChange={(e) => setForm({ ...form, creditNotePrefix: e.target.value.toUpperCase() })}
                    required
                  />
                )}
              </AuthField>
            </div>
            <div className="auth-grid-2">
              <AuthField id="gst-signatory" label="Authorized signatory name" required>
                {({ id: fid }) => (
                  <input
                    id={fid}
                    className="auth-input"
                    value={form.authorizedSignatoryName}
                    onChange={(e) => setForm({ ...form, authorizedSignatoryName: e.target.value })}
                    required
                  />
                )}
              </AuthField>
              <AuthField id="gst-accounting-mode" label="External accounting system">
                {({ id: fid }) => (
                  <select
                    id={fid}
                    className="auth-input"
                    value={form.externalAccountingMode}
                    onChange={(e) => setForm({ ...form, externalAccountingMode: e.target.value })}
                  >
                    <option value="none">None</option>
                    <option value="manual_export">Manual CSV / PDF export</option>
                    <option value="tally_sync">Tally sync</option>
                    <option value="zoho_books">Zoho Books</option>
                    <option value="erp_api">ERP API</option>
                  </select>
                )}
              </AuthField>
            </div>
            <label className="dash-checkbox-row" style={{ marginTop: 10 }}>
              <input
                type="checkbox"
                checked={form.platformInvoiceAuthorized}
                onChange={(e) => setForm({ ...form, platformInvoiceAuthorized: e.target.checked })}
              />
              <span>
                I authorize Green Hour Energy to generate supplier-specific tax invoices and credit notes on behalf of my business using the verified details above.
              </span>
            </label>
          </section>

          {/* SECTION 4 — Verification Status */}
          <section className="dash-panel" aria-labelledby="gst-status-heading">
            <div className="dash-panel-header">
              <h2 id="gst-status-heading">Section 4 — Verification Status</h2>
              <span className={`dash-status-pill is-${statusInfo.badge}`}>{statusInfo.label}</span>
            </div>
            <div className="auth-grid-2" style={{ fontSize: 13 }}>
              <div>
                <p><strong>Submission status:</strong> {statusInfo.label}</p>
                <p><strong>Registry status:</strong> {REGISTRY_LABELS[currentSettings?.gstRegistryStatus || 'unknown'] || currentSettings?.gstRegistryStatus}</p>
              </div>
              <div>
                <p><strong>Last verified:</strong> {currentSettings?.lastVerifiedAt ? new Date(currentSettings.lastVerifiedAt).toLocaleString() : 'Not yet verified'}</p>
                <p><strong>Next verification due:</strong> {currentSettings?.nextVerificationDueAt ? new Date(currentSettings.nextVerificationDueAt).toLocaleDateString() : 'Not scheduled'}</p>
              </div>
            </div>
            <p className="dash-helper-text">
              GSTIN syntax/checksum validation checks format only and does not represent live GST portal verification. Administrators review and approve submissions.
            </p>
          </section>

          <div className="dash-actions-bar">
            <button type="submit" className="button button-outline" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving…' : 'Save Draft'}
            </button>
            <button
              type="button"
              className="button button-amber"
              disabled={saveMutation.isPending}
              onClick={() => handleAction(true)}
            >
              {saveMutation.isPending ? 'Submitting…' : 'Submit for Verification'}
            </button>
          </div>
        </form>
      )}

      {schemaReady && (
        <section className="dash-card" aria-labelledby="gst-branding-heading" style={{ display: 'grid', gap: 12 }}>
          <div className="dash-panel-header">
            <h2 id="gst-branding-heading">Invoice Branding</h2>
          </div>
          <p className="dash-helper-text" style={{ margin: 0 }}>
            Upload your store logo for future GST invoices and credit notes. Recommended: PNG or JPEG, up to 600×300 px, max 512 KB.
          </p>

          {logoErr && (
            <div className="auth-banner is-error" role="alert">
              <AlertCircle size={17} aria-hidden="true" />
              <span>{logoErr}</span>
            </div>
          )}
          {logoMsg && (
            <div className="auth-banner is-success" role="status">
              <CheckCircle2 size={17} aria-hidden="true" />
              <span>{logoMsg}</span>
            </div>
          )}

          {!logoSupported ? (
            <p className="dash-helper-text" style={{ margin: 0 }}>
              Seller invoice logo branding is currently unavailable until database migration 031 is applied.
            </p>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
              {hasLogo && logoPreviewUrl ? (
                <img
                  src={logoPreviewUrl}
                  alt="Seller invoice logo preview"
                  style={{ maxWidth: 160, maxHeight: 64, objectFit: 'contain', borderRadius: 8, border: '1px solid var(--dash-border-subtle)', padding: 4 }}
                />
              ) : (
                <div style={{ fontSize: 13, color: 'var(--dash-muted)' }}>
                  No logo uploaded. Invoices will display your registered business name.
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <label
                  htmlFor="seller-invoice-logo-input"
                  className="button button-outline"
                  style={{ minHeight: 44, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <ImagePlus size={15} aria-hidden="true" />
                  {uploadLogoMutation.isPending ? 'Uploading…' : hasLogo ? 'Replace Logo' : 'Upload Logo'}
                </label>
                <input
                  id="seller-invoice-logo-input"
                  type="file"
                  accept="image/png,image/jpeg"
                  style={{ display: 'none' }}
                  disabled={uploadLogoMutation.isPending || removeLogoMutation.isPending}
                  onChange={handleLogoFileChange}
                />
                {hasLogo && (
                  <button
                    type="button"
                    className="button button-outline"
                    style={{ minHeight: 44 }}
                    disabled={uploadLogoMutation.isPending || removeLogoMutation.isPending}
                    onClick={() => removeLogoMutation.mutate()}
                  >
                    <Trash2 size={15} aria-hidden="true" /> {removeLogoMutation.isPending ? 'Removing…' : 'Remove Logo'}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </SellerDashboardLayout>
  )
}
