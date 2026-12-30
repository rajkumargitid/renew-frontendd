import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MapPin, ShieldCheck, Star } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { fetchCatalogProducts, fetchPublicSellerProfile, fetchPublicSellerReviews } from '@/api/catalog.js'
import {
  MarketplaceHeader,
  MarketplacePagination,
  MarketplaceShell,
  MarketplaceSkeletonGrid,
} from '@/components/marketplace/MarketplaceLayout.jsx'
import { CatalogueState } from '@/components/shared/CatalogueState.jsx'
import { ProductCard } from '@/components/shop/ProductCard.jsx'
import { useDocumentTitle } from '@/hooks/useDocumentTitle.js'
import { formatDate } from '@/utils/format.js'

function renderStars(rating) {
  const safe = Math.max(0, Math.min(5, Number(rating) || 0))
  return `${'★'.repeat(safe)}${'☆'.repeat(5 - safe)}`
}

export function PublicSellerPage() {
  const { slug } = useParams()
  const [reviewsPage, setReviewsPage] = useState(1)
  const [productsPage, setProductsPage] = useState(1)

  const profileQuery = useQuery({
    queryKey: ['public-seller-profile', slug],
    queryFn: () => fetchPublicSellerProfile(slug),
    enabled: Boolean(slug),
    retry: false,
  })

  const seller = profileQuery.data || null
  useDocumentTitle(seller ? `${seller.storeName} - Seller` : 'Seller Store')

  const reviewsQuery = useQuery({
    queryKey: ['public-seller-reviews', slug, reviewsPage],
    queryFn: () => fetchPublicSellerReviews(slug, { page: reviewsPage, pageSize: 10 }),
    enabled: Boolean(slug && seller),
  })

  const productsQuery = useQuery({
    queryKey: ['public-seller-products', slug, productsPage],
    queryFn: () => fetchCatalogProducts({ sellerSlug: slug, page: productsPage, pageSize: 12 }),
    enabled: Boolean(slug && seller),
  })

  if (profileQuery.isPending) {
    return (
      <MarketplaceShell>
        <div className="mkt-container py-6">
          <MarketplaceSkeletonGrid count={4} />
        </div>
      </MarketplaceShell>
    )
  }

  if (profileQuery.isError) {
    const is404 = profileQuery.error?.status === 404
    return (
      <MarketplaceShell>
        <div className="mkt-container py-8">
          <CatalogueState
            variant={is404 ? 'empty' : 'error'}
            title={is404 ? 'Seller store not found' : 'Could not load seller profile'}
            message={
              is404
                ? 'This seller store is unavailable or no longer active on Green Hour Energy.'
                : profileQuery.error?.message || 'Unable to load seller details right now.'
            }
            actionLabel={is404 ? 'Browse marketplace' : 'Retry'}
            actionHref={is404 ? '/products' : undefined}
            onAction={is404 ? undefined : () => profileQuery.refetch()}
          />
        </div>
      </MarketplaceShell>
    )
  }

  const dist = seller?.distribution || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }
  const reviews = reviewsQuery.data?.items || []
  const reviewsPagination = reviewsQuery.data?.pagination || { page: 1, totalPages: 1, total: 0 }
  const products = productsQuery.data?.items || []
  const productsPagination = productsQuery.data?.pagination || { page: 1, totalPages: 1, total: 0 }

  return (
    <MarketplaceShell>
      <div className="mkt-container py-6 grid gap-6">
        <MarketplaceHeader
          breadcrumbs={[
            { label: 'Marketplace', to: '/products' },
            { label: seller.storeName },
          ]}
          eyebrow="Verified Seller Storefront"
          title={seller.storeName}
          description={`Approved renewable energy supplier${seller.serviceRegion ? ` serving ${seller.serviceRegion}` : ''}.`}
        />

        <section className="dash-card grid gap-4" aria-label="Seller profile and rating summary">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--aw-slate)]">
              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                <ShieldCheck size={16} aria-hidden="true" /> Verified seller
              </span>
              {seller.stateCode && (
                <span className="inline-flex items-center gap-1">
                  <MapPin size={14} aria-hidden="true" /> State: {seller.stateCode}
                </span>
              )}
              {seller.serviceRegion && <span>Service region: {seller.serviceRegion}</span>}
              {seller.joinedAt && <span>Joined {formatDate(seller.joinedAt)}</span>}
            </div>

            <div className="text-right">
              {seller.ratingAvg != null ? (
                <div className="inline-flex items-center gap-1.5 text-base font-bold text-[var(--aw-navy)]">
                  <Star size={16} fill="currentColor" aria-hidden="true" />
                  <span>
                    {Number(seller.ratingAvg).toFixed(1)} ({seller.ratingCount} reviews)
                  </span>
                </div>
              ) : (
                <div className="text-sm font-bold text-[var(--aw-navy)]">
                  New seller{seller.ratingCount > 0 ? ` (${seller.ratingCount} reviews)` : ''}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-3 text-xs text-[var(--aw-slate)]" aria-label="Rating distribution">
            {[5, 4, 3, 2, 1].map((star) => (
              <span key={star} className="rounded-lg border border-slate-200/80 bg-white/60 px-2.5 py-1">
                {star} {star === 1 ? 'star' : 'stars'}: {dist[star] ?? dist[String(star)] ?? 0}
              </span>
            ))}
          </div>
        </section>

        <section className="grid gap-4" aria-label="Seller customer reviews">
          <h2 className="text-lg font-bold text-[var(--aw-navy)] m-0">Verified Buyer Reviews</h2>
          {reviewsQuery.isPending ? (
            <MarketplaceSkeletonGrid count={2} />
          ) : reviewsQuery.isError ? (
            <CatalogueState
              variant="error"
              title="Could not load seller reviews"
              message={reviewsQuery.error?.message || 'Unable to load reviews.'}
              actionLabel="Retry"
              onAction={() => reviewsQuery.refetch()}
            />
          ) : reviews.length === 0 ? (
            <CatalogueState
              variant="empty"
              title="No seller reviews yet"
              message="Verified buyers can rate this seller after delivery."
            />
          ) : (
            <div className="grid gap-3">
              {reviews.map((rev) => (
                <article key={rev.id} className="dash-card grid gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="sr-your-stars" aria-label={`${rev.rating} out of 5 stars`}>
                        {renderStars(rev.rating)}
                      </span>
                      <span className="text-xs font-semibold text-[var(--aw-slate)]">{rev.rating}/5</span>
                      <strong className="text-sm text-[var(--aw-navy)]">{rev.reviewerLabel}</strong>
                      {rev.editedAt && <span className="sr-edited-tag">Edited</span>}
                    </div>
                    <span className="text-xs text-[var(--aw-grey)]">{formatDate(rev.createdAt)}</span>
                  </div>
                  {rev.comment && <p className="m-0 text-sm text-[var(--aw-slate)]">{rev.comment}</p>}
                  {rev.response && (
                    <div className="rounded-xl border border-slate-200/80 bg-white/60 p-3">
                      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs font-bold text-[var(--aw-navy)]">
                        <span>Seller reply</span>
                        <span className="font-normal text-[var(--aw-grey)]">{formatDate(rev.response.createdAt)}</span>
                      </div>
                      <p className="m-0 text-sm text-[var(--aw-slate)]">{rev.response.responseText}</p>
                    </div>
                  )}
                </article>
              ))}
              {reviewsPagination.totalPages > 1 && (
                <MarketplacePagination
                  page={reviewsPagination.page}
                  totalPages={reviewsPagination.totalPages}
                  onPageChange={setReviewsPage}
                />
              )}
            </div>
          )}
        </section>

        <section className="grid gap-4" aria-label="Seller products">
          <h2 className="text-lg font-bold text-[var(--aw-navy)] m-0">Products from {seller.storeName}</h2>
          {productsQuery.isPending ? (
            <MarketplaceSkeletonGrid count={4} />
          ) : productsQuery.isError ? (
            <CatalogueState
              variant="error"
              title="Could not load seller products"
              message={productsQuery.error?.message || 'Unable to load products.'}
              actionLabel="Retry"
              onAction={() => productsQuery.refetch()}
            />
          ) : products.length === 0 ? (
            <CatalogueState
              variant="empty"
              title="No active products listed"
              message="This seller currently has no published products."
            />
          ) : (
            <>
              <div className="mkt-grid">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              {productsPagination.totalPages > 1 && (
                <MarketplacePagination
                  page={productsPagination.page}
                  totalPages={productsPagination.totalPages}
                  onPageChange={setProductsPage}
                />
              )}
            </>
          )}
        </section>
      </div>
    </MarketplaceShell>
  )
}
