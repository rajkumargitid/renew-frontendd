import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as buyerApi from '@/api/buyer.js'
import * as paymentsApi from '@/api/payments.js'
import * as reviewsApi from '@/api/reviews.js'
import { AuthContext } from '@/context/AuthContext.jsx'
import { BuyerOrdersPage } from '@/pages/buyer/BuyerOrdersPage.jsx'

function makeOrderPayload() {
  return {
    id: 500,
    orderNo: 'AW-2026-500',
    paymentState: 'paid',
    fulfilmentStatus: 'partially_delivered',
    grandTotalPaise: 3000000,
    itemSubtotalPaise: 3000000,
    shippingTotalPaise: 0,
    createdAt: '2026-12-10T10:00:00.000Z',
    sellerOrders: [
      {
        id: 101,
        suborderNo: 'SUB-101',
        storeName: 'SunVolt Energy',
        status: 'delivered',
        itemSubtotalPaise: 1500000,
        shippingTotalPaise: 0,
        items: [{ id: 1, productId: 11, titleSnapshot: '550W Panel', quantity: 1, unitPricePaise: 1500000, lineTotalPaise: 1500000 }],
        events: [],
      },
      {
        id: 102,
        suborderNo: 'SUB-102',
        storeName: 'EcoGrid Store',
        status: 'cancelled',
        itemSubtotalPaise: 1500000,
        shippingTotalPaise: 0,
        items: [{ id: 2, productId: 12, titleSnapshot: '5kW Inverter', quantity: 1, unitPricePaise: 1500000, lineTotalPaise: 1500000 }],
        events: [],
      },
    ],
  }
}

