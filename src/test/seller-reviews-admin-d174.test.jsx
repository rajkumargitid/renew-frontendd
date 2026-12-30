import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as reviewsApi from '@/api/reviews.js'
import { AuthContext } from '@/context/AuthContext.jsx'
import { AdminReportedSellerReviewsPage } from '@/pages/admin/AdminReportedSellerReviewsPage.jsx'
import { AdminSellerReviewsPage } from '@/pages/admin/AdminSellerReviewsPage.jsx'
import { SellerDashboardLayout } from '@/layouts/Dashboard/SellerDashboardLayout.jsx'

function renderAdmin(ui, route = '/admin/seller-reviews') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[route]}>
        <AuthContext.Provider
          value={{
            isAuthenticated: true,
            role: 'admin',
            user: { id: 1, fullName: 'Super Admin', role: 'admin' },
            isBootstrapping: false,
          }}
        >
          {ui}
        </AuthContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Phase D17.4 Admin Seller-Review Moderation UI (Part A)', () => {
  beforeEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('shows Seller Reviews & Reported Reviews nav links for admin and not on seller sidebar', () => {
    vi.spyOn(reviewsApi, 'fetchAdminSellerReviews').mockResolvedValue({
      tableAvailable: true,
      items: [],
      pagination: { page: 1, totalPages: 1, total: 0 },
    })

    const { container } = renderAdmin(<AdminSellerReviewsPage />)
    expect(screen.getByRole('link', { name: 'Seller Reviews' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Reported Reviews' })).toBeTruthy()
    expect(container.querySelector('[aria-current="page"]')?.textContent).toContain('Seller Reviews')

    cleanup()
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/seller/reviews']}>
          <AuthContext.Provider
            value={{
              isAuthenticated: true,
              role: 'seller',
              user: { id: 201, fullName: 'Seller', role: 'seller' },
              sellerProfile: { id: 10, storeName: 'GreenWatt', kycStatus: 'approved' },
              isBootstrapping: false,
            }}
          >
            <SellerDashboardLayout breadcrumbs={[{ label: 'Reviews' }]}>
              <div>Seller content</div>
            </SellerDashboardLayout>
          </AuthContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.queryByRole('link', { name: 'Seller Reviews' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Reported Reviews' })).toBeNull()
  })

  it('handles loading, error, empty, filters, required-note validation, hide/delete/reply moderation, history drawer, and zero email/phone', async () => {
    const fetchSpy = vi
      .spyOn(reviewsApi, 'fetchAdminSellerReviews')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValue({
        tableAvailable: true,
        items: [
          {
            id: 501,
            sellerId: 10,
            storeName: 'GreenWatt Store',
            storeSlug: 'greenwatt-store',
            rating: 2,
            comment: 'Abusive delay claim',
            status: 'published',
            moderationNote: null,
            createdAt: '2026-12-20T10:00:00.000Z',
            reviewerLabel: 'Verified buyer - Asha B.',
            buyerFullName: 'Asha Bhosle',
            response: {
              id: 701,
              body: 'Thank you!',
              status: 'published',
              hiddenReason: null,
              createdAt: '2026-12-20T11:00:00.000Z',
            },
            reportCount: 1,
            openReportCount: 1,
          },
        ],
        pagination: { page: 1, totalPages: 1, total: 1 },
      })

    const modReviewSpy = vi.spyOn(reviewsApi, 'moderateAdminSellerReview').mockResolvedValue({
      reviewId: 501,
      status: 'hidden',
      aggregates: { ratingAvg: 5, ratingCount: 1 },
    })
    const modReplySpy = vi.spyOn(reviewsApi, 'moderateAdminSellerResponse').mockResolvedValue({
      responseId: 701,
      status: 'hidden',
    })
    const historySpy = vi.spyOn(reviewsApi, 'fetchAdminSellerReviewHistory').mockResolvedValue({
      tableAvailable: true,
      items: [
        {
          id: 1,
          actorRole: 'admin',
          action: 'admin_hidden',
          fromStatus: 'published',
          toStatus: 'hidden',
          note: 'Policy violation',
          createdAt: '2026-12-21T10:00:00.000Z',
        },
      ],
    })

    const { container } = renderAdmin(<AdminSellerReviewsPage />)
    expect(await screen.findByText('Network down')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('GreenWatt Store')).toBeTruthy()
    expect(container.textContent).not.toContain('@')
    expect(container.textContent).not.toContain('9876543210')

    // Filter triggers refetch
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'published' } })
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(3))

    // Required note validation on Hide review
    fireEvent.click(await screen.findByRole('button', { name: /Hide review/i }))
    fireEvent.change(screen.getByLabelText(/Moderation note/i), { target: { value: 'ab' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Hide review' }).at(-1))
    expect(screen.getByText(/at least 3 characters/i)).toBeTruthy()

    fireEvent.change(screen.getByLabelText(/Moderation note/i), { target: { value: 'Verified violation' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Hide review' }).at(-1))
    await waitFor(() => {
      expect(modReviewSpy).toHaveBeenCalledWith(501, { status: 'hidden', note: 'Verified violation' })
    })

    // Delete confirm dialog
    fireEvent.click(screen.getByRole('button', { name: /Delete review/i }))
    fireEvent.change(screen.getByLabelText(/Moderation note/i), { target: { value: 'Spam confirmed' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete review' }).at(-1))
    await waitFor(() => {
      expect(modReviewSpy).toHaveBeenCalledWith(501, { status: 'deleted', note: 'Spam confirmed' })
    })

    // Hide reply
    fireEvent.click(screen.getByRole('button', { name: /Hide reply/i }))
    fireEvent.change(screen.getByLabelText(/Moderation note/i), { target: { value: 'Unprofessional reply' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Hide reply' }).at(-1))
    await waitFor(() => {
      expect(modReplySpy).toHaveBeenCalledWith(701, { status: 'hidden', reason: 'Unprofessional reply' })
    })

    // History drawer
    fireEvent.click(screen.getByRole('button', { name: /History/i }))
    expect(await screen.findByRole('heading', { name: /Moderation History/i })).toBeTruthy()
    expect(historySpy).toHaveBeenCalledWith(501)
    expect(await screen.findByText(/Policy violation/i)).toBeTruthy()
  })

  it('resolves and dismisses reported reviews on AdminReportedSellerReviewsPage without exposing email or phone', async () => {
    vi.spyOn(reviewsApi, 'fetchAdminSellerReports').mockResolvedValue({
      tableAvailable: true,
      items: [
        {
          id: 801,
          sellerReviewId: 502,
          reason: 'false_claim',
          details: 'Courier delivered on time',
          status: 'open',
          createdAt: '2026-12-21T11:00:00.000Z',
          seller: { id: 10, storeName: 'GreenWatt Store', storeSlug: 'greenwatt-store' },
          review: {
            id: 502,
            rating: 2,
            comment: 'Never arrived',
            status: 'published',
            reviewerLabel: 'Verified buyer - Asha B.',
            buyerFullName: 'Asha Bhosle',
          },
        },
      ],
      pagination: { page: 1, totalPages: 1, total: 1 },
    })
    const resolveSpy = vi.spyOn(reviewsApi, 'resolveAdminSellerReport').mockResolvedValue({
      reportId: 801,
      status: 'reviewed',
    })

    const { container } = renderAdmin(<AdminReportedSellerReviewsPage />, '/admin/seller-review-reports')
    expect(await screen.findByText('GreenWatt Store')).toBeTruthy()
    expect(container.textContent).not.toContain('@')

    fireEvent.click(screen.getByRole('button', { name: /Hide review and resolve/i }))
    fireEvent.change(screen.getByLabelText(/Resolution note/i), { target: { value: 'Confirmed false claim' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Hide review and resolve' }).at(-1))

    await waitFor(() => {
      expect(resolveSpy).toHaveBeenCalledWith(801, {
        status: 'reviewed',
        resolutionNote: 'Confirmed false claim',
        hideReview: true,
      })
    })
  })
})
