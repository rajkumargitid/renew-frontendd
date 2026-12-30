import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BuyerOrderInvoicesPanel } from '../components/buyer/BuyerOrderInvoicesPanel.jsx'
import { SellerOrderInvoicePanel } from '../components/seller/SellerOrderInvoicePanel.jsx'
import { AuthContext } from '../context/AuthContext.jsx'
import { AdminDashboardLayout } from '../layouts/Dashboard/AdminDashboardLayout.jsx'
import { SellerDashboardLayout } from '../layouts/Dashboard/SellerDashboardLayout.jsx'
import { AdminEwayBillConfigPage } from '../pages/admin/AdminEwayBillConfigPage.jsx'
import { AdminInvoicesPage } from '../pages/admin/AdminInvoicesPage.jsx'
import { AdminTaxConfigurationPage } from '../pages/admin/AdminTaxConfigurationPage.jsx'
import { SellerInvoicesPage } from '../pages/seller/SellerInvoicesPage.jsx'

function renderWithAuth(ui, { user, sellerProfile = null, route = '/' } = {}) {
  const client = new QueryClient({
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

describe('D19.3B.2 + D19.3B.3 Frontend Invoices, Retirement & E-Way Bill UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('exposes Admin Invoice Management & E-Way Bill Configuration and Seller My Invoices nav links', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ success: true, data: { items: [], unreadCount: 0 } }), { status: 200 }))

    const adminView = renderWithAuth(
      <AdminDashboardLayout breadcrumbs={[{ label: 'GST' }]}>
        <div>Body</div>
      </AdminDashboardLayout>,
      { user: { id: 1, role: 'admin', fullName: 'Fictional Admin' } },
    )
    expect(screen.getByRole('link', { name: /Invoice Management/i })).toHaveAttribute('href', '/admin/gst/invoices')
    expect(screen.getByRole('link', { name: /E-Way Bill Configuration/i })).toHaveAttribute('href', '/admin/gst/eway-bills')
    adminView.unmount()

    renderWithAuth(
      <SellerDashboardLayout breadcrumbs={[{ label: 'Invoices' }]}>
        <div>Body</div>
      </SellerDashboardLayout>,
      { user: { id: 2, role: 'seller', fullName: 'Fictional Seller' }, sellerProfile: { id: 1, storeName: 'Fictional Solar', kycStatus: 'approved' } },
    )
    expect(screen.getByRole('link', { name: /My Invoices/i })).toHaveAttribute('href', '/seller/invoices')
  })

  it('shows AdminInvoicesPage and AdminEwayBillConfigPage empty/retry states and creates threshold', async () => {
    let failInv = true
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
      const u = String(url)
      if (u.includes('/admin/invoices')) {
        if (failInv) {
          failInv = false
          return Promise.resolve(new Response(JSON.stringify({ success: false, error: { message: 'Fail' } }), { status: 500, headers: { 'Content-Type': 'application/json' } }))
        }
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { items: [], total: 0 } }), { status: 200 }))
      }
      if (u.includes('/admin/gst/eway-thresholds') && opts.method === 'POST') {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { id: 1 } }), { status: 201 }))
      }
      if (u.includes('/admin/gst/eway-thresholds')) {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 }))
    })

    const admin = { id: 1, role: 'admin', fullName: 'Fictional Admin' }
    const invView = renderWithAuth(<AdminInvoicesPage />, { user: admin, route: '/admin/gst/invoices' })
    expect(await screen.findByText(/Could not load invoices/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Try again/i }))
    expect(await screen.findByText(/No invoices found/i)).toBeInTheDocument()
    invView.unmount()

    renderWithAuth(<AdminEwayBillConfigPage />, { user: admin, route: '/admin/gst/eway-bills' })
    expect(await screen.findByText(/No e-way bill thresholds configured/i)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Threshold consignment value/i), { target: { value: '50000' } })
    fireEvent.change(screen.getByLabelText(/Effective from/i), { target: { value: '2026-04-01' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Threshold Configuration/i }))
    expect(await screen.findByText(/E-way bill threshold configuration saved/i)).toBeInTheDocument()
  })

  it('blocks tax profile retirement when active products depend on it on AdminTaxConfigurationPage', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url)
      if (u.includes('/retirement-impact')) {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { activeProductAssignments: 3, canRetire: false } }), { status: 200 }))
      }
      if (u.includes('/admin/gst/tax-profiles')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                schemaReady: true,
                governanceStatus: { activeAdminCount: 2, makerCheckerReady: true },
                items: [{ id: 1, profileKeyId: 10, profileName: 'Fictional Active 12%', codeType: 'HSN', hsnSacCode: '99990001', taxability: 'taxable', gstRatePercent: 12, uqc: 'NOS', versionNo: 1, workflowStatus: 'active', effectiveFrom: '2025-01-01', isActive: true }],
              },
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: { schemaReady: true, items: [] } }), { status: 200 }))
    })

    renderWithAuth(<AdminTaxConfigurationPage />, { user: { id: 1, role: 'admin', fullName: 'Fictional Admin' } })
    fireEvent.click(await screen.findByRole('button', { name: /Retire/i }))
    expect(await screen.findByText(/3 active product\(s\) currently depend on this profile/i)).toBeInTheDocument()
  })

  it('renders SellerOrderInvoicePanel preview & SellerInvoicesPage manual e-way bill entry', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
      const u = String(url)
      if (u.includes('/invoice-preview')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                isPreview: true,
                bannerLabel: 'Invoice Preview — Not a Tax Invoice',
                suborderNo: 'AW-1-S2',
                placeOfSupplyStateCode: '27',
                supplyType: 'intra_sgst',
                eligibility: { eligible: true, reason: 'Ready' },
                supplier: { legalName: 'Fictional Solar', gstin: '27AAPFU0939F1ZV' },
                totals: { taxableValuePaise: 1000000, totalGstPaise: 50000, grandTotalPaise: 1050000 },
              },
            }),
            { status: 200 },
          ),
        )
      }
      if (u.includes('/seller/invoices/5/eway-bill') && opts.method === 'POST') {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { ewayBillNo: '123456789012', validUntil: '2026-12-30T10:00:00.000Z' } }), { status: 200 }))
      }
      if (u.includes('/seller/invoices/5')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: { id: 5, invoiceNumber: 'GH/2627/000001', financialYear: '2026-27', placeOfSupplyStateCode: '27', supplyType: 'intra_state', taxableValuePaise: 1000000, cgstPaise: 25000, sgstPaise: 25000, utgstPaise: 0, igstPaise: 0, grandTotalPaise: 1050000, invoiceStatus: 'issued', ewayBill: null, ewayBillRules: { digitLength: 12, pattern: '^\\d{12}$' } },
            }),
            { status: 200 },
          ),
        )
      }
      if (u.includes('/seller/invoices')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: { items: [{ id: 5, invoiceNumber: 'GH/2627/000001', suborderNo: 'AW-1-S2', taxableValuePaise: 1000000, totalTaxPaise: 50000, grandTotalPaise: 1050000, invoiceStatus: 'issued' }], total: 1 },
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }))
    })

    const seller = { id: 2, role: 'seller', fullName: 'Fictional Seller' }
    const panelView = renderWithAuth(<SellerOrderInvoicePanel suborderId={10} />, { user: seller })
    fireEvent.click(screen.getByRole('button', { name: /Preview Tax Invoice/i }))
    expect(await screen.findByText(/Invoice Preview — Not a Tax Invoice/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Issue Tax Invoice/i })).toBeEnabled()
    panelView.unmount()

    renderWithAuth(<SellerInvoicesPage />, { user: seller, sellerProfile: { id: 2, storeName: 'Fictional Solar', kycStatus: 'approved' } })
    fireEvent.click(await screen.findByRole('button', { name: /^View$/i }))
    expect(await screen.findByText(/No manual e-way bill number recorded yet/i)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/12-digit E-Way Bill number/i), { target: { value: '123456789012' } })
    fireEvent.change(screen.getByLabelText(/Valid until/i), { target: { value: '2026-12-30T10:00' } })
    fireEvent.click(screen.getByRole('button', { name: /Record Manual E-Way Bill/i }))
    await waitFor(() => expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('/eway-bill'))).toBe(true))
  })

  it('renders BuyerOrderInvoicesPanel seller-wise invoices without Download PDF and supports pre-packing billing correction', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
      const u = String(url)
      if (u.includes('/buyer/orders/1/billing') && opts.method === 'PATCH') {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { revisionNo: 2 } }), { status: 200 }))
      }
      if (u.includes('/buyer/orders/1/invoices')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                items: [
                  { id: 7, storeName: 'Fictional Solar', invoiceNumber: 'GH/2627/000001', issuedAt: '2026-05-01T10:00:00.000Z', taxableValuePaise: 1000000, totalTaxPaise: 50000, grandTotalPaise: 1050000, invoiceStatus: 'issued' },
                ],
              },
            }),
            { status: 200 },
          ),
        )
      }
      if (u.includes('/buyer/invoices/7')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: { id: 7, invoiceNumber: 'GH/2627/000001', financialYear: '2026-27', supplierGstin: '27AAPFU0939F1ZV', supplierSnapshot: { legalName: 'Fictional Solar Pvt Ltd' }, cgstPaise: 25000, sgstPaise: 25000, utgstPaise: 0, igstPaise: 0, grandTotalPaise: 1050000 },
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }))
    })

    const buyer = { id: 5, role: 'buyer', fullName: 'Fictional Buyer' }
    const invView = renderWithAuth(
      <BuyerOrderInvoicesPanel orderId={1} activeOrder={{ id: 1, sellerOrders: [{ id: 10, status: 'packed' }] }} />,
      { user: buyer },
    )
    expect(await screen.findByText(/GH\/2627\/000001/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Download PDF/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Update Billing Details/i })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /View Invoice/i }))
    expect(await screen.findByText(/Fictional Solar Pvt Ltd/i)).toBeInTheDocument()
    invView.unmount()

    // Unpacked order with 0 invoices allows billing correction
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
      const u = String(url)
      if (u.includes('/buyer/orders/2/billing') && opts.method === 'PATCH') {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { revisionNo: 2 } }), { status: 200 }))
      }
      if (u.includes('/buyer/orders/2/invoices')) {
        return Promise.resolve(new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }))
    })

    renderWithAuth(
      <BuyerOrderInvoicesPanel orderId={2} activeOrder={{ id: 2, sellerOrders: [{ id: 11, status: 'placed' }] }} />,
      { user: buyer },
    )
    fireEvent.click(await screen.findByRole('button', { name: /Update Billing Details/i }))
    fireEvent.change(screen.getByLabelText(/Business legal name/i), { target: { value: 'Fictional Grid Ltd' } })
    fireEvent.change(screen.getByLabelText(/Buyer GSTIN/i), { target: { value: '27AAPFU0939F1ZV' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Billing Details/i }))
    expect(await screen.findByText(/Order billing details updated/i)).toBeInTheDocument()
    expect(fetchSpy).toBeDefined()
  })

  it('supports Buyer PDF view/download/print, Seller dispatch readiness warning, and Admin PDF retry flow', async () => {
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf-url')
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(window, 'open').mockReturnValue(null)

    const buyer = { id: 5, role: 'buyer', fullName: 'Fictional Buyer' }
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
      const u = String(url)
      if (u.includes('/buyer/orders/10/invoices')) {
        return Promise.resolve(new Response(JSON.stringify({
          success: true,
          data: {
            items: [
              { id: 50, storeName: 'Seller A', invoiceNumber: 'GHA/2627/000001', issuedAt: '2026-05-01T10:00:00.000Z', taxableValuePaise: 1000000, totalTaxPaise: 50000, grandTotalPaise: 1050000, invoiceStatus: 'issued', pdfStatus: 'generated' },
              { id: 51, storeName: 'Seller B', invoiceNumber: 'GHB/2627/000001', issuedAt: '2026-05-01T10:00:00.000Z', taxableValuePaise: 500000, totalTaxPaise: 90000, grandTotalPaise: 590000, invoiceStatus: 'issued', pdfStatus: 'pending' },
            ],
          },
        }), { status: 200 }))
      }
      if (u.includes('/buyer/invoices/50/pdf')) {
        return Promise.resolve(new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
          status: 200,
          headers: { 'Content-Disposition': 'inline; filename="Tax-Invoice-GHA-2627-000001.pdf"' },
        }))
      }
      if (u.includes('/seller/orders/10/dispatch-eligibility')) {
        return Promise.resolve(new Response(JSON.stringify({
          success: true,
          data: { isLegacyOrder: false, eligible: false, reasons: [{ code: 'eway_bill_required', message: 'E-way bill number is required for this consignment value.' }] },
        }), { status: 200 }))
      }
      if (u.includes('/admin/invoices/60/retry-pdf') && opts.method === 'POST') {
        return Promise.resolve(new Response(JSON.stringify({
          success: true,
          data: { id: 60, invoiceNumber: 'GHC/2627/000001', pdfStatus: 'generated' },
        }), { status: 200 }))
      }
      if (u.includes('/admin/invoices')) {
        return Promise.resolve(new Response(JSON.stringify({
          success: true,
          data: {
            items: [{ id: 60, storeName: 'Seller C', orderNo: 'AW-60', suborderNo: 'AW-60-S3', invoiceNumber: 'GHC/2627/000001', taxableValuePaise: 1000000, totalTaxPaise: 180000, grandTotalPaise: 1180000, invoiceStatus: 'issued', pdfStatus: 'failed' }],
            total: 1,
          },
        }), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }))
    })

    const buyerView = renderWithAuth(
      <BuyerOrderInvoicesPanel orderId={10} activeOrder={{ id: 10, sellerOrders: [{ id: 1, status: 'packed' }, { id: 2, status: 'packed' }] }} />,
      { user: buyer },
    )
    expect(await screen.findByText(/GHA\/2627\/000001/i)).toBeInTheDocument()
    expect(screen.getByText(/PDF generating…/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Download PDF/i }))
    await waitFor(() => expect(createUrlSpy).toHaveBeenCalled())
    expect(window.localStorage.length).toBe(0)
    expect(window.sessionStorage.length).toBe(0)
    buyerView.unmount()

    const sellerView = renderWithAuth(<SellerOrderInvoicePanel suborderId={10} />, {
      user: { id: 2, role: 'seller', fullName: 'Fictional Seller' },
    })
    expect(await screen.findByText(/E-way bill number is required/i)).toBeInTheDocument()
    sellerView.unmount()

    renderWithAuth(<AdminInvoicesPage />, {
      user: { id: 1, role: 'admin', fullName: 'Fictional Admin' },
    })
    expect(await screen.findByText(/GHC\/2627\/000001/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Retry PDF/i }))
    expect(await screen.findByText(/Retry invoice PDF generation\?/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Retry PDF Generation/i }))
    expect(await screen.findByText(/Invoice PDF generation retried successfully/i)).toBeInTheDocument()

    createUrlSpy.mockRestore()
    revokeUrlSpy.mockRestore()
  })
})
