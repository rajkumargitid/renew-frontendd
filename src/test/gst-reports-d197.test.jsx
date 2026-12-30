import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gstKeys } from '../api/gst.js'
import { AuthContext } from '../context/AuthContext.jsx'
import { AdminDashboardLayout } from '../layouts/Dashboard/AdminDashboardLayout.jsx'
import { SellerDashboardLayout } from '../layouts/Dashboard/SellerDashboardLayout.jsx'
import { AdminGstReportsPage } from '../pages/admin/AdminGstReportsPage.jsx'
import { SellerGstReportsPage } from '../pages/seller/SellerGstReportsPage.jsx'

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

describe('D19.7 GST Reports Frontend', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('exposes GST Reports nav entries for Admin and Seller and scopes query keys by userId', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ items: [], unreadCount: 0 }))

    const adminView = renderWithAuth(
      <AdminDashboardLayout breadcrumbs={[{ label: 'GST Reports' }]}>
        <div>Body</div>
      </AdminDashboardLayout>,
      { user: { id: 1, role: 'admin' } },
    )
    expect(screen.getByRole('link', { name: /GST Reports/i }).getAttribute('href')).toBe('/admin/gst/reports')
    adminView.unmount()

    const sellerView = renderWithAuth(
      <SellerDashboardLayout breadcrumbs={[{ label: 'GST Reports' }]}>
        <div>Body</div>
      </SellerDashboardLayout>,
      { user: { id: 10, role: 'seller' }, sellerProfile: { id: 22, storeName: 'Fictional Solar', kycStatus: 'approved' } },
    )
    expect(screen.getByRole('link', { name: /GST Reports/i }).getAttribute('href')).toBe('/seller/gst-reports')
    sellerView.unmount()

    expect(gstKeys.adminGstReportSummary({ financialYear: '2026-27' }, 1)).toEqual([
      'gst', 'admin', 'reports', 'summary', { financialYear: '2026-27' }, 1,
    ])
    expect(gstKeys.sellerGstReport('sales_register', { page: 1 }, 10)).toEqual([
      'gst', 'seller', 'reports', 'sales_register', { page: 1 }, 10,
    ])
  })

  it('renders Admin GST summary, reconciliation pagination, filters, CSV export, and 503 unavailable state', async () => {
    const requestedUrls = []
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:admin-csv')
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url)
      requestedUrls.push(u)
      if (u.includes('/admin/gst/reports/export')) {
        return new Response('Management report - not a filed return\r\norderId\r\n1001', {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="gst-admin-summary.csv"',
            'X-Report-Row-Cap-Reached': 'false',
          },
        })
      }
      if (u.includes('/admin/gst/reports/summary')) {
        return jsonResponse({
          reportLabel: 'Management report - not a filed return',
          summary: {
            grossInvoicedSalesPaise: 826000,
            netTaxableSalesPaise: 600000,
            netGstPaise: 108000,
            invoiceCount: 2,
            creditNoteCount: 1,
            pendingDocumentsCount: 1,
            failedPdfsCount: 0,
            missingComplianceInfoCount: 2,
            unreconciledAdjustmentsCount: 1,
          },
        })
      }
      if (u.includes('/admin/gst/reports/reconciliation')) {
        return jsonResponse({
          reportLabel: 'Management report - not a filed return',
          items: [
            {
              orderId: 1001,
              sellerOrderId: 2001,
              sellerId: 22,
              orderDateIst: '2026-04-10',
              orderValuePaise: 590000,
              confirmedPaymentPaise: 590000,
              invoicedAmountPaise: 590000,
              completedRefundPaise: 118000,
              creditNoteAmountPaise: 118000,
              remainingBalancePaise: 118000,
              timingDifferences: ['credit_note_in_later_period'],
            },
          ],
          pagination: { page: u.includes('page=2') ? 2 : 1, totalPages: 2, total: 25 },
        })
      }
      return jsonResponse({ items: [], unreadCount: 0 })
    })

    const view = renderWithAuth(<AdminGstReportsPage />, { user: { id: 1, role: 'admin' } })

    await waitFor(() => {
      expect(screen.getByText('Management report - not a filed return')).toBeTruthy()
      expect(screen.getByText('₹8,260.00')).toBeTruthy()
      expect(screen.getByText('Page 1 of 2 (25 total)')).toBeTruthy()
    })

    fireEvent.change(screen.getByLabelText(/Financial Year/i), { target: { value: '2026-27' } })
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('financialYear=2026-27'))).toBe(true)
      expect(screen.getByRole('button', { name: /^Next$/i })).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: /^Next$/i }))
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('page=2'))).toBe(true)
    })

    fireEvent.click(screen.getByRole('button', { name: /Export Summary CSV/i }))
    await waitFor(() => {
      expect(createObjectURL).toHaveBeenCalledTimes(1)
      expect(anchorClick).toHaveBeenCalledTimes(1)
      expect(screen.getByText(/Downloaded gst-admin-summary\.csv/i)).toBeTruthy()
    })
    await new Promise((r) => setTimeout(r, 1100))
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:admin-csv')
    view.unmount()

    // 503 unavailable state
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/admin/gst/reports/')) {
        return new Response(
          JSON.stringify({ success: false, error: { code: 'gst_reports_unavailable', message: 'Unavailable' } }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return jsonResponse({ items: [], unreadCount: 0 })
    })
    renderWithAuth(<AdminGstReportsPage />, { user: { id: 1, role: 'admin' } })
    await waitFor(() => {
      expect(screen.getByText(/GST reports are currently unavailable/i)).toBeTruthy()
    })
  })

  it('renders Seller GST Reports with type switching, CSV export, empty, and error-with-retry states', async () => {
    const requestedUrls = []
    let failOnce = true

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url)
      requestedUrls.push(u)
      if (u.includes('/seller/gst/reports/monthly/export')) {
        return new Response('Management report - not a filed return\r\nistMonth\r\n2026-04', {
          status: 200,
          headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="gst-seller-monthly.csv"' },
        })
      }
      if (u.includes('/seller/gst/reports/monthly')) {
        if (failOnce) {
          failOnce = false
          return new Response(JSON.stringify({ success: false, error: { message: 'Report error' } }), { status: 500 })
        }
        return jsonResponse({
          reportLabel: 'Management report - not a filed return',
          items: [],
          pagination: { page: 1, totalPages: 1, total: 0 },
        })
      }
      if (u.includes('/seller/gst/reports/sales_register')) {
        return jsonResponse({
          reportLabel: 'Management report - not a filed return',
          items: [
            {
              documentType: 'invoice',
              documentNumber: 'GHE/2026/000001',
              documentDateIst: '2026-04-10',
              originalInvoiceNumber: '',
              buyerType: 'B2B',
              signedTaxablePaise: 500000,
              signedTotalGstPaise: 90000,
              signedGrandTotalPaise: 590000,
            },
          ],
          pagination: { page: 1, totalPages: 1, total: 1 },
        })
      }
      return jsonResponse({ items: [], unreadCount: 0 })
    })

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:seller-csv')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    renderWithAuth(<SellerGstReportsPage />, {
      user: { id: 10, role: 'seller' },
      sellerProfile: { id: 22, storeName: 'Fictional Solar', kycStatus: 'approved' },
    })

    await waitFor(() => {
      expect(screen.getByText('Management report - not a filed return')).toBeTruthy()
      expect(screen.getByText('GHE/2026/000001')).toBeTruthy()
    })

    fireEvent.change(screen.getByLabelText(/Report Type/i), { target: { value: 'monthly' } })
    await waitFor(() => {
      expect(screen.getByText(/Could not load GST report/i)).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: /Try again/i }))
    await waitFor(() => {
      expect(screen.getByText(/No records found/i)).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }))
    await waitFor(() => {
      expect(screen.getByText(/Downloaded gst-seller-monthly\.csv/i)).toBeTruthy()
    })
  })
})
