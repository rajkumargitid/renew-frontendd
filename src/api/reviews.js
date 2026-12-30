import { apiRequest } from './client.js'

export function fetchProductReviews(slug) {
  return apiRequest(`/api/v1/catalog/products/${encodeURIComponent(slug)}/reviews`)
}

export function fetchBuyerReviewEligibility(productId) {
  return apiRequest(`/api/v1/buyer/products/${productId}/review-eligibility`)
}

export function createBuyerReview(productId, payload) {
  return apiRequest(`/api/v1/buyer/products/${productId}/reviews`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateBuyerReview(reviewId, payload) {
  return apiRequest(`/api/v1/buyer/reviews/${reviewId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function fetchAdminReviews(params = {}) {
  const qs = new URLSearchParams()
  if (params.status) qs.set('status', params.status)
  if (params.q) qs.set('q', params.q)
  if (params.page) qs.set('page', String(params.page))
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return apiRequest(`/api/v1/admin/reviews${suffix}`)
}

export function moderateAdminReview(reviewId, payload) {
  return apiRequest(`/api/v1/admin/reviews/${reviewId}/moderate`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function fetchBuyerSellerReviewEligibility(sellerOrderId) {
  return apiRequest(`/api/v1/buyer/suborders/${sellerOrderId}/seller-review-eligibility`)
}

export function createBuyerSellerReview(sellerOrderId, payload) {
  return apiRequest(`/api/v1/buyer/suborders/${sellerOrderId}/seller-reviews`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateBuyerSellerReview(reviewId, payload) {
  return apiRequest(`/api/v1/buyer/seller-reviews/${reviewId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function fetchSellerReviews({ page = 1, pageSize = 10, rating, replied = 'all', sort = 'newest' } = {}) {
  const qs = new URLSearchParams()
  qs.set('page', String(page))
  qs.set('pageSize', String(pageSize))
  if (rating) qs.set('rating', String(rating))
  if (replied && replied !== 'all') qs.set('replied', replied)
  if (sort) qs.set('sort', sort)
  return apiRequest(`/api/v1/seller/reviews?${qs.toString()}`)
}

export function createSellerReviewResponse(reviewId, payload) {
  return apiRequest(`/api/v1/seller/reviews/${reviewId}/response`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateSellerReviewResponse(reviewId, payload) {
  return apiRequest(`/api/v1/seller/reviews/${reviewId}/response`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function reportSellerReview(reviewId, payload) {
  return apiRequest(`/api/v1/seller/reviews/${reviewId}/report`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function fetchAdminSellerReviews({
  page = 1,
  pageSize = 10,
  status = 'all',
  rating,
  sellerQuery,
  onlyOpenReports = false,
  q,
  sort = 'newest',
} = {}) {
  const qs = new URLSearchParams()
  qs.set('page', String(page))
  qs.set('pageSize', String(pageSize))
  if (status && status !== 'all') qs.set('status', status)
  if (rating) qs.set('rating', String(rating))
  if (sellerQuery) qs.set('sellerQuery', sellerQuery)
  if (onlyOpenReports) qs.set('onlyOpenReports', 'true')
  if (q) qs.set('q', q)
  if (sort) qs.set('sort', sort)
  return apiRequest(`/api/v1/admin/seller-reviews?${qs.toString()}`)
}

export function moderateAdminSellerReview(reviewId, payload) {
  return apiRequest(`/api/v1/admin/seller-reviews/${reviewId}/moderate`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function fetchAdminSellerReviewHistory(reviewId) {
  return apiRequest(`/api/v1/admin/seller-reviews/${reviewId}/history`)
}

export function moderateAdminSellerResponse(responseId, payload) {
  return apiRequest(`/api/v1/admin/seller-review-responses/${responseId}/moderate`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function fetchAdminSellerReports({ page = 1, pageSize = 10, status = 'open' } = {}) {
  const qs = new URLSearchParams()
  qs.set('page', String(page))
  qs.set('pageSize', String(pageSize))
  if (status) qs.set('status', status)
  return apiRequest(`/api/v1/admin/seller-review-reports?${qs.toString()}`)
}

export function resolveAdminSellerReport(reportId, payload) {
  return apiRequest(`/api/v1/admin/seller-review-reports/${reportId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}
