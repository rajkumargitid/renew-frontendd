import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Percent } from 'lucide-react'
import { assignSellerProductTax, fetchSellerProductTax, gstKeys, previewSellerGstPrice } from '@/api/gst.js'
import { useAuth } from '@/context/AuthContext.jsx'
import { formatINR, inrToPaise, paiseToInrInput } from '@/utils/format.js'

export function ProductTaxClassificationPanel({ productId, selectedCategoryId, isEditable }) {
  const { user } = useAuth()
  const userScope = user?.id ?? null
  const queryClient = useQueryClient()

  const taxQuery = useQuery({
    queryKey: gstKeys.productTax(productId, userScope),
    queryFn: () => fetchSellerProductTax(productId),
    enabled: Boolean(productId && userScope),
    staleTime: 30_000,
  })

  const [selectedProfileId, setSelectedProfileId] = useState('')
  const [basePriceInr, setBasePriceInr] = useState('')
  const [declarationAccepted, setDeclarationAccepted] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [previewState, setPreviewState] = useState({ loading: false, data: null, error: '', key: '' })
  const previewReqIdRef = useRef(0)

  const categoryChangedUnsaved =
    Boolean(selectedCategoryId) &&
    Boolean(taxQuery.data?.categoryId) &&
    String(selectedCategoryId) !== String(taxQuery.data.categoryId)

  const effectiveProfileId = categoryChangedUnsaved
    ? ''
    : selectedProfileId ||
      (taxQuery.data?.assignment?.taxProfileId
        ? String(taxQuery.data.assignment.taxProfileId)
        : taxQuery.data?.suggestedCategoryDefault?.taxProfileId
          ? String(taxQuery.data.suggestedCategoryDefault.taxProfileId)
          : '')

  const effectiveBasePriceInr =
    basePriceInr !== ''
      ? basePriceInr
      : taxQuery.data?.assignment?.basePriceExclGstPaise
        ? paiseToInrInput(taxQuery.data.assignment.basePriceExclGstPaise)
        : ''

  const resolvedCategoryId = selectedCategoryId || taxQuery.data?.categoryId || null
  const parsedBasePaise = effectiveBasePriceInr ? inrToPaise(effectiveBasePriceInr) : null
  const canPreview =
    !categoryChangedUnsaved &&
    Boolean(effectiveProfileId) &&
    Boolean(resolvedCategoryId) &&
    Number.isInteger(parsedBasePaise) &&
    parsedBasePaise >= 100
  const previewKey = canPreview ? `${productId || 'new'}:${resolvedCategoryId}:${effectiveProfileId}:${parsedBasePaise}` : ''

  useEffect(() => {
    if (!canPreview) return undefined
    const reqId = ++previewReqIdRef.current
    const timer = setTimeout(async () => {
      setPreviewState((prev) => ({ ...prev, loading: true, error: '', key: previewKey }))
      try {
        const res = await previewSellerGstPrice({
          basePriceExclGstPaise: parsedBasePaise,
          taxProfileId: Number(effectiveProfileId),
          categoryId: Number(resolvedCategoryId),
          ...(productId ? { productId: Number(productId) } : {}),
        })
        if (previewReqIdRef.current !== reqId) return
        setPreviewState({ loading: false, data: res, error: '', key: previewKey })
      } catch (err) {
        if (previewReqIdRef.current !== reqId) return
        setPreviewState({ loading: false, data: null, error: err?.message || 'Unable to compute GST price preview.', key: previewKey })
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [canPreview, previewKey, parsedBasePaise, effectiveProfileId, resolvedCategoryId, productId])

  const assignMutation = useMutation({
    mutationFn: ({ taxProfileId, basePriceExclGstPaise, sellerDeclarationAccepted }) =>
      assignSellerProductTax(productId, {
        taxProfileId: Number(taxProfileId),
        basePriceExclGstPaise,
        sellerDeclarationAccepted,
      }),
    onSuccess: async () => {
      setErrorMsg('')
      setStatusMsg('Tax classification saved.')
      await queryClient.invalidateQueries({ queryKey: gstKeys.productTax(productId, userScope) })
    },
    onError: (err) => {
      setStatusMsg('')
      setErrorMsg(err.message || 'Unable to assign tax profile.')
    },
  })

  if (taxQuery.isPending) {
    return (
      <section className="dash-panel" aria-labelledby="prod-tax-heading">
        <h2 id="prod-tax-heading">Tax Classification (GST)</h2>
        <p style={{ fontSize: 13, color: 'var(--dash-muted)' }}>Loading tax classification…</p>
      </section>
    )
  }

  if (taxQuery.isError || taxQuery.data?.schemaReady === false) {
    return (
      <section className="dash-panel" aria-labelledby="prod-tax-heading">
        <div className="dash-panel-header">
          <h2 id="prod-tax-heading">Tax Classification (GST)</h2>
          <span className="dash-status-pill">Incomplete</span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--dash-muted)', margin: 0 }}>
          {taxQuery.isError
            ? `Could not load tax classification (${taxQuery.error?.message}).`
            : 'Tax classification is unavailable until migration 027 is applied. Product prices remain GST-inclusive and saving/publishing is unaffected.'}
        </p>
      </section>
    )
  }

  const { assignment, suggestedCategoryDefault, activeProfiles = [], invoiceReadiness } = taxQuery.data || {}
  const displayedProfile = categoryChangedUnsaved
    ? null
    : activeProfiles.find((p) => String(p.id) === String(effectiveProfileId)) || assignment || suggestedCategoryDefault

  function handleSaveClassification() {
    if (assignMutation.isPending) return
    setErrorMsg('')
    setStatusMsg('')

    if (categoryChangedUnsaved) {
      setErrorMsg('Save your product category change first before assigning a tax classification.')
      return
    }
    if (!effectiveProfileId) {
      setErrorMsg('Select an approved tax profile.')
      return
    }
    if (!declarationAccepted) {
      setErrorMsg('Confirm the accuracy declaration before saving tax classification.')
      return
    }

    let basePaise = null
    if (effectiveBasePriceInr.trim() !== '') {
      basePaise = inrToPaise(effectiveBasePriceInr)
      if (!basePaise || basePaise <= 0) {
        setErrorMsg('Enter a valid positive base price (INR) or leave it blank.')
        return
      }
    }

    assignMutation.mutate({
      taxProfileId: effectiveProfileId,
      basePriceExclGstPaise: basePaise,
      sellerDeclarationAccepted: true,
    })
  }

  return (
    <section className="dash-panel" aria-labelledby="prod-tax-heading">
      <div className="dash-panel-header">
        <div>
          <h2 id="prod-tax-heading">
            <Percent size={17} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} aria-hidden="true" />
            Tax Classification (GST)
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--dash-muted)' }}>
            Select a category-authorized HSN/SAC profile. Existing gross selling prices remain unchanged until D19.3.
          </p>
        </div>
        <span className={`dash-status-pill ${!categoryChangedUnsaved && invoiceReadiness === 'configured' ? 'is-approved' : 'is-warning'}`}>
          {!categoryChangedUnsaved && invoiceReadiness === 'configured' ? 'Invoice ready' : 'Incomplete'}
        </span>
      </div>

      {categoryChangedUnsaved && (
        <div className="auth-banner is-warning" role="status" style={{ marginBottom: 12 }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>
            Product category changed. Previous tax classification was cleared — save product details first to load classifications authorized for the new category.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="auth-banner is-error" role="alert" style={{ marginBottom: 12 }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}
      {statusMsg && (
        <div className="auth-banner is-success" role="status" style={{ marginBottom: 12 }}>
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>{statusMsg}</span>
        </div>
      )}

      {!categoryChangedUnsaved && activeProfiles.length === 0 && (
        <div className="auth-banner is-warning" role="status" style={{ marginBottom: 12 }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>No active tax classifications are configured by an administrator yet.</span>
        </div>
      )}

      {!categoryChangedUnsaved && suggestedCategoryDefault && !assignment && (
        <p style={{ fontSize: 13, marginBottom: 10 }}>
          <strong>Suggested category default:</strong> {suggestedCategoryDefault.profileName} ({suggestedCategoryDefault.codeType}{' '}
          {suggestedCategoryDefault.hsnSacCode} · {suggestedCategoryDefault.gstRatePercent}%)
        </p>
      )}

      <div className="auth-grid-2">
        <div>
          <label htmlFor="prod-tax-profile" className="auth-label">Category-authorized tax profile</label>
          <select
            id="prod-tax-profile"
            className="auth-input"
            value={effectiveProfileId}
            disabled={!isEditable || categoryChangedUnsaved || activeProfiles.length === 0 || assignMutation.isPending}
            onChange={(e) => {
              setSelectedProfileId(e.target.value)
              setDeclarationAccepted(false)
            }}
          >
            <option value="">Select tax profile…</option>
            {activeProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.profileName} ({p.codeType} {p.hsnSacCode} · {p.gstRatePercent}%)
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="prod-base-price" className="auth-label">Base unit price excl. GST (INR, optional for D19.3)</label>
          <input
            id="prod-base-price"
            className="auth-input"
            inputMode="decimal"
            placeholder="Optional — does not alter gross price"
            value={effectiveBasePriceInr}
            disabled={!isEditable || categoryChangedUnsaved || assignMutation.isPending}
            onChange={(e) => setBasePriceInr(e.target.value)}
          />
        </div>
      </div>

      {displayedProfile && (
        <div className="auth-grid-2" style={{ marginTop: 12, fontSize: 13, color: 'var(--dash-muted)' }}>
          <div><strong>{displayedProfile.codeType || 'HSN'}:</strong> {displayedProfile.hsnSacCode} · <strong>Treatment:</strong> {displayedProfile.taxability || 'taxable'}</div>
          <div><strong>GST Rate:</strong> {displayedProfile.gstRatePercent}% (Tax-inclusive gross unchanged) · <strong>UQC:</strong> {displayedProfile.uqc}</div>
        </div>
      )}

      {canPreview && (
        <div className="dash-subpanel" style={{ marginTop: 12, padding: 12, borderRadius: 10, border: '1px solid var(--dash-border-subtle)' }} aria-live="polite">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ fontSize: 13 }}>GST Pricing Preview (Live GST pricing disabled)</strong>
            {previewState.loading && previewState.key === previewKey && (
              <span style={{ fontSize: 12, color: 'var(--dash-muted)' }}>Calculating…</span>
            )}
          </div>
          {previewState.error && previewState.key === previewKey && (
            <div className="auth-banner is-error" role="alert" style={{ marginBottom: 0 }}>
              <AlertCircle size={15} aria-hidden="true" />
              <span>{previewState.error}</span>
            </div>
          )}
          {previewState.data && previewState.key === previewKey && (
            <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8, margin: 0, fontSize: 13 }}>
              <div>
                <dt style={{ color: 'var(--dash-muted)' }}>Base Selling Price (Excluding GST)</dt>
                <dd style={{ margin: 0, fontWeight: 700 }}>{formatINR(previewState.data.baseUnitPriceExclGstPaise)}</dd>
              </div>
              <div>
                <dt style={{ color: 'var(--dash-muted)' }}>Applicable GST Rate</dt>
                <dd style={{ margin: 0, fontWeight: 700 }}>{previewState.data.gstRatePercent}% ({previewState.data.codeType} {previewState.data.hsnSacCode})</dd>
              </div>
              <div>
                <dt style={{ color: 'var(--dash-muted)' }}>GST Amount</dt>
                <dd style={{ margin: 0, fontWeight: 700 }}>{formatINR(previewState.data.unitGstPaise)}</dd>
              </div>
              <div>
                <dt style={{ color: 'var(--dash-muted)' }}>Customer Selling Price (Including GST)</dt>
                <dd style={{ margin: 0, fontWeight: 700 }}>{formatINR(previewState.data.customerUnitPriceInclGstPaise)}</dd>
              </div>
            </dl>
          )}
        </div>
      )}

      {isEditable && !categoryChangedUnsaved && (
        <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          <label className="dash-checkbox-row">
            <input
              type="checkbox"
              checked={declarationAccepted}
              onChange={(e) => setDeclarationAccepted(e.target.checked)}
            />
            <span>I declare that the chosen HSN/SAC classification is accurate for this product.</span>
          </label>
          <div>
            <button
              type="button"
              className="button button-navy"
              disabled={!effectiveProfileId || !declarationAccepted || assignMutation.isPending}
              onClick={handleSaveClassification}
            >
              {assignMutation.isPending ? 'Saving…' : 'Save tax classification'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
