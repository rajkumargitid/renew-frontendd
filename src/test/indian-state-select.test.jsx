import { afterEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  DEFAULT_STATE_REQUIRED_ERROR,
  GST_STATE_OPTIONS,
  INDIAN_STATES,
  findIndianState,
  formatIndianStateDisplay,
  formatIndianStateLabel,
} from '@/constants/indianStates.js'
import IndianStateSelect from '@/components/common/IndianStateSelect.jsx'
import { SellerRegisterPage } from '@/pages/auth/SellerRegisterPage.jsx'
import { BuyerAddressesPage } from '@/pages/buyer/BuyerAddressesPage.jsx'
import { SellerVerificationPage } from '@/pages/seller/SellerVerificationPage.jsx'
import { SellerGstSettingsPage } from '@/pages/seller/SellerGstSettingsPage.jsx'
import { AdminGstReportsPage } from '@/pages/admin/AdminGstReportsPage.jsx'
import * as authApi from '@/api/auth.js'
import * as buyerApi from '@/api/buyer.js'
import * as sellerApi from '@/api/seller.js'
import * as gstApi from '@/api/gst.js'

vi.mock('@/context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: { id: 10, role: 'seller', fullName: 'Test User' },
    logout: vi.fn(),
  }),
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderWithProviders(ui) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('INDIAN_STATES centralized mapping', () => {
  it('contains exactly 36 unique Indian states and Union Territories sorted alphabetically', () => {
    expect(INDIAN_STATES).toHaveLength(36)
    const names = INDIAN_STATES.map((s) => s.name)
    const stateCodes = INDIAN_STATES.map((s) => s.stateCode)
    const gstCodes = INDIAN_STATES.map((s) => s.gstCode)

    expect(new Set(names).size).toBe(36)
    expect(new Set(stateCodes).size).toBe(36)
    expect(new Set(gstCodes).size).toBe(36)

    const sorted = [...names].sort((a, b) => a.localeCompare(b))
    expect(names).toEqual(sorted)

    // Leading-zero GST codes preserved as 2-char strings
    expect(findIndianState('DL')?.gstCode).toBe('07')
    expect(findIndianState('JK')?.gstCode).toBe('01')
    expect(GST_STATE_OPTIONS).toHaveLength(36)

    // Excludes obsolete (25, 28), special (97, 99), and foreign codes
    expect(gstCodes).not.toContain('25')
    expect(gstCodes).not.toContain('28')
    expect(gstCodes).not.toContain('97')
    expect(gstCodes).not.toContain('99')
    expect(findIndianState('US')).toBeNull()
  })

  it('resolves legacy aliases when reading saved values', () => {
    expect(formatIndianStateDisplay('TG')).toBe('Telangana (TS \u2013 36)')
    expect(formatIndianStateDisplay('OR')).toBe('Odisha (OD \u2013 21)')
    expect(formatIndianStateDisplay('28')).toBe('Andhra Pradesh (AP \u2013 37)')
    expect(formatIndianStateLabel(findIndianState('33'))).toBe('Tamil Nadu (TN \u2013 33)')
  })
})

