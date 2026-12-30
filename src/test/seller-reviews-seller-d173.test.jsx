import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as reviewsApi from '@/api/reviews.js'
import { AuthContext } from '@/context/AuthContext.jsx'
import { SellerReviewsPage } from '@/pages/seller/SellerReviewsPage.jsx'

function renderSellerReviews({ kycStatus = 'approved' } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/seller/reviews']}>
        <AuthContext.Provider
          value={{
            isAuthenticated: true,
            role: 'seller',
            user: { id: 201, fullName: 'Vikram Seller', role: 'seller' },
            sellerProfile: { id: 10, storeName: 'GreenWatt Store', kycStatus },
            isBootstrapping: false,
          }}
        >
          <SellerReviewsPage />
        </AuthContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Phase D17.3 Seller Reviews Portal UI (Part B)', () => {
  beforeEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('blocks API fetch and shows KYC notice when seller is not approved', () => {
    const fetchSpy = vi.spyOn(reviewsApi, 'fetchSellerReviews')
    renderSellerReviews({ kycStatus: 'submitted' })
    expect(screen.getByText(/Store reviews open after KYC approval/i)).toBeTruthy()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('renders summary, filters, create/edit reply, and report flows for approved seller', async () => {
    let reply = null
    let report = null
    const fetchSpy = vi.spyOn(reviewsApi, 'fetchSellerReviews').mockImplementation(async () => ({
      tableAvailable: true,
      summary: {
        ratingAvg: 4.5,
        ratingCount: 4,
        threshold: 3,
        distribution: { 5: 3, 4: 0, 3: 0, 2: 1, 1: 0 },
        unrepliedCount: reply ? 0 : 1,
      },
      items: [
        {
          id: 501,
          rating: 5,
          comment: 'Great solar panel packaging!',
          status: 'published',
          editedAt: null,
          createdAt: '2026-12-20T10:00:00.000Z',
          reviewerLabel: 'Verified buyer - Asha B.',
          response: reply,
          report,
        },
      ],
      pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
    }))
    const createReplySpy = vi.spyOn(reviewsApi, 'createSellerReviewResponse').mockImplementation(async (_id, { body }) => {
      reply = { id: 1, body, status: 'published', editedAt: null, createdAt: new Date().toISOString(), canEdit: true }
      return { response: reply }
    })
    const editReplySpy = vi.spyOn(reviewsApi, 'updateSellerReviewResponse').mockImplementation(async (_id, { body }) => {
      reply = { ...reply, body, editedAt: new Date().toISOString() }
      return { response: reply }
    })
    const reportSpy = vi.spyOn(reviewsApi, 'reportSellerReview').mockImplementation(async (_id, { reason }) => {
      report = { id: 1, reason, status: 'open', createdAt: new Date().toISOString() }
      return { report }
    })

    renderSellerReviews({ kycStatus: 'approved' })

    expect(await screen.findByText('Verified buyer - Asha B.')).toBeTruthy()
    expect(screen.getByText('4.5 / 5')).toBeTruthy()
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // Create reply
    fireEvent.click(screen.getByRole('button', { name: /Reply/i }))
    fireEvent.change(screen.getByLabelText(/Write a public reply/i), { target: { value: 'Thank you for your order!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }))

    await waitFor(() => {
      expect(createReplySpy).toHaveBeenCalledWith(501, { body: 'Thank you for your order!' })
      expect(screen.getByText('Your public reply has been posted.')).toBeTruthy()
      expect(screen.getByText('Thank you for your order!')).toBeTruthy()
    })

    // Edit reply
    fireEvent.click(screen.getByRole('button', { name: /Edit reply/i }))
    fireEvent.change(screen.getByLabelText(/Edit your public reply/i), { target: { value: 'Updated reply!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save reply' }))

    await waitFor(() => {
      expect(editReplySpy).toHaveBeenCalledWith(501, { body: 'Updated reply!' })
      expect(screen.getByText('Your reply was updated.')).toBeTruthy()
      expect(screen.getByText('Updated reply!')).toBeTruthy()
    })

    // Report review
    fireEvent.click(screen.getByRole('button', { name: /Report/i }))
    fireEvent.change(screen.getByLabelText(/Report this review to moderators/i), { target: { value: 'spam' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))

    await waitFor(() => {
      expect(reportSpy).toHaveBeenCalledWith(501, { reason: 'spam', details: null })
      expect(screen.getByText('Review reported for moderator inspection.')).toBeTruthy()
    })
  })

  it('isolates seller reviews cache by seller identity and blocks editing hidden replies in UI', async () => {
    const sharedQc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const fetchSpy = vi
      .spyOn(reviewsApi, 'fetchSellerReviews')
      .mockResolvedValueOnce({
        tableAvailable: true,
        summary: { ratingAvg: 5, ratingCount: 1, threshold: 3, distribution: { 5: 1, 4: 0, 3: 0, 2: 0, 1: 0 }, unrepliedCount: 0 },
        items: [
          {
            id: 501,
            rating: 5,
            comment: 'Seller 1 review',
            status: 'published',
            editedAt: null,
            createdAt: '2026-12-20T10:00:00.000Z',
            reviewerLabel: 'Verified buyer - Asha B.',
            response: { id: 1, body: 'Hidden note', status: 'hidden', editedAt: null, createdAt: '2026-12-20T11:00:00.000Z', canEdit: false },
            report: null,
          },
        ],
        pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        tableAvailable: true,
        summary: { ratingAvg: 3, ratingCount: 1, threshold: 3, distribution: { 5: 0, 4: 0, 3: 1, 2: 0, 1: 0 }, unrepliedCount: 1 },
        items: [
          {
            id: 601,
            rating: 3,
            comment: 'Seller 2 review',
            status: 'published',
            editedAt: null,
            createdAt: '2026-12-21T10:00:00.000Z',
            reviewerLabel: 'Verified buyer - Rohan M.',
            response: null,
            report: null,
          },
        ],
        pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
      })

    const { rerender } = render(
      <QueryClientProvider client={sharedQc}>
        <MemoryRouter initialEntries={['/seller/reviews']}>
          <AuthContext.Provider
            value={{
              isAuthenticated: true,
              role: 'seller',
              user: { id: 201, fullName: 'Seller One', role: 'seller' },
              sellerProfile: { id: 10, storeName: 'Store One', kycStatus: 'approved' },
              isBootstrapping: false,
            }}
          >
            <SellerReviewsPage />
          </AuthContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Seller 1 review')).toBeTruthy()
    expect(screen.getByText('Reply hidden by moderator')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Edit reply/i })).toBeNull()
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    rerender(
      <QueryClientProvider client={sharedQc}>
        <MemoryRouter initialEntries={['/seller/reviews']}>
          <AuthContext.Provider
            value={{
              isAuthenticated: true,
              role: 'seller',
              user: { id: 202, fullName: 'Seller Two', role: 'seller' },
              sellerProfile: { id: 11, storeName: 'Store Two', kycStatus: 'approved' },
              isBootstrapping: false,
            }}
          >
            <SellerReviewsPage />
          </AuthContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Seller 2 review')).toBeTruthy()
    expect(screen.queryByText('Seller 1 review')).toBeNull()
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })
})
