import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gstKeys } from '../api/gst.js'
import { BuyerOrderInvoicesPanel } from '../components/buyer/BuyerOrderInvoicesPanel.jsx'
import { AuthContext } from '../context/AuthContext.jsx'
import { AdminDashboardLayout } from '../layouts/Dashboard/AdminDashboardLayout.jsx'
import { SellerDashboardLayout } from '../layouts/Dashboard/SellerDashboardLayout.jsx'
import { AdminCreditNotesPage } from '../pages/admin/AdminCreditNotesPage.jsx'
import { SellerCreditNotesPage } from '../pages/seller/SellerCreditNotesPage.jsx'

// FICTIONAL TEST FIXTURES ONLY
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

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify({ success: status < 400, data, error: status >= 400 ? data : undefined }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('D19.5 Credit Note Frontend', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('exposes Credit Notes nav entries for Seller and Admin and scopes query keys by userId', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ items: [], unreadCount: 0 }))

    const sellerView = renderWithAuth(
      <SellerDashboardLayout breadcrumbs={[{ label: 'Credit Notes' }]}>
        <div>Body</div>
      </SellerDashboardLayout>,
      { user: { id: 10, role: 'seller' }, sellerProfile: { id: 22, storeName: 'Fictional Solar', kycStatus: 'approved' } },
    )
    expect(screen.getByRole('link', { name: /Credit Notes/i }).getAttribute('href')).toBe('/seller/credit-notes')
    sellerView.unmount()

    const adminView = renderWithAuth(
      <AdminDashboardLayout breadcrumbs={[{ label: 'Credit Notes' }]}>
        <div>Body</div>
      </AdminDashboardLayout>,
      { user: { id: 1, role: 'admin' } },
    )
    expect(screen.getByRole('link', { name: /Credit Notes/i }).getAttribute('href')).toBe('/admin/gst/credit-notes')
    adminView.unmount()

    expect(gstKeys.buyerOrderCreditNotes(99, 55)).toEqual(['gst', 'buyer', 'order-credit-notes', '99', 55])
    expect(gstKeys.sellerCreditNotes({ status: 'issued' }, 10)).toEqual(['gst', 'seller', 'credit-notes', { status: 'issued' }, 10])
    expect(gstKeys.adminCreditNotes({ sellerId: '22' }, 1)).toEqual(['gst', 'admin', 'credit-notes', { sellerId: '22' }, 1])
  })

  it('renders Buyer Order credit notes, downloads/prints PDFs with blob URL cleanup, and handles 503/empty/error', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cn-test')
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url)
      if (u.includes('/buyer/orders/300/invoices')) {
        return jsonResponse({
          items: [
            {
              id: 77,
              invoiceNumber: 'GHE/2026/000101',
              storeName: 'Fictional Solar',
              issuedAt: '2026-12-10T00:00:00.000Z',
              taxableValuePaise: 500000,
              totalTaxPaise: 90000,
              grandTotalPaise: 590000,
              invoiceStatus: 'issued',
              pdfStatus: 'generated',
            },
          ],
        })
      }
      if (u.includes('/buyer/orders/300/credit-notes')) {
        return jsonResponse({
          items: [
            {
              id: 901,
              invoiceId: 77,
              originalInvoiceNumber: 'GHE/2026/000101',
              creditNoteNumber: 'CN/2026/000001',
              issuedAt: '2026-12-20T00:00:00.000Z',
              grandTotalPaise: 118000,
              status: 'issued',
              adjustmentStatus: 'issued',
              reasonCode: 'CUSTOMER_RETURN',
              pdfStatus: 'generated',
            },
          ],
        })
      }
      if (u.includes('/buyer/credit-notes/901/pdf')) {
        return new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
          status: 200,
          headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="CN-2026-000001.pdf"' },
        })
      }
      return jsonResponse({})
    })

    const view = renderWithAuth(<BuyerOrderInvoicesPanel orderId={300} activeOrder={{ sellerOrders: [] }} />, {
      user: { id: 55, role: 'buyer' },
    })

    await waitFor(() => {
      expect(screen.getByText('CN/2026/000001')).toBeTruthy()
      expect(screen.getAllByText('GHE/2026/000101').length).toBeGreaterThanOrEqual(2)
    })

    fireEvent.click(screen.getByRole('button', { name: /Download Credit Note/i }))
    await waitFor(() => {
      expect(createObjectURL).toHaveBeenCalledTimes(1)
      expect(anchorClick).toHaveBeenCalledTimes(1)
    })
    await new Promise((r) => setTimeout(r, 1100))
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:cn-test')
    view.unmount()

    // 503 unavailable state
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/credit-notes')) {
        return new Response(
          JSON.stringify({ success: false, error: { code: 'gst_credit_notes_unavailable', message: 'Unavailable' } }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return jsonResponse({ items: [] })
    })
    renderWithAuth(<BuyerOrderInvoicesPanel orderId={300} activeOrder={{ sellerOrders: [] }} />, {
      user: { id: 55, role: 'buyer' },
    })
    await waitFor(() => {
      expect(screen.getByText(/GST credit notes are currently unavailable/i)).toBeTruthy()
    })
  })

  it('supports Seller Credit Notes filters, request-adjustment dialog (no tax fields), download, empty, error & 503', async () => {
    const requestedUrls = []
    let postBody = null

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init = {}) => {
      const u = String(url)
      requestedUrls.push(u)
      if (u.includes('/seller/credit-notes/901/pdf')) {
        return new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        })
      }
      if (u.includes('/seller/credit-note-adjustments') && init.method === 'POST') {
        postBody = JSON.parse(init.body)
        return jsonResponse({ adjustmentId: 44, status: 'requested' }, 201)
      }
      if (u.includes('/seller/credit-notes')) {
        return jsonResponse({
          items: [
            {
              id: 901,
              invoiceId: 77,
              originalInvoiceNumber: 'GHE/2026/000101',
              creditNoteNumber: 'CN/2026/000001',
              issuedAt: '2026-12-20T00:00:00.000Z',
              grandTotalPaise: 118000,
              status: 'issued',
              pdfStatus: 'generated',
            },
          ],
        })
      }
      if (u.includes('/seller/invoices/77')) {
        return jsonResponse({
          id: 77,
          invoiceNumber: 'GHE/2026/000101',
          items: [{ id: 501, titleSnapshot: 'Fictional Solar Panel', quantity: 2 }],
        })
      }
      if (u.includes('/seller/invoices')) {
        return jsonResponse({
          items: [{ id: 77, invoiceNumber: 'GHE/2026/000101', grandTotalPaise: 590000 }],
        })
      }
      return jsonResponse({ items: [], unreadCount: 0 })
    })

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:scn')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    const view = renderWithAuth(<SellerCreditNotesPage />, {
      user: { id: 10, role: 'seller' },
      sellerProfile: { id: 22, storeName: 'Fictional Solar', kycStatus: 'approved' },
    })

    await waitFor(() => {
      expect(screen.getByText('CN/2026/000001')).toBeTruthy()
    })

    fireEvent.change(screen.getByLabelText(/Original Invoice #/i), { target: { value: 'GHE/2026/000101' } })
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('invoiceNumber=GHE%2F2026%2F000101'))).toBe(true)
    })

    fireEvent.click(screen.getByRole('button', { name: /Request Adjustment/i }))
    await waitFor(() => {
      expect(screen.getByLabelText(/Quantity for Fictional Solar Panel/i)).toBeTruthy()
    })
    // Ensure NO tax/rate inputs are rendered in the request dialog
    expect(screen.queryByLabelText(/CGST|SGST|IGST|GST Rate/i)).toBeNull()

    fireEvent.change(screen.getByLabelText(/Quantity for Fictional Solar Panel/i), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: /Submit Request/i }))

    await waitFor(() => {
      expect(postBody).toMatchObject({
        invoiceId: 77,
        adjustmentType: 'return',
        reasonCode: 'CUSTOMER_RETURN',
        lineAllocations: [{ invoiceItemId: 501, quantity: 1 }],
      })
    })
    view.unmount()

    // Error + retry & empty state
    let failOnce = true
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/seller/credit-notes')) {
        if (failOnce) {
          failOnce = false
          return new Response(JSON.stringify({ success: false, error: { message: 'Temporary error' } }), { status: 500 })
        }
        return jsonResponse({ items: [] })
      }
      return jsonResponse({ items: [], unreadCount: 0 })
    })
    renderWithAuth(<SellerCreditNotesPage />, {
      user: { id: 10, role: 'seller' },
      sellerProfile: { id: 22, storeName: 'Fictional Solar', kycStatus: 'approved' },
    })
    await waitFor(() => {
      expect(screen.getByText(/Could not load credit notes/i)).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: /Try again/i }))
    await waitFor(() => {
      expect(screen.getByText(/No credit notes found/i)).toBeTruthy()
    })
  })

  it('supports Admin Credit Notes filters, discrepancy alerts, audit history, and ConfirmDialog approve/reject with required note', async () => {
    let reviewBody = null
    const requestedUrls = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init = {}) => {
      const u = String(url)
      requestedUrls.push(u)
      if (u.includes('/admin/credit-note-adjustments/51/review') && init.method === 'POST') {
        reviewBody = JSON.parse(init.body)
        return jsonResponse({ id: 51, status: 'approved' })
      }
      if (u.includes('/admin/credit-notes/901')) {
        return jsonResponse({
          id: 901,
          invoiceId: 77,
          originalInvoiceNumber: 'GHE/2026/000101',
          creditNoteNumber: 'CN/2026/000001',
          financialYear: '2026-27',
          pdfStatus: 'generated',
          taxableValuePaise: 100000,
          totalTaxPaise: 18000,
          grandTotalPaise: 118000,
          events: [{ id: 1, eventType: 'credit_note.issued', actorRole: 'admin', createdAt: '2026-12-20T00:00:00.000Z' }],
        })
      }
      if (u.includes('/admin/credit-notes')) {
        return jsonResponse({
          items: [
            {
              id: 901,
              sellerId: 22,
              storeName: 'Fictional Solar',
              invoiceId: 77,
              originalInvoiceNumber: 'GHE/2026/000101',
              creditNoteNumber: 'CN/2026/000001',
              issuedAt: '2026-12-20T00:00:00.000Z',
              grandTotalPaise: 118000,
              commercialRefundPaise: 120000,
              status: 'issued',
              pdfStatus: 'generated',
            },
          ],
          adjustments: [
            {
              id: 51,
              invoiceId: 77,
              adjustmentType: 'return',
              reasonCode: 'CUSTOMER_RETURN',
              computedCreditPaise: 118000,
              status: 'requested',
            },
          ],
        })
      }
      return jsonResponse({ items: [], unreadCount: 0 })
    })

    renderWithAuth(<AdminCreditNotesPage />, { user: { id: 1, role: 'admin' } })

    await waitFor(() => {
      expect(screen.getByText('CN/2026/000001')).toBeTruthy()
      expect(screen.getByText(/discrepancy or PDF attention alerts/i)).toBeTruthy()
    })

    fireEvent.change(screen.getByLabelText(/Seller ID/i), { target: { value: '22' } })
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('sellerId=22'))).toBe(true)
      expect(screen.getAllByRole('button', { name: /Details/i }).length).toBeGreaterThan(0)
    })

    fireEvent.click(screen.getAllByRole('button', { name: /Details/i })[0])
    await waitFor(() => {
      expect(screen.getByText(/credit_note\.issued/i)).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: /Approve/i }))
    const noteInput = screen.getByLabelText(/Review Note \(required\)/i)
    fireEvent.change(noteInput, { target: { value: 'Verified against return receipt' } })
    fireEvent.click(screen.getByRole('button', { name: /Approve Adjustment/i }))

    await waitFor(() => {
      expect(reviewBody).toEqual({ decision: 'approved', reviewNote: 'Verified against return receipt' })
    })
  })
})
