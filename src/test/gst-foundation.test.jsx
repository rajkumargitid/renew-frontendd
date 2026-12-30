import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProductTaxClassificationPanel } from '../components/seller/ProductTaxClassificationPanel.jsx'
import { SiteHeader } from '../components/shared/SiteHeader.jsx'
import { AuthContext } from '../context/AuthContext.jsx'
import { AdminDashboardLayout } from '../layouts/Dashboard/AdminDashboardLayout.jsx'
import { SellerDashboardLayout } from '../layouts/Dashboard/SellerDashboardLayout.jsx'
import { AdminSellerGstQueuePage } from '../pages/admin/AdminSellerGstQueuePage.jsx'
import { AdminTaxConfigurationPage } from '../pages/admin/AdminTaxConfigurationPage.jsx'
import { CheckoutPage } from '../pages/public/CheckoutPage.jsx'
import { SellerGstSettingsPage } from '../pages/seller/SellerGstSettingsPage.jsx'

// FICTIONAL TEST FIXTURE — synthetic GSTIN (valid mod-36 checksum), HSN, and business data for tests only.
const FICTIONAL_GSTIN_VALID = '27AAPFU0939F1ZV'
const FICTIONAL_GSTIN_INVALID = '27AAPFU0939F1Z0'

function renderWithAuth(ui, { user, sellerProfile = null, route = '/', queryClient } = {}) {
  const client =
    queryClient ||
    new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <AuthContext.Provider
          value={{
            user,
            sellerProfile,
            status: user ? 'authenticated' : 'anonymous',
            isAuthenticated: Boolean(user),
            isLoading: false,
            login: vi.fn(),
            logout: vi.fn(),
            refresh: vi.fn(),
          }}
        >
          {ui}
        </AuthContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function mockCheckoutApis({
  confirmHandler,
} = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
    const u = String(url)
    if (u.includes('/buyer/addresses')) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 1,
                  label: 'Home',
                  recipientName: 'Fictional Buyer',
                  phone: '9876543210',
                  line1: '12 Solar Lane',
                  city: 'Pune',
                  stateCode: 'MH',
                  pincode: '411001',
                  isDefault: true,
                },
              ],
            },
          }),
          { status: 200 },
        ),
      )
    }
    if (u.includes('/payments/config')) {
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: { enabled: false } }), { status: 200 }))
    }
    if (u.includes('/checkout/preview')) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              valid: true,
              previewToken: 'tok-fictional-1234567890',
              sellerGroups: [
                {
                  sellerId: 1,
                  storeName: 'Fictional Solar Co',
                  sellerStateCode: 'MH',
                  itemSubtotalPaise: 100000,
                  items: [{ productId: 10, title: 'Fictional Panel', quantity: 1, unitPricePaise: 100000, lineTotalPaise: 100000 }],
                },
              ],
              summary: {
                itemSubtotalPaise: 100000,
                shippingPaise: 0,
                grandTotalPaise: 100000,
                sellerOrderCount: 1,
              },
            },
          }),
          { status: 200 },
        ),
      )
    }
    if (u.endsWith('/api/v1/checkout') && opts.method === 'POST') {
      if (confirmHandler) return confirmHandler(url, opts)
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: { order: { id: 99 } } }), { status: 201 }))
    }
    return Promise.resolve(new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }))
  })
}

