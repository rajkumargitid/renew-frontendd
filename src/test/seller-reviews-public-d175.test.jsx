import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as cartApi from '@/api/cart.js'
import * as catalogApi from '@/api/catalog.js'
import * as reviewsApi from '@/api/reviews.js'
import { ComparisonTable } from '@/components/comparison/ComparisonTable.jsx'
import { ProductCard } from '@/components/shop/ProductCard.jsx'
import { AuthContext } from '@/context/AuthContext.jsx'
import { CartPage } from '@/pages/public/CartPage.jsx'
import { ProductDetailPage } from '@/pages/public/ProductDetailPage.jsx'
import { PublicSellerPage } from '@/pages/public/PublicSellerPage.jsx'

function wrap(ui, { route = '/', auth = { isAuthenticated: false, role: null, user: null, isBootstrapping: false } } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[route]}>
        <AuthContext.Provider value={auth}>{ui}</AuthContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Phase D17.5 Public Seller Profile & Rating Display (Part B)', () => {
  beforeEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renders PublicSellerPage with summary, distribution, reviews, seller reply, products, and zero buyer PII', async () => {
    vi.spyOn(catalogApi, 'fetchPublicSellerProfile').mockResolvedValue({
      storeName: 'GreenWatt Store',
      storeSlug: 'greenwatt-store',
      stateCode: 'MH',
      serviceRegion: 'West India',
      joinedAt: '2026-01-01T00:00:00.000Z',
      ratingAvg: 4.6,
      ratingCount: 23,
      distribution: { 5: 18, 4: 3, 3: 1, 2: 1, 1: 0 },
    })
    vi.spyOn(catalogApi, 'fetchPublicSellerReviews').mockResolvedValue({
      items: [
        {
          id: 1,
          rating: 5,
          comment: 'Prompt delivery',
          editedAt: '2026-12-20T12:00:00.000Z',
          createdAt: '2026-12-20T10:00:00.000Z',
          reviewerLabel: 'Verified buyer - Asha B.',
          response: { responseText: 'Thank you!', createdAt: '2026-12-20T14:00:00.000Z' },
        },
      ],
      pagination: { page: 1, totalPages: 1, total: 1 },
    })
    vi.spyOn(catalogApi, 'fetchCatalogProducts').mockResolvedValue({
      items: [
        {
          id: 11,
          slug: '550w-mono-panel',
          title: '550W Mono Panel',
          pricePaise: 1500000,
          availableQty: 5,
          storeName: 'GreenWatt Store',
          sellerStoreSlug: 'greenwatt-store',
          sellerRatingAvg: 4.6,
          sellerRatingCount: 23,
        },
      ],
      pagination: { page: 1, totalPages: 1, total: 1 },
    })
    vi.spyOn(catalogApi, 'fetchCatalogCategories').mockResolvedValue({ items: [] })

    const { container } = wrap(
      <Routes>
        <Route path="/sellers/:slug" element={<PublicSellerPage />} />
      </Routes>,
      { route: '/sellers/greenwatt-store' },
    )

    expect(await screen.findByRole('heading', { name: 'GreenWatt Store' }, { timeout: 4000 })).toBeTruthy()
    expect(screen.getByText('Verified seller')).toBeTruthy()
    expect(screen.getByText('4.6 (23 reviews)')).toBeTruthy()
    expect(screen.getByText('5 stars: 18')).toBeTruthy()
    expect(await screen.findByText('Verified buyer - Asha B.', {}, { timeout: 4000 })).toBeTruthy()
    expect(screen.getByText('Edited')).toBeTruthy()
    expect(screen.getByText('Thank you!')).toBeTruthy()
    expect(await screen.findByText('550W Mono Panel')).toBeTruthy()
    expect(container.textContent).not.toContain('@')
    expect(container.textContent).not.toContain('Asha Bhosle')
  })

  it('hides average below 3 reviews on PublicSellerPage and renders friendly 404 for unknown slug', async () => {
    vi.spyOn(catalogApi, 'fetchPublicSellerProfile').mockResolvedValueOnce({
      storeName: 'NewSolar Store',
      storeSlug: 'newsolar-store',
      stateCode: 'KA',
      serviceRegion: 'South India',
      joinedAt: '2026-12-01T00:00:00.000Z',
      ratingAvg: null,
      ratingCount: 2,
      distribution: { 5: 2, 4: 0, 3: 0, 2: 0, 1: 0 },
    })
    vi.spyOn(catalogApi, 'fetchPublicSellerReviews').mockResolvedValue({ items: [], pagination: { page: 1, totalPages: 1, total: 0 } })
    vi.spyOn(catalogApi, 'fetchCatalogProducts').mockResolvedValue({ items: [], pagination: { page: 1, totalPages: 1, total: 0 } })
    vi.spyOn(catalogApi, 'fetchCatalogCategories').mockResolvedValue({ items: [] })

    wrap(
      <Routes>
        <Route path="/sellers/:slug" element={<PublicSellerPage />} />
      </Routes>,
      { route: '/sellers/newsolar-store' },
    )
    expect(await screen.findByText('New seller (2 reviews)')).toBeTruthy()

    cleanup()
    const err404 = new Error('Seller store not found.')
    err404.status = 404
    vi.spyOn(catalogApi, 'fetchPublicSellerProfile').mockRejectedValueOnce(err404)

    wrap(
      <Routes>
        <Route path="/sellers/:slug" element={<PublicSellerPage />} />
      </Routes>,
      { route: '/sellers/unknown-seller' },
    )
    expect(await screen.findByText('Seller store not found')).toBeTruthy()
  })

  it('keeps ProductCard free of nested anchors, renders PDP trust link only when slug exists, and adds Seller rating row on Compare', async () => {
    const { container: cardContainer } = wrap(
      <ProductCard
        product={{
          id: 11,
          slug: '550w-mono-panel',
          title: '550W Mono Panel',
          pricePaise: 1500000,
          availableQty: 5,
          storeName: 'GreenWatt Store',
          sellerStoreSlug: 'greenwatt-store',
          sellerRatingAvg: 4.6,
          sellerRatingCount: 23,
        }}
      />,
    )
    expect(cardContainer.querySelectorAll('a a')).toHaveLength(0)
    expect(cardContainer.querySelector('a[href="/sellers/greenwatt-store"]')).toBeNull()
    expect(screen.getByText(/4\.6 \(23\)/)).toBeTruthy()

    cleanup()
    vi.spyOn(catalogApi, 'fetchCatalogProductBySlug').mockResolvedValue({
      id: 11,
      slug: '550w-mono-panel',
      title: '550W Mono Panel',
      pricePaise: 1500000,
      availableQty: 5,
      storeName: 'GreenWatt Store',
      sellerStoreSlug: 'greenwatt-store',
      sellerRatingAvg: 4.6,
      sellerRatingCount: 23,
      sellerVerified: true,
      images: [],
      specifications: [],
      subsidies: [],
    })
    vi.spyOn(reviewsApi, 'fetchProductReviews').mockResolvedValue({ items: [], summary: { reviewCount: 0, averageRating: 0 } })
    vi.spyOn(catalogApi, 'fetchCatalogCategories').mockResolvedValue({ items: [] })

    wrap(
      <Routes>
        <Route path="/products/:slug" element={<ProductDetailPage />} />
      </Routes>,
      { route: '/products/550w-mono-panel' },
    )

    const sellerLink = await screen.findByRole('link', { name: 'GreenWatt Store' }, { timeout: 4000 })
    expect(sellerLink.getAttribute('href')).toBe('/sellers/greenwatt-store')
    expect(screen.getByText('4.6 (23 reviews)')).toBeTruthy()

    cleanup()
    wrap(
      <ComparisonTable
        selectedProducts={[
          {
            id: 1,
            slug: 'panel-a',
            isPending: false,
            isError: false,
            product: { id: 1, slug: 'panel-a', title: 'Panel A', pricePaise: 10000, storeName: 'GreenWatt Store', sellerRatingAvg: 4.6, sellerRatingCount: 23, specifications: [] },
          },
          {
            id: 2,
            slug: 'panel-b',
            isPending: false,
            isError: false,
            product: { id: 2, slug: 'panel-b', title: 'Panel B', pricePaise: 12000, storeName: 'NewSolar Store', sellerRatingAvg: null, sellerRatingCount: 1, specifications: [] },
          },
        ]}
        showDifferencesOnly={false}
        onRemove={vi.fn()}
      />,
    )
    expect(screen.getByText('Seller rating')).toBeTruthy()
    expect(screen.getByText('4.6 (23 reviews)')).toBeTruthy()
    expect(screen.getByText('Not rated yet')).toBeTruthy()
  })

  it('renders CartPage seller group header safely with and without optional sellerStoreSlug/rating fields', async () => {
    vi.spyOn(cartApi, 'fetchCart').mockResolvedValue({
      sellerGroups: [
        {
          sellerId: 10,
          storeName: 'GreenWatt Store',
          sellerStateCode: 'MH',
          sellerStoreSlug: 'greenwatt-store',
          sellerRatingAvg: 4.6,
          sellerRatingCount: 23,
          sellerSubtotalPaise: 1500000,
          items: [{ id: 1, productId: 11, slug: '550w-mono-panel', title: '550W Mono Panel', quantity: 1, unitPricePaise: 1500000, lineTotalPaise: 1500000, availableQty: 5 }],
        },
        {
          sellerId: 11,
          storeName: 'Plain Store',
          sellerStateCode: 'KA',
          sellerSubtotalPaise: 1000000,
          items: [{ id: 2, productId: 12, slug: '5kw-inverter', title: '5kW Inverter', quantity: 1, unitPricePaise: 1000000, lineTotalPaise: 1000000, availableQty: 3 }],
        },
      ],
      summary: { totalItems: 2, subtotalPaise: 2500000, shippingPaise: 0, grandTotalPaise: 2500000 },
    })
    vi.spyOn(catalogApi, 'fetchCatalogCategories').mockResolvedValue({ items: [] })

    wrap(<CartPage />, {
      route: '/cart',
      auth: { isAuthenticated: true, role: 'buyer', user: { id: 7, fullName: 'Buyer' }, isBootstrapping: false },
    })

    const cartSellerLink = await screen.findByRole('link', { name: 'GreenWatt Store' })
    expect(cartSellerLink.getAttribute('href')).toBe('/sellers/greenwatt-store')
    expect(screen.getByText(/4\.6 \(23 reviews\)/)).toBeTruthy()
    expect(screen.getByText(/Seller: Plain Store/)).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Plain Store' })).toBeNull()
  })
})
