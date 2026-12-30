import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/AuthContext.jsx'
import { SellerGstSettingsPage } from '../pages/seller/SellerGstSettingsPage.jsx'

// FICTIONAL TEST FIXTURES ONLY
function renderWithSeller(ui) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AuthContext.Provider
          value={{
            user: { id: 10, role: 'seller' },
            sellerProfile: { id: 22, storeName: 'Fictional Solar', businessName: 'Fictional Solar Pvt Ltd', kycStatus: 'approved' },
            status: 'authenticated',
            isAuthenticated: true,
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

describe('D19 Seller Invoice Branding UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('shows unavailable message when 031 is absent, and supports upload, preview, validation and remove when enabled', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/seller/gst-settings')) {
        return jsonResponse({
          schemaReady: true,
          logoSupported: false,
          hasLogo: false,
          settings: null,
          sellerProfileSummary: { sellerId: 22, storeName: 'Fictional Solar', businessName: 'Fictional Solar Pvt Ltd', kycStatus: 'approved' },
        })
      }
      return jsonResponse({ items: [], unreadCount: 0 })
    })

    const v1 = renderWithSeller(<SellerGstSettingsPage />)
    await waitFor(() => {
      expect(screen.getByText(/until database migration 031 is applied/i)).toBeTruthy()
    })
    v1.unmount()

    let hasLogo = false
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:logo-preview')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init = {}) => {
      const u = String(url)
      if (u.includes('/seller/gst-settings/logo') && init.method === 'POST') {
        hasLogo = true
        return jsonResponse({ hasLogo: true, logoSha256: 'a'.repeat(64) })
      }
      if (u.includes('/seller/gst-settings/logo') && init.method === 'DELETE') {
        hasLogo = false
        return jsonResponse({ hasLogo: false })
      }
      if (u.includes('/seller/gst-settings/logo')) {
        return new Response(new Blob(['png'], { type: 'image/png' }), { status: 200, headers: { 'Content-Type': 'image/png' } })
      }
      if (u.includes('/seller/gst-settings')) {
        return jsonResponse({
          schemaReady: true,
          logoSupported: true,
          hasLogo,
          settings: null,
          sellerProfileSummary: { sellerId: 22, storeName: 'Fictional Solar', businessName: 'Fictional Solar Pvt Ltd', kycStatus: 'approved' },
        })
      }
      return jsonResponse({ items: [], unreadCount: 0 })
    })

    renderWithSeller(<SellerGstSettingsPage />)
    await waitFor(() => {
      expect(screen.getByText(/No logo uploaded/i)).toBeTruthy()
    })

    const fileInput = document.getElementById('seller-invoice-logo-input')
    // Client-side invalid type rejected
    const badFile = new File(['<svg/>'], 'bad.svg', { type: 'image/svg+xml' })
    fireEvent.change(fileInput, { target: { files: [badFile] } })
    expect(screen.getByText(/Only PNG or JPEG logo images are supported/i)).toBeTruthy()

    // Valid PNG upload -> preview & remove button
    const goodFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'logo.png', { type: 'image/png' })
    fireEvent.change(fileInput, { target: { files: [goodFile] } })

    await waitFor(() => {
      expect(screen.getByText(/Seller invoice logo updated/i)).toBeTruthy()
      expect(screen.getByAltText('Seller invoice logo preview')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: /Remove Logo/i }))
    await waitFor(() => {
      expect(screen.getByText(/Seller invoice logo removed/i)).toBeTruthy()
    })
  })
})