describe('D19.2 GST Invoice Foundation — Frontend UI & Regression Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    sessionStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('shows GST navigation links only in Admin and Seller dashboards', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ success: true, data: { items: [], unreadCount: 0 } }), { status: 200 }))

    const adminView = renderWithAuth(
      <AdminDashboardLayout title="Admin Test" breadcrumbs={[{ label: 'GST' }]}>
        <div>Body</div>
      </AdminDashboardLayout>,
      { user: { id: 1, role: 'admin', fullName: 'Fictional Admin' }, route: '/admin/gst/tax-profiles' },
    )
    expect(screen.getByRole('link', { name: /Tax Configuration/i })).toHaveAttribute('href', '/admin/gst/tax-profiles')
    expect(screen.getByRole('link', { name: /Seller GST Verification/i })).toHaveAttribute('href', '/admin/gst/sellers')
    expect(screen.queryByRole('link', { name: /GST & Invoice Settings/i })).not.toBeInTheDocument()
    adminView.unmount()

    renderWithAuth(
      <SellerDashboardLayout title="Seller Test" breadcrumbs={[{ label: 'GST' }]}>
        <div>Body</div>
      </SellerDashboardLayout>,
      {
        user: { id: 2, role: 'seller', fullName: 'Fictional Seller' },
        sellerProfile: { id: 1, storeName: 'Fictional Solar', kycStatus: 'approved' },
        route: '/seller/gst-settings',
      },
    )
    expect(screen.getByRole('link', { name: /GST & Invoice Settings/i })).toHaveAttribute('href', '/seller/gst-settings')
    expect(screen.queryByRole('link', { name: /Tax Configuration/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Seller GST Verification/i })).not.toBeInTheDocument()
  })

  it('renders graceful unavailable state when migration 027 is missing across Admin and Seller GST pages', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url)
      if (u.includes('/admin/gst/governance-status')) {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { schemaReady: false, activeAdminCount: 1, makerCheckerReady: false } }), { status: 200 }))
      }
      if (u.includes('/admin/categories')) {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: [] }), { status: 200 }))
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data: { schemaReady: false, items: [], settings: null, sellerProfileSummary: { sellerId: 1, kycStatus: 'approved' } },
          }),
          { status: 200 },
        ),
      )
    })

    const sellerView = renderWithAuth(<SellerGstSettingsPage />, {
      user: { id: 10, role: 'seller', fullName: 'Fictional Seller' },
      sellerProfile: { id: 1, storeName: 'Fictional Solar', kycStatus: 'approved' },
      route: '/seller/gst-settings',
    })
    expect(await screen.findByText(/until database migration 027 is applied/i)).toBeInTheDocument()
    sellerView.unmount()

    const adminTaxView = renderWithAuth(<AdminTaxConfigurationPage />, {
      user: { id: 1, role: 'admin', fullName: 'Fictional Admin' },
      route: '/admin/gst/tax-profiles',
    })
    expect(await screen.findByText(/Migration 027 is not yet applied/i)).toBeInTheDocument()
    adminTaxView.unmount()

    renderWithAuth(<AdminSellerGstQueuePage />, {
      user: { id: 1, role: 'admin', fullName: 'Fictional Admin' },
      route: '/admin/gst/sellers',
    })
    expect(await screen.findByText(/Migration 027 is not yet applied/i)).toBeInTheDocument()
  })

  it('defaults undeclared turnover/e-invoice to unknown, locks KYC identity fields, validates GSTIN, and prevents duplicate submit', async () => {
    let resolveSubmit
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
      const u = String(url)
      if (u.includes('/seller/gst-settings/submit') && opts.method === 'POST') {
        return new Promise((resolve) => {
          resolveSubmit = () =>
            resolve(
              new Response(
                JSON.stringify({
                  success: true,
                  data: {
                    sellerId: 1,
                    legalBusinessName: 'Fictional Solar Pvt Ltd',
                    storeName: 'Fictional Solar',
                    gstRegistrationType: 'regular',
                    gstin: FICTIONAL_GSTIN_VALID,
                    gstStateCode: '27',
                    registeredAddressLine1: 'Plot 14, MIDC',
                    registeredCity: 'Pune',
                    registeredState: 'Maharashtra',
                    registeredPincode: '411019',
                    invoicePrefix: 'FS',
                    creditNotePrefix: 'FSCN',
                    authorizedSignatoryName: 'Fictional Signatory',
                    platformInvoiceAuthorized: true,
                    precedingFyTurnoverBand: 'unknown',
                    crossed5crSince201718: 'unknown',
                    eInvoiceApplicability: 'unknown',
                    verificationStatus: 'pending_review',
                  },
                }),
                { status: 200 },
              ),
            )
        })
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              schemaReady: true,
              settings: {
                sellerId: 1,
                legalBusinessName: 'Fictional Solar Pvt Ltd',
                storeName: 'Fictional Solar',
                gstRegistrationType: 'regular',
                gstin: FICTIONAL_GSTIN_INVALID,
                gstStateCode: '27',
                registeredAddressLine1: 'Plot 14, MIDC',
                registeredCity: 'Pune',
                registeredState: 'Maharashtra',
                registeredPincode: '411019',
                invoicePrefix: 'FS',
                creditNotePrefix: 'FSCN',
                authorizedSignatoryName: 'Fictional Signatory',
                platformInvoiceAuthorized: true,
                verificationStatus: 'rejected',
                rejectionReason: 'GSTIN checksum mismatch.',
              },
              sellerProfileSummary: { sellerId: 1, kycStatus: 'approved', businessName: 'Fictional Solar Pvt Ltd', storeName: 'Fictional Solar' },
            },
          }),
          { status: 200 },
        ),
      )
    })

    renderWithAuth(<SellerGstSettingsPage />, {
      user: { id: 10, role: 'seller', fullName: 'Fictional Seller' },
      sellerProfile: { id: 1, storeName: 'Fictional Solar', kycStatus: 'approved' },
      route: '/seller/gst-settings',
    })

    expect(await screen.findByText(/Changes required:/i)).toBeInTheDocument()
    expect(screen.getByText(/GSTIN checksum mismatch\./i)).toBeInTheDocument()

    // Undeclared turnover/e-invoice fields default to 'unknown'
    expect(screen.getByLabelText(/Preceding financial-year turnover band/i)).toHaveValue('unknown')
    expect(screen.getByLabelText(/Crossed ₹5 crore turnover in any year since 2017-18\?/i)).toHaveValue('unknown')
    expect(screen.getByLabelText(/E-invoicing applicability/i)).toHaveValue('unknown')

    // KYC-approved identity fields are locked (readOnly)
    expect(screen.getByLabelText(/Legal business name/i)).toHaveAttribute('readonly')
    expect(screen.getByLabelText(/Store display name/i)).toHaveAttribute('readonly')

    // Invalid GSTIN checksum blocked client-side
    const submitBtn = screen.getByRole('button', { name: /Submit for Verification/i })
    fireEvent.click(submitBtn)
    expect(await screen.findByText(/GSTIN checksum verification failed/i)).toBeInTheDocument()

    // Fix GSTIN and submit -> button disables while pending (no duplicate submissions)
    fireEvent.change(screen.getByLabelText(/GSTIN \(15 characters\)/i), {
      target: { value: FICTIONAL_GSTIN_VALID },
    })
    fireEvent.click(submitBtn)
    await waitFor(() => expect(submitBtn).toBeDisabled())
    fireEvent.click(submitBtn)
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes('/seller/gst-settings/submit'))).toHaveLength(1)

    resolveSubmit()
    expect(await screen.findByText(/submitted for administrator verification/i)).toBeInTheDocument()
  })

  it('enforces Admin Tax Configuration validation, maker-checker governance, <2 admin warning, versioning, and category mapping', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
      const u = String(url)
      if (u.includes('/admin/gst/governance-status')) {
        return Promise.resolve(
          new Response(JSON.stringify({ success: true, data: { schemaReady: true, activeAdminCount: 1, makerCheckerReady: false } }), { status: 200 }),
        )
      }
      if (u.includes('/admin/gst/tax-profiles/2/activate') && opts.method === 'POST') {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { id: 2, workflowStatus: 'active' } }), { status: 200 }))
      }
      if (u.includes('/admin/gst/tax-profiles') && opts.method === 'POST') {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { id: 5 } }), { status: 201 }))
      }
      if (u.includes('/admin/gst/tax-profiles')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                schemaReady: true,
                governanceStatus: { activeAdminCount: 2, makerCheckerReady: true },
                items: [
                  {
                    id: 1,
                    profileKeyId: 100,
                    profileCode: 'FICTIONAL_SOLAR_A',
                    profileName: 'Fictional Solar Profile A',
                    codeType: 'HSN',
                    hsnSacCode: '99990001',
                    taxability: 'taxable',
                    gstRatePercent: 12,
                    uqc: 'NOS',
                    versionNo: 1,
                    workflowStatus: 'active',
                    effectiveFrom: '2025-01-01',
                    effectiveTo: null,
                    createdBy: 1,
                    lastFinancialEditorId: 1,
                    isActive: true,
                  },
                  {
                    id: 2,
                    profileKeyId: 101,
                    profileCode: 'FICTIONAL_SOLAR_B',
                    profileName: 'Fictional Pending Profile',
                    codeType: 'HSN',
                    hsnSacCode: '99990001',
                    taxability: 'taxable',
                    gstRatePercent: 18,
                    uqc: 'NOS',
                    versionNo: 1,
                    workflowStatus: 'pending_activation',
                    effectiveFrom: '2025-02-01',
                    effectiveTo: null,
                    createdBy: 99,
                    lastFinancialEditorId: 99,
                    isActive: false,
                  },
                  {
                    id: 3,
                    profileKeyId: 102,
                    profileCode: 'FICTIONAL_SELF_PENDING',
                    profileName: 'Fictional Self Pending',
                    codeType: 'HSN',
                    hsnSacCode: '99990002',
                    taxability: 'taxable',
                    gstRatePercent: 5,
                    uqc: 'NOS',
                    versionNo: 1,
                    workflowStatus: 'pending_activation',
                    effectiveFrom: '2025-03-01',
                    effectiveTo: null,
                    createdBy: 1,
                    lastFinancialEditorId: 1,
                    isActive: false,
                  },
                ],
              },
            }),
            { status: 200 },
          ),
        )
      }
      if (u.includes('/admin/gst/category-defaults') && opts.method && opts.method !== 'GET') {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { saved: true } }), { status: 200 }))
      }
      if (u.includes('/admin/gst/category-defaults')) {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { schemaReady: true, items: [] } }), { status: 200 }))
      }
      if (u.includes('/admin/categories')) {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: [{ id: 1, name: 'Solar Panels' }] }), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }))
    })

    const admin = { id: 1, role: 'admin', fullName: 'Fictional Admin' }
    renderWithAuth(<AdminTaxConfigurationPage />, { user: admin, route: '/admin/gst/tax-profiles' })

    expect(await screen.findByText('Fictional Solar Profile A')).toBeInTheDocument()
    // Governance ready with 2 active admins
    expect(await screen.findByText(/Active Administrators: 2/i)).toBeInTheDocument()

    // Empty initial GST rate default
    const rateInput = screen.getByLabelText(/GST rate \(%\)/i)
    expect(rateInput.value).toBe('')

    // Maker-checker self-created profile cannot be activated by creator (id=1)
    const activateBtns = screen.getAllByRole('button', { name: /^Activate$/i })
    expect(activateBtns[0]).not.toBeDisabled() // createdBy: 99
    expect(activateBtns[1]).toBeDisabled() // createdBy: 1

    // Activate another admin's pending profile with ConfirmDialog
    fireEvent.click(activateBtns[0])
    expect(await screen.findByText(/Activate GST tax profile version\?/i)).toBeInTheDocument()
    const allActivateButtons = screen.getAllByRole('button', { name: /^Activate$/i })
    fireEvent.click(allActivateButtons[allActivateButtons.length - 1])
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/admin/gst/tax-profiles/2/activate'), expect.objectContaining({ method: 'POST' })),
    )

    // Active profile immutability: clicking "New version" starts a new draft under the same profileKeyId
    fireEvent.click(screen.getAllByRole('button', { name: /New version/i })[0])
    expect(await screen.findByText(/Preparing a new version under profile key #100/i)).toBeInTheDocument()

    // Validation: effectiveTo < effectiveFrom blocked
    fireEvent.change(screen.getByLabelText(/Profile name/i), { target: { value: 'Fictional Battery 18%' } })
    fireEvent.change(screen.getByLabelText(/HSN \/ SAC code/i), { target: { value: '99990003' } })
    fireEvent.change(rateInput, { target: { value: '18' } })
    fireEvent.change(screen.getAllByLabelText(/Effective from/i)[0], { target: { value: '2026-06-01' } })
    fireEvent.change(screen.getAllByLabelText(/Effective until/i)[0], { target: { value: '2026-05-01' } })
    fireEvent.click(screen.getByRole('button', { name: /Create Draft Tax Profile/i }))
    expect(await screen.findByText(/Effective-until date cannot be earlier than effective-from date/i)).toBeInTheDocument()

    // Valid dates -> creates draft tax profile
    fireEvent.change(screen.getAllByLabelText(/Effective until/i)[0], { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: /Create Draft Tax Profile/i }))
    expect(await screen.findByText(/Draft tax profile version created/i)).toBeInTheDocument()

    // Category mapping
    fireEvent.change(screen.getByLabelText(/^Category/i, { selector: 'select' }), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText(/Active tax profile/i), { target: { value: '1' } })
    fireEvent.change(screen.getAllByLabelText(/Effective from/i)[1], { target: { value: '2025-01-01' } })
    fireEvent.click(screen.getByRole('button', { name: /Authorize Category Profile/i }))
    expect(await screen.findByText(/Category tax mapping saved/i)).toBeInTheDocument()
  })

  it('shows <2 active admins maker-checker warning on AdminTaxConfigurationPage', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url)
      if (u.includes('/admin/gst/tax-profiles')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                schemaReady: true,
                governanceStatus: { activeAdminCount: 1, makerCheckerReady: false },
                items: [],
              },
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: { schemaReady: true, items: [] } }), { status: 200 }))
    })
    renderWithAuth(<AdminTaxConfigurationPage />, { user: { id: 1, role: 'admin', fullName: 'Fictional Admin' }, route: '/admin/gst/tax-profiles' })
    expect(await screen.findByText(/Active Administrators: 1/i)).toBeInTheDocument()
    expect(screen.getByText(/At least 2 active administrator accounts are required to activate tax profiles/i)).toBeInTheDocument()
  })

  it('allows Super Admin to inspect seller GST details, approve via ConfirmDialog, or reject with reason >= 5 chars', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
      const u = String(url)
      if (u.includes('/admin/gst/sellers/1/review') && opts.method === 'POST') {
        const body = JSON.parse(opts.body)
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { verificationStatus: body.decision === 'approve' ? 'approved' : 'rejected' } }), { status: 200 }))
      }
      if (u.includes('/admin/gst/sellers/1')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                sellerId: 1,
                legalBusinessName: 'Fictional Solar Pvt Ltd',
                storeName: 'Fictional Solar',
                gstRegistrationType: 'regular',
                gstin: FICTIONAL_GSTIN_VALID,
                gstStateCode: '27',
                registeredAddressLine1: 'Plot 14, MIDC',
                registeredCity: 'Pune',
                registeredState: 'Maharashtra',
                registeredPincode: '411019',
                invoicePrefix: 'FS',
                creditNotePrefix: 'FSCN',
                authorizedSignatoryName: 'Fictional Signatory',
                platformInvoiceAuthorized: true,
                precedingFyTurnoverBand: 'up_to_5cr',
                crossed5crSince201718: 'no',
                eInvoiceApplicability: 'not_applicable',
                gstRegistryStatus: 'active_verified',
                verificationStatus: 'pending_review',
              },
            }),
            { status: 200 },
          ),
        )
      }
      if (u.includes('/admin/gst/sellers')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                schemaReady: true,
                governanceStatus: { activeAdminCount: 2, makerCheckerReady: true },
                items: [
                  {
                    id: 1,
                    sellerId: 1,
                    legalBusinessName: 'Fictional Solar Pvt Ltd',
                    storeName: 'Fictional Solar',
                    gstin: FICTIONAL_GSTIN_VALID,
                    gstStateCode: '27',
                    verificationStatus: 'pending_review',
                    sellerKycStatus: 'approved',
                  },
                ],
                total: 1,
                page: 1,
                pageSize: 15,
              },
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }))
    })

    renderWithAuth(<AdminSellerGstQueuePage />, { user: { id: 1, role: 'admin', fullName: 'Fictional Admin' }, route: '/admin/gst/sellers' })
    expect(await screen.findByText('Fictional Solar Pvt Ltd')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Inspect/i }))
    expect(await screen.findByText(/Seller-Declared Details/i)).toBeInTheDocument()
    expect(screen.getByText(/Addresses & Verification Record/i)).toBeInTheDocument()

    // Rejection requires >= 5 chars (button disabled below 5 chars)
    fireEvent.change(screen.getByLabelText(/Rejection reason/i), { target: { value: 'bad' } })
    expect(screen.getByRole('button', { name: /Reject with Reason/i })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/Rejection reason/i), { target: { value: 'GSTIN mismatch on document' } })
    expect(screen.getByRole('button', { name: /Reject with Reason/i })).not.toBeDisabled()

    // Approve via ConfirmDialog
    fireEvent.click(screen.getByRole('button', { name: /Approve GST Settings/i }))
    fireEvent.click(await screen.findByRole('button', { name: /^Approve$/i }))
    expect(await screen.findByText(/Seller GST settings approved/i)).toBeInTheDocument()
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/admin/gst/sellers/1/review'), expect.objectContaining({ method: 'POST' }))
  })

  it('renders ProductTaxClassificationPanel, handles category change clearing, empty classifications, and declaration checkbox', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
      const u = String(url)
      if (u.includes('/seller/products/10/tax') && opts.method === 'PUT') {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { taxProfileId: 1 } }), { status: 200 }))
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              schemaReady: true,
              categoryId: 1,
              assignment: null,
              suggestedCategoryDefault: {
                taxProfileId: 1,
                profileName: 'Fictional Solar 12%',
                codeType: 'HSN',
                hsnSacCode: '99990001',
                gstRatePercent: 12,
                uqc: 'NOS',
              },
              activeProfiles: [
                {
                  id: 1,
                  profileName: 'Fictional Solar 12%',
                  codeType: 'HSN',
                  hsnSacCode: '99990001',
                  gstRatePercent: 12,
                  uqc: 'NOS',
                },
              ],
              invoiceReadiness: 'incomplete',
            },
          }),
          { status: 200 },
        ),
      )
    })

    const sharedClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    const { rerender } = renderWithAuth(<ProductTaxClassificationPanel productId={10} selectedCategoryId={1} isEditable />, {
      user: { id: 10, role: 'seller' },
      queryClient: sharedClient,
    })

    expect(await screen.findByText(/Suggested category default:/i)).toBeInTheDocument()

    // Save disabled without declaration checkbox
    expect(screen.getByRole('button', { name: /Save tax classification/i })).toBeDisabled()

    // Check declaration and save
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /Save tax classification/i }))
    expect(await screen.findByText(/Tax classification saved/i)).toBeInTheDocument()
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/seller/products/10/tax'), expect.objectContaining({ method: 'PUT' }))

    // Unsaved category change clears selection and warns
    rerender(
      <QueryClientProvider client={sharedClient}>
        <MemoryRouter>
          <AuthContext.Provider
            value={{
              user: { id: 10, role: 'seller' },
              sellerProfile: null,
              status: 'authenticated',
              isAuthenticated: true,
              isLoading: false,
              login: vi.fn(),
              logout: vi.fn(),
              refresh: vi.fn(),
            }}
          >
            <ProductTaxClassificationPanel productId={10} selectedCategoryId={2} isEditable />
          </AuthContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByText(/Product category changed\. Previous tax classification was cleared/i)).toBeInTheDocument()
  })

  it('shows empty classifications message when no active profiles exist', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: { schemaReady: true, assignment: null, suggestedCategoryDefault: null, activeProfiles: [], invoiceReadiness: 'incomplete' },
        }),
        { status: 200 },
      ),
    )

    renderWithAuth(<ProductTaxClassificationPanel productId={10} selectedCategoryId={1} isEditable />, {
      user: { id: 10, role: 'seller' },
    })
    expect(await screen.findByText(/No active tax classifications are configured by an administrator yet/i)).toBeInTheDocument()
  })

  it('keeps CheckoutPage B2C default collapsed, validates B2B GSTIN, and keeps GSTIN out of console/storage/URL', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchSpy = mockCheckoutApis()

    renderWithAuth(<CheckoutPage />, { user: { id: 5, role: 'buyer' }, route: '/checkout' })

    const b2bToggle = await screen.findByRole('button', { name: /Purchasing for a business\? Add GST details/i })
    expect(b2bToggle).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(b2bToggle)
    expect(b2bToggle).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(screen.getByLabelText(/Include business GSTIN & legal name/i))
    fireEvent.change(screen.getByLabelText(/Business legal name/i), { target: { value: 'Fictional Grid Corp' } })
    fireEvent.change(screen.getByLabelText(/Buyer GSTIN/i), { target: { value: FICTIONAL_GSTIN_INVALID } })

    const confirmBtns = await screen.findAllByRole('button', { name: /Confirm & Pay/i })
    fireEvent.click(confirmBtns[0])
    expect(await screen.findByText(/GSTIN checksum verification failed/i)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Buyer GSTIN/i), { target: { value: FICTIONAL_GSTIN_VALID } })
    fireEvent.click(confirmBtns[0])

    await waitFor(() => {
      const confirmCall = fetchSpy.mock.calls.find(([url]) => String(url).endsWith('/api/v1/checkout'))
      expect(confirmCall).toBeTruthy()
      const sentBody = JSON.parse(confirmCall[1].body)
      expect(sentBody.businessBilling.isBusinessPurchase).toBe(true)
      expect(sentBody.businessBilling.buyerGstin).toBe(FICTIONAL_GSTIN_VALID)
    })

    // Privacy check: no GSTIN leaked to storage, URL, or console
    expect(JSON.stringify(localStorage)).not.toContain(FICTIONAL_GSTIN_VALID)
    expect(JSON.stringify(sessionStorage)).not.toContain(FICTIONAL_GSTIN_VALID)
    expect(window.location.href).not.toContain(FICTIONAL_GSTIN_VALID)
    for (const spy of [logSpy, warnSpy, errorSpy]) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(FICTIONAL_GSTIN_VALID)
    }
  })

  it('handles 422 b2b_not_available and 422 b2b_einvoice_seller_blocked with explicit individual-purchase confirmation and no raw codes', async () => {
    let attempt = 0
    const fetchSpy = mockCheckoutApis({
      confirmHandler: () => {
        attempt += 1
        if (attempt === 1) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                success: false,
                error: { code: 'b2b_not_available', message: 'Business purchase not available yet.' },
              }),
              { status: 422 },
            ),
          )
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: false,
              error: {
                code: 'b2b_einvoice_seller_blocked',
                message: 'Blocked by seller e-invoice status.',
                details: { blockedSellers: [{ sellerId: 1, storeName: 'Fictional Solar Co' }, { sellerId: 2, storeName: 'Fictional Wind Co' }] },
              },
            }),
            { status: 422 },
          ),
        )
      },
    })

    renderWithAuth(<CheckoutPage />, { user: { id: 5, role: 'buyer' }, route: '/checkout' })

    fireEvent.click(await screen.findByRole('button', { name: /Purchasing for a business\? Add GST details/i }))
    fireEvent.click(screen.getByLabelText(/Include business GSTIN & legal name/i))
    fireEvent.change(screen.getByLabelText(/Business legal name/i), { target: { value: 'Fictional Grid Corp' } })
    fireEvent.change(screen.getByLabelText(/Buyer GSTIN/i), { target: { value: FICTIONAL_GSTIN_VALID } })

    const confirmBtns = await screen.findAllByRole('button', { name: /Confirm & Pay/i })
    fireEvent.click(confirmBtns[0])

    // 422 b2b_not_available -> friendly message, no raw error code
    expect(await screen.findByText(/Business purchases with GST billing are not available yet/i)).toBeInTheDocument()
    expect(screen.queryByText(/b2b_not_available/i)).not.toBeInTheDocument()

    // Trigger 2nd attempt -> 422 b2b_einvoice_seller_blocked multi-seller
    fireEvent.click(confirmBtns[0])
    expect(await screen.findByText(/Fictional Solar Co/i)).toBeInTheDocument()
    expect(screen.getByText(/Fictional Wind Co/i)).toBeInTheDocument()
    expect(screen.queryByText(/b2b_einvoice_seller_blocked/i)).not.toBeInTheDocument()

    // Explicit switch requires confirmation and does NOT auto-submit or discard entered details
    fireEvent.click(screen.getByRole('button', { name: /Continue as an individual purchase/i }))
    expect(screen.getByText(/Place order without a business GST invoice\?/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Confirm individual purchase/i }))

    expect(fetchSpy.mock.calls.filter(([u]) => String(u).endsWith('/api/v1/checkout'))).toHaveLength(2)
    // Re-open B2B section -> entered details are preserved
    fireEvent.click(screen.getByRole('button', { name: /Purchasing for a business\? Add GST details/i }))
    expect(screen.getByLabelText(/Include business GSTIN & legal name/i)).not.toBeChecked()
    fireEvent.click(screen.getByLabelText(/Include business GSTIN & legal name/i))
    expect(screen.getByLabelText(/Business legal name/i)).toHaveValue('Fictional Grid Corp')
    expect(screen.getByLabelText(/Buyer GSTIN/i)).toHaveValue(FICTIONAL_GSTIN_VALID)
  })

  it('handles 503 gst_calculation_unavailable without offering an individual-purchase workaround or leaking raw codes', async () => {
    mockCheckoutApis({
      confirmHandler: () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              success: false,
              error: { code: 'gst_calculation_unavailable', message: 'GST calculation unavailable.' },
            }),
            { status: 503 },
          ),
        ),
    })

    renderWithAuth(<CheckoutPage />, { user: { id: 5, role: 'buyer' }, route: '/checkout' })

    const confirmBtns = await screen.findAllByRole('button', { name: /Confirm & Pay/i })
    fireEvent.click(confirmBtns[0])

    expect(await screen.findByText(/Tax calculation is temporarily unavailable/i)).toBeInTheDocument()
    expect(screen.queryByText(/gst_calculation_unavailable/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Continue as an individual purchase/i })).not.toBeInTheDocument()
  })

  it('supports error and retry recovery on SellerGstSettingsPage', async () => {
    let shouldFail = true
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      if (String(url).includes('/seller/gst-settings') && shouldFail) {
        shouldFail = false
        return Promise.resolve(
          new Response(JSON.stringify({ success: false, error: { message: 'Temporary GST fetch failure' } }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }),
        )
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              schemaReady: true,
              settings: {
                sellerId: 1,
                legalBusinessName: 'Fictional Solar Pvt Ltd',
                storeName: 'Fictional Solar',
                gstRegistrationType: 'unregistered',
                verificationStatus: 'draft',
              },
              sellerProfileSummary: { sellerId: 1, kycStatus: 'approved' },
            },
          }),
          { status: 200 },
        ),
      )
    })

    renderWithAuth(<SellerGstSettingsPage />, {
      user: { id: 10, role: 'seller', fullName: 'Fictional Seller' },
      sellerProfile: { id: 1, storeName: 'Fictional Solar', kycStatus: 'approved' },
      route: '/seller/gst-settings',
    })

    expect(await screen.findByText(/Temporary GST fetch failure/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Try again/i }))
    expect(await screen.findByLabelText(/Legal business name/i)).toBeInTheDocument()
  })

  it('hides Admin and Seller GST links from public/buyer SiteHeader navigation', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ success: true, data: { items: [], unreadCount: 0 } }), { status: 200 }))
    renderWithAuth(<SiteHeader />, { user: { id: 5, role: 'buyer', fullName: 'Fictional Buyer' }, route: '/products' })
    expect(screen.queryByRole('link', { name: /Tax Configuration/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Seller GST Verification/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /GST & Invoice Settings/i })).not.toBeInTheDocument()
  })

  it('handles schemaReady false and optional basePriceExclGstPaise on ProductTaxClassificationPanel', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
      if (String(url).includes('/seller/products/10/tax') && opts.method === 'PUT') {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { taxProfileId: 1 } }), { status: 200 }))
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              schemaReady: true,
              categoryId: 1,
              assignment: null,
              suggestedCategoryDefault: null,
              activeProfiles: [{ id: 1, profileName: 'Fictional Solar 12%', codeType: 'HSN', hsnSacCode: '99990001', gstRatePercent: 12, uqc: 'NOS' }],
              invoiceReadiness: 'incomplete',
            },
          }),
          { status: 200 },
        ),
      )
    })

    const view = renderWithAuth(<ProductTaxClassificationPanel productId={10} selectedCategoryId={1} isEditable />, {
      user: { id: 10, role: 'seller' },
    })
    fireEvent.change(await screen.findByLabelText(/Category-authorized tax profile/i), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText(/Base unit price excl\. GST/i), { target: { value: '1000.50' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /Save tax classification/i }))
    expect(await screen.findByText(/Tax classification saved/i)).toBeInTheDocument()
    const putCall = fetchSpy.mock.calls.find(([, opts]) => opts?.method === 'PUT')
    expect(JSON.parse(putCall[1].body)).toMatchObject({ taxProfileId: 1, basePriceExclGstPaise: 100050, sellerDeclarationAccepted: true })
    view.unmount()

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { schemaReady: false } }), { status: 200 }),
    )
    renderWithAuth(<ProductTaxClassificationPanel productId={10} selectedCategoryId={1} isEditable />, {
      user: { id: 10, role: 'seller' },
    })
    expect(await screen.findByText(/unavailable until migration 027 is applied/i)).toBeInTheDocument()
  })

  it('blocks lastFinancialEditorId from activating, validates non-taxable rate 0%, and supports status/search filters', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url)
      if (u.includes('/admin/gst/tax-profiles')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                schemaReady: true,
                governanceStatus: { activeAdminCount: 2, makerCheckerReady: true },
                items: [
                  {
                    id: 11,
                    profileKeyId: 201,
                    profileCode: 'FICTIONAL_EDITED',
                    profileName: 'Fictional Editor Blocked',
                    codeType: 'HSN',
                    hsnSacCode: '99990011',
                    taxability: 'taxable',
                    gstRatePercent: 12,
                    uqc: 'NOS',
                    versionNo: 1,
                    workflowStatus: 'pending_activation',
                    effectiveFrom: '2025-01-01',
                    createdBy: 99,
                    lastFinancialEditorId: 1,
                  },
                  {
                    id: 12,
                    profileKeyId: 202,
                    profileCode: 'FICTIONAL_ACTIVE',
                    profileName: 'Fictional Active Exempt',
                    codeType: 'HSN',
                    hsnSacCode: '99990012',
                    taxability: 'exempt',
                    gstRatePercent: 0,
                    uqc: 'NOS',
                    versionNo: 1,
                    workflowStatus: 'active',
                    effectiveFrom: '2025-01-01',
                    createdBy: 99,
                    lastFinancialEditorId: 99,
                  },
                ],
              },
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: { schemaReady: true, items: [] } }), { status: 200 }))
    })

    renderWithAuth(<AdminTaxConfigurationPage />, { user: { id: 1, role: 'admin', fullName: 'Fictional Admin' }, route: '/admin/gst/tax-profiles' })
    expect(await screen.findByText('Fictional Editor Blocked')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Activate$/i })).toBeDisabled()

    // Non-taxable profile with non-zero GST rate rejected client-side
    fireEvent.change(screen.getByLabelText(/Profile name/i), { target: { value: 'Fictional Invalid Exempt' } })
    fireEvent.change(screen.getByLabelText(/HSN \/ SAC code/i), { target: { value: '99990099' } })
    fireEvent.change(screen.getByLabelText(/Tax treatment/i), { target: { value: 'exempt' } })
    fireEvent.change(screen.getByLabelText(/GST rate \(%\)/i), { target: { value: '5' } })
    fireEvent.change(screen.getAllByLabelText(/Effective from/i)[0], { target: { value: '2026-01-01' } })
    fireEvent.click(screen.getByRole('button', { name: /Create Draft Tax Profile/i }))
    expect(await screen.findByText(/Exempt, nil-rated, or non-GST profiles must have a 0% GST rate/i)).toBeInTheDocument()

    // Filter by search
    fireEvent.change(screen.getByLabelText(/Search tax profiles/i), { target: { value: 'Exempt' } })
    expect(screen.getByText('Fictional Active Exempt')).toBeInTheDocument()
    expect(screen.queryByText('Fictional Editor Blocked')).not.toBeInTheDocument()
  })

  it('handles 503 gst_foundation_unavailable without offering individual-purchase workaround or leaking raw codes', async () => {
    mockCheckoutApis({
      confirmHandler: () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              success: false,
              error: { code: 'gst_foundation_unavailable', message: 'GST foundation unavailable.' },
            }),
            { status: 503 },
          ),
        ),
    })

    renderWithAuth(<CheckoutPage />, { user: { id: 5, role: 'buyer' }, route: '/checkout' })

    const confirmBtns = await screen.findAllByRole('button', { name: /Confirm & Pay/i })
    fireEvent.click(confirmBtns[0])

    expect(await screen.findByText(/Tax calculation is temporarily unavailable/i)).toBeInTheDocument()
    expect(screen.queryByText(/gst_foundation_unavailable/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Continue as an individual purchase/i })).not.toBeInTheDocument()
  })

  it('displays debounced Seller GST Price Preview in ProductTaxClassificationPanel without modifying product gross price', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
      const u = String(url)
      if (u.includes('/seller/gst/price-preview') && opts.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                isPreview: true,
                livePricingEnabled: false,
                taxProfileId: 1,
                codeType: 'HSN',
                hsnSacCode: '99990001',
                gstRatePercent: 18,
                baseUnitPriceExclGstPaise: 1000000,
                unitGstPaise: 180000,
                customerUnitPriceInclGstPaise: 1180000,
              },
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              schemaReady: true,
              categoryId: 1,
              assignment: null,
              suggestedCategoryDefault: null,
              activeProfiles: [{ id: 1, profileName: 'Fictional 18%', codeType: 'HSN', hsnSacCode: '99990001', gstRatePercent: 18, uqc: 'NOS' }],
              invoiceReadiness: 'incomplete',
            },
          }),
          { status: 200 },
        ),
      )
    })

    renderWithAuth(<ProductTaxClassificationPanel productId={10} selectedCategoryId={1} isEditable />, {
      user: { id: 10, role: 'seller' },
    })

    fireEvent.change(await screen.findByLabelText(/Category-authorized tax profile/i), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText(/Base unit price excl\. GST/i), { target: { value: '10000' } })

    expect(await screen.findByText(/Base Selling Price \(Excluding GST\)/i, {}, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.getByText(/GST Pricing Preview \(Live GST pricing disabled\)/i)).toBeInTheDocument()
    expect(screen.getByText(/Customer Selling Price \(Including GST\)/i)).toBeInTheDocument()
    expect(screen.getByText(/₹11,800/i)).toBeInTheDocument()
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('/seller/gst/price-preview'))).toBe(true)
  })

  it('displays authoritative buyer GST breakdown on CheckoutPage when returned by backend and hides it when absent', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url)
      if (u.includes('/buyer/addresses')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                items: [{ id: 1, label: 'Home', recipientName: 'Fictional Buyer', phone: '9876543210', line1: '12 Solar Lane', city: 'Pune', stateCode: 'MH', pincode: '411001', isDefault: true }],
              },
            }),
            { status: 200 },
          ),
        )
      }
      if (u.includes('/payments/config')) {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { enabled: false } }), { status: 200 }))
      }
      if (u.includes('/checkout/preview')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                valid: true,
                previewToken: 'tok-fictional-gst-breakdown',
                sellerGroups: [
                  {
                    sellerId: 1,
                    storeName: 'Fictional Solar Co',
                    sellerStateCode: 'MH',
                    itemSubtotalPaise: 1180000,
                    items: [{ productId: 10, title: 'Fictional Panel', quantity: 1, unitPricePaise: 1180000, lineTotalPaise: 1180000 }],
                  },
                ],
                summary: {
                  itemSubtotalPaise: 1180000,
                  shippingTotalPaise: 0,
                  grandTotalPaise: 1180000,
                  sellerOrderCount: 1,
                  gstBreakdown: {
                    taxableValuePaise: 1000000,
                    cgstPaise: 90000,
                    sgstPaise: 90000,
                    utgstPaise: 0,
                    igstPaise: 0,
                    totalGstPaise: 180000,
                    grandTotalPaise: 1180000,
                  },
                },
              },
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }))
    })

    renderWithAuth(<CheckoutPage />, { user: { id: 5, role: 'buyer' }, route: '/checkout' })

    expect(await screen.findByText(/Taxable value/i)).toBeInTheDocument()
    expect(screen.getByText(/Included GST/i)).toBeInTheDocument()
    expect(screen.getByText(/^CGST$/i)).toBeInTheDocument()
    expect(screen.getByText(/^SGST$/i)).toBeInTheDocument()
    expect(screen.getByText(/₹10,000/i)).toBeInTheDocument()
    expect(screen.getByText(/₹1,800/i)).toBeInTheDocument()
  })
})