function renderBuyerOrders() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/account/orders?orderId=500']}>
        <AuthContext.Provider
          value={{
            isAuthenticated: true,
            role: 'buyer',
            user: { id: 7, fullName: 'Asha Buyer', role: 'buyer' },
            isBootstrapping: false,
          }}
        >
          <BuyerOrdersPage />
        </AuthContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Phase D17.2 Buyer Seller-Review UI (Part A)', () => {
  beforeEach(() => {
    cleanup()
    vi.restoreAllMocks()
    const order = makeOrderPayload()
    vi.spyOn(buyerApi, 'fetchBuyerOrders').mockResolvedValue({
      items: [order],
      pagination: { page: 1, totalPages: 1, total: 1 },
    })
    vi.spyOn(buyerApi, 'fetchBuyerOrderDetail').mockResolvedValue({ order })
    vi.spyOn(paymentsApi, 'fetchPaymentConfig').mockResolvedValue({ enabled: false, configured: false })
  })

  it('shows Rate this seller only for delivered/completed suborders, triggers 1 eligibility request only for delivered, supports keyboard stars, submit, and focus return', async () => {
    const user = userEvent.setup()
    let reviewed = false
    const eligSpy = vi.spyOn(reviewsApi, 'fetchBuyerSellerReviewEligibility').mockImplementation(async () => ({
      eligible: !reviewed,
      reason: reviewed ? 'already_reviewed' : null,
      storeName: 'SunVolt Energy',
      myReview: reviewed
        ? {
            id: 901,
            rating: 5,
            comment: 'Great service',
            status: 'published',
            editedAt: null,
            createdAt: new Date().toISOString(),
            canEdit: true,
          }
        : null,
      tableAvailable: true,
    }))
    const createSpy = vi.spyOn(reviewsApi, 'createBuyerSellerReview').mockImplementation(async () => {
      reviewed = true
      return { review: { id: 901, rating: 5, comment: 'Great service', status: 'published' } }
    })

    renderBuyerOrders()

    // Rate this seller appears for delivered (101), not for cancelled (102)
    const rateBtn = await screen.findByRole('button', { name: /Rate this seller/i }, { timeout: 5000 })
    expect(eligSpy).toHaveBeenCalledTimes(1)
    expect(eligSpy).toHaveBeenCalledWith(101)

    // Open modal & verify submit disabled until rating chosen
    rateBtn.focus()
    fireEvent.click(rateBtn)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Submit review' }).disabled).toBe(true)

    // Keyboard arrow selection on radiogroup (wait for modal's initial focus tick first)
    const star1 = screen.getByRole('radio', { name: '1 star' })
    await waitFor(() => expect(document.activeElement).not.toBe(rateBtn))
    star1.focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: '2 stars' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: '5 stars' }))

    // Escape closes & returns focus to trigger
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(rateBtn)

    // Re-open, enter comment, and submit
    fireEvent.click(rateBtn)
    fireEvent.click(screen.getByRole('radio', { name: '5 stars' }))
    fireEvent.change(screen.getByPlaceholderText(/Comment on packaging/i), { target: { value: 'Great service' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit review' }))

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(101, { rating: 5, comment: 'Great service' })
      expect(screen.getByText('Thank you! Your seller review has been published.')).toBeTruthy()
      expect(screen.getByText('Your review:')).toBeTruthy()
    })
  })

  it('handles edit flow with Edited label, 409 duplicate error, and window_expired message in plain language', async () => {
    let editedAt = null
    vi.spyOn(reviewsApi, 'fetchBuyerSellerReviewEligibility').mockImplementation(async () => ({
      eligible: false,
      reason: 'already_reviewed',
      storeName: 'SunVolt Energy',
      myReview: {
        id: 901,
        rating: 4,
        comment: 'Initial review',
        status: 'published',
        editedAt,
        createdAt: new Date().toISOString(),
        canEdit: true,
      },
      tableAvailable: true,
    }))
    const updateSpy = vi.spyOn(reviewsApi, 'updateBuyerSellerReview').mockImplementation(async () => {
      editedAt = new Date().toISOString()
      return { review: { id: 901, rating: 5, comment: 'Updated!', editedAt } }
    })

    renderBuyerOrders()

    const editBtn = await screen.findByRole('button', { name: 'Edit' }, { timeout: 5000 })
    fireEvent.click(editBtn)
    expect(screen.getByText(/You can edit this review until/i)).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: '5 stars' }))
    fireEvent.change(screen.getByPlaceholderText(/Comment on packaging/i), { target: { value: 'Updated!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(901, { rating: 5, comment: 'Updated!' })
      expect(screen.getByText('Edited')).toBeTruthy()
    })

    // 409 duplicate & window_expired plain-language error mapping
    cleanup()
    vi.spyOn(reviewsApi, 'fetchBuyerSellerReviewEligibility').mockResolvedValue({
      eligible: true,
      reason: null,
      storeName: 'SunVolt Energy',
      myReview: null,
      tableAvailable: true,
    })
    const dupErr = new Error('dup')
    dupErr.status = 409
    dupErr.code = 'already_reviewed'
    vi.spyOn(reviewsApi, 'createBuyerSellerReview').mockRejectedValueOnce(dupErr)

    renderBuyerOrders()
    fireEvent.click(await screen.findByRole('button', { name: /Rate this seller/i }))
    fireEvent.click(screen.getByRole('radio', { name: '4 stars' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit review' }))

    await waitFor(() => {
      expect(screen.getByText('You have already submitted a review for this seller order.')).toBeTruthy()
    })

    cleanup()
    vi.spyOn(reviewsApi, 'fetchBuyerSellerReviewEligibility').mockResolvedValue({
      eligible: false,
      reason: 'window_expired',
      storeName: 'SunVolt Energy',
      myReview: null,
      tableAvailable: true,
    })
    renderBuyerOrders()
    expect(await screen.findByText('The 90-day seller rating window has closed.')).toBeTruthy()
  })

  it('isolates eligibility query cache per authenticated buyer when switching accounts on shared QueryClient', async () => {
    const sharedQc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const eligSpy = vi
      .spyOn(reviewsApi, 'fetchBuyerSellerReviewEligibility')
      .mockResolvedValueOnce({
        eligible: false,
        reason: 'already_reviewed',
        storeName: 'SunVolt Energy',
        myReview: { id: 901, rating: 5, comment: 'Buyer 1 private review', status: 'published', editedAt: null, createdAt: new Date().toISOString(), canEdit: true },
        tableAvailable: true,
      })
      .mockResolvedValueOnce({
        eligible: true,
        reason: null,
        storeName: 'SunVolt Energy',
        myReview: null,
        tableAvailable: true,
      })

    const { rerender } = render(
      <QueryClientProvider client={sharedQc}>
        <MemoryRouter initialEntries={['/account/orders?orderId=500']}>
          <AuthContext.Provider
            value={{
              isAuthenticated: true,
              role: 'buyer',
              user: { id: 7, fullName: 'Buyer One', role: 'buyer' },
              isBootstrapping: false,
            }}
          >
            <BuyerOrdersPage />
          </AuthContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Your review:', {}, { timeout: 5000 })).toBeTruthy()
    expect(eligSpy).toHaveBeenCalledTimes(1)

    rerender(
      <QueryClientProvider client={sharedQc}>
        <MemoryRouter initialEntries={['/account/orders?orderId=500']}>
          <AuthContext.Provider
            value={{
              isAuthenticated: true,
              role: 'buyer',
              user: { id: 8, fullName: 'Buyer Two', role: 'buyer' },
              isBootstrapping: false,
            }}
          >
            <BuyerOrdersPage />
          </AuthContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByRole('button', { name: /Rate this seller/i })).toBeTruthy()
    expect(screen.queryByText('Your review:')).toBeNull()
    expect(eligSpy).toHaveBeenCalledTimes(2)
  })
})