describe('IndianStateSelect component', () => {
  it('supports search by name, 2-letter code, GST code, keyboard navigation, and optional clearing', () => {
    const onChange = vi.fn()
    render(
      <IndianStateSelect
        id="test-state"
        value=""
        valueFormat="stateCode"
        allowClear
        onChange={onChange}
      />,
    )

    const trigger = screen.getByRole('combobox')
    expect(trigger).toHaveTextContent('Select State / UT')

    // Open with ArrowDown
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    const search = screen.getByPlaceholderText('Search state or code...')
    expect(screen.getAllByRole('option')).toHaveLength(36)

    // Search by 2-letter code
    fireEvent.change(search, { target: { value: 'tn' } })
    expect(screen.getByRole('option', { name: 'Tamil Nadu (TN \u2013 33)' })).toBeInTheDocument()

    // Search by numeric GST code
    fireEvent.change(search, { target: { value: '33' } })
    expect(screen.getByRole('option', { name: 'Tamil Nadu (TN \u2013 33)' })).toBeInTheDocument()

    // Search by partial name and select via Enter
    fireEvent.change(search, { target: { value: 'Tamil' } })
    const listboxWrap = search.closest('.indian-state-popover')
    fireEvent.keyDown(listboxWrap, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('TN', expect.objectContaining({ stateCode: 'TN', gstCode: '33' }))

    // Empty search result
    fireEvent.click(trigger)
    const search2 = screen.getByPlaceholderText('Search state or code...')
    fireEvent.change(search2, { target: { value: 'Atlantis' } })
    expect(screen.getByText('No matching state found.')).toBeInTheDocument()

    // Escape closes
    fireEvent.keyDown(search2.closest('.indian-state-popover'), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('clears optional selections when allowClear is enabled', () => {
    const onChange = vi.fn()
    render(<IndianStateSelect id="opt-state" value="TN" allowClear onChange={onChange} />)
    const trigger = screen.getByRole('combobox')
    expect(trigger).toHaveTextContent('Tamil Nadu (TN \u2013 33)')
    fireEvent.click(screen.getByRole('button', { name: 'Clear state selection' }))
    expect(onChange).toHaveBeenCalledWith('', null)
  })
})

describe('Form integrations for unified IndianStateSelect', () => {
  it('SellerRegisterPage uses State / Union Territory dropdown, validates required selection, and submits stateCode "TN"', async () => {
    const spy = vi.spyOn(authApi, 'registerSeller').mockResolvedValue({ user: { id: 1 } })
    renderWithProviders(<SellerRegisterPage />)

    expect(screen.getByLabelText(/State \/ Union Territory/i)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: 'Aarav Solar' } })
    fireEvent.change(screen.getByLabelText(/Work email address/i), { target: { value: 'ops@aaravsolar.in' } })
    fireEvent.change(screen.getByLabelText(/Store name/i), { target: { value: 'Aarav Store' } })
    fireEvent.change(screen.getByLabelText(/Legal business name/i), { target: { value: 'Aarav Pvt Ltd' } })
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'StrongPass#2026' } })
    fireEvent.change(screen.getByLabelText(/Confirm password/i), { target: { value: 'StrongPass#2026' } })

    // Submit without selecting state -> shows required error
    const submitBtn = screen.getByLabelText(/Confirm password/i).closest('form').querySelector('button[type="submit"]')
    fireEvent.click(submitBtn)
    expect(await screen.findByText(DEFAULT_STATE_REQUIRED_ERROR)).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()

    // Select Tamil Nadu (TN – 33) -> submits "TN"
    fireEvent.click(screen.getByLabelText(/State \/ Union Territory/i))
    fireEvent.change(screen.getByPlaceholderText('Search state or code...'), { target: { value: '33' } })
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Tamil Nadu (TN \u2013 33)' }))

    fireEvent.click(submitBtn)
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1))
    expect(spy.mock.calls[0][0].stateCode).toBe('TN')
    spy.mockRestore()
  })

  it('BuyerAddressesPage preselects saved state on edit and submits 2-letter stateCode', async () => {
    vi.spyOn(buyerApi, 'fetchBuyerAddresses').mockResolvedValue({
      items: [
        {
          id: 5,
          label: 'Home',
          recipientName: 'Priya',
          phone: '9876543210',
          line1: '12 Anna Salai',
          line2: '',
          city: 'Chennai',
          stateCode: 'TN',
          pincode: '600002',
          isDefault: true,
        },
      ],
    })
    const updateSpy = vi.spyOn(buyerApi, 'updateBuyerAddress').mockResolvedValue({ address: { id: 5 } })

    renderWithProviders(<BuyerAddressesPage />)
    const editBtn = await screen.findByRole('button', { name: /Edit/i })
    fireEvent.click(editBtn)

    const combo = screen.getByLabelText(/State \/ Union Territory/i)
    expect(combo).toHaveTextContent('Tamil Nadu (TN \u2013 33)')

    fireEvent.click(combo)
    fireEvent.change(screen.getByPlaceholderText('Search state or code...'), { target: { value: 'KA' } })
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Karnataka (KA \u2013 29)' }))

    fireEvent.click(screen.getByRole('button', { name: /Update address/i }))
    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(1))
    expect(updateSpy.mock.calls[0][1].stateCode).toBe('KA')
    updateSpy.mockRestore()
  })

  it('SellerVerificationPage keeps state dropdown disabled when KYC is approved', async () => {
    vi.spyOn(sellerApi, 'fetchSellerVerification').mockResolvedValue({
      kycStatus: 'approved',
      isEditable: false,
      profileCompleteness: { completed: 7, total: 7 },
      completeness: {
        completedFieldsCount: 7,
        totalFieldsCount: 7,
        completedDocsCount: 4,
        totalDocsCount: 4,
      },
      business: {
        storeName: 'Verified Solar',
        businessName: 'Verified Solar Pvt Ltd',
        businessType: 'private_limited',
        gstin: '33AABCU9603R1ZM',
        stateCode: 'TN',
        serviceRegion: 'Chennai',
        supportEmail: 'ops@verified.in',
        supportPhone: '9876543210',
      },
      documents: [],
      categories: [],
      allCategories: [],
      categoryRequests: [],
    })

    renderWithProviders(<SellerVerificationPage />)
    const combo = await screen.findByLabelText(/State \/ Union Territory/i)
    expect(combo).toBeDisabled()
    expect(combo).toHaveTextContent('Tamil Nadu (TN \u2013 33)')
  })

  it('SellerGstSettingsPage submits 2-digit GST state code and flags GSTIN prefix mismatch', async () => {
    vi.spyOn(gstApi, 'fetchSellerGstSettings').mockResolvedValue({
      schemaReady: true,
      settings: {
        gstRegistrationType: 'regular',
        gstStateCode: '33',
        gstin: '27AAPFU0939F1ZV',
      },
      sellerProfileSummary: {
        businessName: 'Solaris Demo',
        storeName: 'Solaris',
        kycStatus: 'approved',
      },
    })
    const saveSpy = vi.spyOn(gstApi, 'saveSellerGstSettings').mockResolvedValue({ settings: {} })

    renderWithProviders(<SellerGstSettingsPage />)
    const gstStateBtn = await screen.findByLabelText(/GST State Code/i)
    fireEvent.click(gstStateBtn)
    fireEvent.change(screen.getByPlaceholderText('Search state or code...'), { target: { value: '33' } })
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Tamil Nadu (TN \u2013 33)' }))
    expect(gstStateBtn).toHaveTextContent('Tamil Nadu (TN \u2013 33)')

    // Enter Maharashtra GSTIN (27) while Tamil Nadu (33) is selected
    const gstinInput = screen.getByLabelText(/GSTIN \(15 characters\)/i)
    fireEvent.change(gstinInput, { target: { value: '27AAPFU0939F1ZV' } })
    // Re-select Tamil Nadu (33) to create mismatch
    fireEvent.click(gstStateBtn)
    fireEvent.change(screen.getByPlaceholderText('Search state or code...'), { target: { value: '33' } })
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Tamil Nadu (TN \u2013 33)' }))

    fireEvent.click(screen.getByRole('button', { name: /Submit for Verification/i }))
    expect(await screen.findByText(/The selected state does not match your GSTIN\./i)).toBeInTheDocument()
    expect(saveSpy).not.toHaveBeenCalled()
    saveSpy.mockRestore()
  })

  it('AdminGstReportsPage preserves All States unfiltered behaviour and filters by 2-digit GST code', async () => {
    const summarySpy = vi.spyOn(gstApi, 'fetchAdminGstReportSummary').mockResolvedValue({ summary: {} })
    vi.spyOn(gstApi, 'fetchAdminGstReconciliation').mockResolvedValue({ rows: [], pagination: { total: 0, page: 1, pageSize: 20 } })

    renderWithProviders(<AdminGstReportsPage />)
    const posBtn = await screen.findByLabelText(/Place of Supply/i)
    expect(posBtn).toHaveTextContent('All States')
    await waitFor(() => expect(summarySpy).toHaveBeenCalled())
    expect(summarySpy.mock.calls[0][0].state).toBe('')

    fireEvent.click(posBtn)
    fireEvent.change(screen.getByPlaceholderText('Search state or code...'), { target: { value: '33' } })
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Tamil Nadu (TN \u2013 33)' }))

    await waitFor(() =>
      expect(summarySpy.mock.calls.some((c) => c[0]?.state === '33')).toBe(true),
    )
    summarySpy.mockRestore()
  })
})
