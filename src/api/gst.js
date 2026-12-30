import { apiRequest } from './client.js'
import { GST_STATE_OPTIONS } from '@/constants/indianStates.js'

export { GST_STATE_OPTIONS }

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export function validateGstinClient(rawGstin, expectedStateCode = null) {
  const gstin = String(rawGstin || '').trim().toUpperCase()
  if (!GSTIN_REGEX.test(gstin)) {
    return { valid: false, message: 'Enter a valid 15-character GSTIN (e.g. 27AAPFU0939F1ZV).' }
  }
  let sum = 0
  for (let i = 0; i < 14; i += 1) {
    const codePoint = GSTIN_CHARSET.indexOf(gstin[i])
    if (codePoint < 0) return { valid: false, message: 'GSTIN contains invalid characters.' }
    const product = codePoint * (i % 2 === 0 ? 1 : 2)
    sum += Math.floor(product / 36) + (product % 36)
  }
  const checkChar = GSTIN_CHARSET[(36 - (sum % 36)) % 36]
  if (checkChar !== gstin[14]) {
    return { valid: false, message: 'GSTIN checksum verification failed.' }
  }
  if (expectedStateCode && gstin.slice(0, 2) !== String(expectedStateCode).trim()) {
    return { valid: false, message: 'The selected state does not match your GSTIN.' }
  }
  return { valid: true, normalized: gstin }
}

export const gstKeys = {
  all: ['gst'],
  sellerSettings: (userId = null) => ['gst', 'seller', 'settings', userId],
  sellerTaxProfiles: (userId = null) => ['gst', 'seller', 'tax-profiles', userId],
  productTax: (productId, userId = null) => ['gst', 'seller', 'product-tax', String(productId || ''), userId],
  adminSellers: (params = {}, userId = null) => ['gst', 'admin', 'sellers', params, userId],
  adminSellerDetail: (sellerId, userId = null) => ['gst', 'admin', 'seller', String(sellerId || ''), userId],
  adminGovernance: (userId = null) => ['gst', 'admin', 'governance-status', userId],
  adminTaxProfiles: (params = {}, userId = null) => ['gst', 'admin', 'tax-profiles', params, userId],
  adminCategoryDefaults: (userId = null) => ['gst', 'admin', 'category-defaults', userId],
  adminEwayThresholds: (userId = null) => ['gst', 'admin', 'eway-thresholds', userId],
  adminInvoices: (params = {}, userId = null) => ['gst', 'admin', 'invoices', params, userId],
  adminInvoiceDetail: (id, userId = null) => ['gst', 'admin', 'invoice', String(id || ''), userId],
  adminInvoiceEvents: (id, userId = null) => ['gst', 'admin', 'invoice-events', String(id || ''), userId],
  sellerInvoices: (params = {}, userId = null) => ['gst', 'seller', 'invoices', params, userId],
  sellerInvoiceDetail: (id, userId = null) => ['gst', 'seller', 'invoice', String(id || ''), userId],
  sellerInvoicePreview: (suborderId, userId = null) => ['gst', 'seller', 'invoice-preview', String(suborderId || ''), userId],
  buyerOrderInvoices: (orderId, userId = null) => ['gst', 'buyer', 'order-invoices', String(orderId || ''), userId],
  buyerInvoiceDetail: (id, userId = null) => ['gst', 'buyer', 'invoice', String(id || ''), userId],
  buyerOrderCreditNotes: (orderId, userId = null) => ['gst', 'buyer', 'order-credit-notes', String(orderId || ''), userId],
  buyerCreditNoteDetail: (id, userId = null) => ['gst', 'buyer', 'credit-note', String(id || ''), userId],
  sellerCreditNotes: (params = {}, userId = null) => ['gst', 'seller', 'credit-notes', params, userId],
  sellerCreditNoteDetail: (id, userId = null) => ['gst', 'seller', 'credit-note', String(id || ''), userId],
  adminCreditNotes: (params = {}, userId = null) => ['gst', 'admin', 'credit-notes', params, userId],
  adminCreditNoteDetail: (id, userId = null) => ['gst', 'admin', 'credit-note', String(id || ''), userId],
  adminGstReportSummary: (params = {}, userId = null) => ['gst', 'admin', 'reports', 'summary', params, userId],
  adminGstReconciliation: (params = {}, userId = null) => ['gst', 'admin', 'reports', 'reconciliation', params, userId],
  sellerGstReport: (reportType, params = {}, userId = null) => ['gst', 'seller', 'reports', reportType, params, userId],
  sellerGstReconciliation: (params = {}, userId = null) => ['gst', 'seller', 'reconciliation', params, userId],
  sellerInvoiceLogo: (userId = null) => ['gst', 'seller', 'logo', userId],
}

export function fetchSellerGstSettings() {
  return apiRequest('/api/v1/seller/gst-settings')
}

export function saveSellerGstSettings(payload) {
  return apiRequest('/api/v1/seller/gst-settings', { method: 'PUT', body: JSON.stringify(payload) })
}

export function submitSellerGstSettings(payload) {
  return apiRequest('/api/v1/seller/gst-settings/submit', { method: 'POST', body: JSON.stringify(payload) })
}

export function fetchSellerProductTax(productId) {
  return apiRequest(`/api/v1/seller/products/${productId}/tax`)
}

export function assignSellerProductTax(productId, payload) {
  return apiRequest(`/api/v1/seller/products/${productId}/tax`, { method: 'PUT', body: JSON.stringify(payload) })
}

export function fetchAdminSellerGstQueue(params = {}) {
  const sp = new URLSearchParams()
  if (params.status) sp.set('status', params.status)
  if (params.search) sp.set('search', params.search)
  if (params.page) sp.set('page', String(params.page))
  if (params.pageSize) sp.set('pageSize', String(params.pageSize))
  const qs = sp.toString()
  return apiRequest(`/api/v1/admin/gst/sellers${qs ? `?${qs}` : ''}`)
}

export function fetchAdminSellerGstDetail(sellerId) {
  return apiRequest(`/api/v1/admin/gst/sellers/${sellerId}`)
}

export function reviewAdminSellerGst(sellerId, payload) {
  return apiRequest(`/api/v1/admin/gst/sellers/${sellerId}/review`, { method: 'POST', body: JSON.stringify(payload) })
}

export function fetchAdminGovernanceStatus() {
  return apiRequest('/api/v1/admin/gst/governance-status')
}

export function fetchAdminTaxProfiles(params = {}) {
  const sp = new URLSearchParams()
  if (params.activeOnly) sp.set('activeOnly', 'true')
  if (params.search) sp.set('search', params.search)
  const qs = sp.toString()
  return apiRequest(`/api/v1/admin/gst/tax-profiles${qs ? `?${qs}` : ''}`)
}

export function createAdminTaxProfile(payload) {
  return apiRequest('/api/v1/admin/gst/tax-profiles', { method: 'POST', body: JSON.stringify(payload) })
}

export function updateAdminTaxProfile(id, payload) {
  return apiRequest(`/api/v1/admin/gst/tax-profiles/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })
}

export function submitAdminTaxProfile(id) {
  return apiRequest(`/api/v1/admin/gst/tax-profiles/${id}/submit`, { method: 'POST' })
}

export function activateAdminTaxProfile(id) {
  return apiRequest(`/api/v1/admin/gst/tax-profiles/${id}/activate`, { method: 'POST' })
}

export function deleteAdminTaxProfile(id) {
  return apiRequest(`/api/v1/admin/gst/tax-profiles/${id}`, { method: 'DELETE' })
}

export function fetchAdminCategoryTaxDefaults() {
  return apiRequest('/api/v1/admin/gst/category-defaults')
}

export function createAdminCategoryTaxDefault(payload) {
  return apiRequest('/api/v1/admin/gst/category-defaults', { method: 'POST', body: JSON.stringify(payload) })
}

export function deactivateAdminCategoryTaxDefault(id) {
  return apiRequest(`/api/v1/admin/gst/category-defaults/${id}`, { method: 'DELETE' })
}

export function previewSellerGstPrice(payload) {
  return apiRequest('/api/v1/seller/gst/price-preview', { method: 'POST', body: JSON.stringify(payload) })
}

export function fetchAdminTaxProfileRetirementImpact(id) {
  return apiRequest(`/api/v1/admin/gst/tax-profiles/${id}/retirement-impact`)
}

export function retireAdminTaxProfile(id, payload = {}) {
  return apiRequest(`/api/v1/admin/gst/tax-profiles/${id}/retire`, { method: 'POST', body: JSON.stringify(payload) })
}

export function fetchAdminEwayThresholds() {
  return apiRequest('/api/v1/admin/gst/eway-thresholds')
}

export function createAdminEwayThreshold(payload) {
  return apiRequest('/api/v1/admin/gst/eway-thresholds', { method: 'POST', body: JSON.stringify(payload) })
}

export function toggleAdminEwayThreshold(id, isActive) {
  return apiRequest(`/api/v1/admin/gst/eway-thresholds/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) })
}

export function fetchAdminInvoices(params = {}) {
  const sp = new URLSearchParams()
  if (params.sellerId) sp.set('sellerId', String(params.sellerId))
  if (params.status) sp.set('status', params.status)
  if (params.search) sp.set('search', params.search)
  if (params.fromDate) sp.set('fromDate', params.fromDate)
  if (params.toDate) sp.set('toDate', params.toDate)
  if (params.page) sp.set('page', String(params.page))
  const qs = sp.toString()
  return apiRequest(`/api/v1/admin/invoices${qs ? `?${qs}` : ''}`)
}

export function fetchAdminInvoiceDetail(id) {
  return apiRequest(`/api/v1/admin/invoices/${id}`)
}

export function fetchAdminInvoiceEvents(id) {
  return apiRequest(`/api/v1/admin/invoices/${id}/events`)
}

export function fetchSellerInvoices(params = {}) {
  const sp = new URLSearchParams()
  if (params.status) sp.set('status', params.status)
  if (params.search) sp.set('search', params.search)
  if (params.fromDate) sp.set('fromDate', params.fromDate)
  if (params.toDate) sp.set('toDate', params.toDate)
  if (params.page) sp.set('page', String(params.page))
  const qs = sp.toString()
  return apiRequest(`/api/v1/seller/invoices${qs ? `?${qs}` : ''}`)
}

export function fetchSellerInvoiceDetail(id) {
  return apiRequest(`/api/v1/seller/invoices/${id}`)
}

export function fetchSellerInvoicePreview(suborderId) {
  return apiRequest(`/api/v1/seller/orders/${suborderId}/invoice-preview`)
}

export function issueSellerInvoice(suborderId, idempotencyKey) {
  return apiRequest(`/api/v1/seller/orders/${suborderId}/invoices`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ idempotencyKey }),
  })
}

export function fetchSellerEwayRules() {
  return apiRequest('/api/v1/seller/gst/eway-rules')
}

export function recordSellerEwayBill(invoiceId, payload) {
  return apiRequest(`/api/v1/seller/invoices/${invoiceId}/eway-bill`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function fetchBuyerOrderInvoices(orderId) {
  return apiRequest(`/api/v1/buyer/orders/${orderId}/invoices`)
}

export function fetchBuyerInvoiceDetail(id) {
  return apiRequest(`/api/v1/buyer/invoices/${id}`)
}

export function correctBuyerOrderBilling(orderId, payload) {
  return apiRequest(`/api/v1/buyer/orders/${orderId}/billing`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function fetchSellerDispatchEligibility(suborderId) {
  return apiRequest(`/api/v1/seller/orders/${suborderId}/dispatch-eligibility`)
}

async function fetchInvoicePdfBlob(endpoint, fallbackFilename = 'Tax-Invoice.pdf') {
  const res = await fetch(endpoint, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/pdf' },
  })
  if (!res.ok) {
    let errBody = null
    try {
      errBody = await res.json()
    } catch {
      errBody = null
    }
    const err = new Error(errBody?.error?.message || 'Unable to load invoice PDF.')
    err.status = res.status
    err.code = errBody?.error?.code || 'pdf_fetch_failed'
    throw err
  }
  const cd = res.headers.get('Content-Disposition') || ''
  const match = /filename="([^"]+)"/i.exec(cd)
  const filename = match?.[1] || fallbackFilename
  const blob = await res.blob()
  return { blob, filename }
}

export function fetchBuyerInvoicePdf(invoiceId) {
  return fetchInvoicePdfBlob(`/api/v1/buyer/invoices/${invoiceId}/pdf`, `Tax-Invoice-${invoiceId}.pdf`)
}

export function fetchSellerInvoicePdf(invoiceId) {
  return fetchInvoicePdfBlob(`/api/v1/seller/invoices/${invoiceId}/pdf`, `Tax-Invoice-${invoiceId}.pdf`)
}

export function fetchAdminInvoicePdf(invoiceId) {
  return fetchInvoicePdfBlob(`/api/v1/admin/invoices/${invoiceId}/pdf`, `Tax-Invoice-${invoiceId}.pdf`)
}

export function retryAdminInvoicePdf(invoiceId) {
  return apiRequest(`/api/v1/admin/invoices/${invoiceId}/retry-pdf`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function retrySellerInvoicePdf(invoiceId) {
  return apiRequest(`/api/v1/seller/invoices/${invoiceId}/retry-pdf`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function openOrDownloadPdfBlob({ blob, filename, mode = 'download' }) {
  const url = URL.createObjectURL(blob)
  try {
    if (mode === 'download') {
      const a = document.createElement('a')
      a.href = url
      a.download = filename || 'Tax-Invoice.pdf'
      a.rel = 'noopener'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return
    }
    const win = window.open(url, '_blank', 'noopener,noreferrer')
    if (mode === 'print' && win) {
      win.addEventListener('load', () => {
        try {
          win.focus()
          win.print()
        } catch {
          // Ignore cross-browser print focus restrictions
        }
      })
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (err) {
    URL.revokeObjectURL(url)
    throw err
  }
}

export function fetchBuyerOrderCreditNotes(orderId) {
  return apiRequest(`/api/v1/buyer/orders/${orderId}/credit-notes`)
}

export function fetchBuyerCreditNoteDetail(id) {
  return apiRequest(`/api/v1/buyer/credit-notes/${id}`)
}

export function fetchBuyerCreditNotePdf(id) {
  return fetchInvoicePdfBlob(`/api/v1/buyer/credit-notes/${id}/pdf`, `Credit-Note-${id}.pdf`)
}

export function fetchSellerCreditNotes(params = {}) {
  const sp = new URLSearchParams()
  if (params.status) sp.set('status', params.status)
  if (params.invoiceNumber) sp.set('invoiceNumber', params.invoiceNumber)
  if (params.fromDate) sp.set('fromDate', params.fromDate)
  if (params.toDate) sp.set('toDate', params.toDate)
  if (params.search) sp.set('search', params.search)
  const qs = sp.toString()
  return apiRequest(`/api/v1/seller/credit-notes${qs ? `?${qs}` : ''}`)
}

export function fetchSellerCreditNoteDetail(id) {
  return apiRequest(`/api/v1/seller/credit-notes/${id}`)
}

export function fetchSellerCreditNotePdf(id) {
  return fetchInvoicePdfBlob(`/api/v1/seller/credit-notes/${id}/pdf`, `Credit-Note-${id}.pdf`)
}

export function retrySellerCreditNotePdf(id) {
  return apiRequest(`/api/v1/seller/credit-notes/${id}/retry-pdf`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function requestSellerCreditNoteAdjustment(payload) {
  return apiRequest('/api/v1/seller/credit-note-adjustments', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function fetchAdminCreditNotes(params = {}) {
  const sp = new URLSearchParams()
  if (params.status) sp.set('status', params.status)
  if (params.sellerId) sp.set('sellerId', String(params.sellerId))
  if (params.invoiceNumber) sp.set('invoiceNumber', params.invoiceNumber)
  if (params.fromDate) sp.set('fromDate', params.fromDate)
  if (params.toDate) sp.set('toDate', params.toDate)
  if (params.search) sp.set('search', params.search)
  const qs = sp.toString()
  return apiRequest(`/api/v1/admin/credit-notes${qs ? `?${qs}` : ''}`)
}

export function fetchAdminCreditNoteDetail(id) {
  return apiRequest(`/api/v1/admin/credit-notes/${id}`)
}

export function fetchAdminCreditNotePdf(id) {
  return fetchInvoicePdfBlob(`/api/v1/admin/credit-notes/${id}/pdf`, `Credit-Note-${id}.pdf`)
}

export function retryAdminCreditNotePdf(id) {
  return apiRequest(`/api/v1/admin/credit-notes/${id}/retry-pdf`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function requestAdminCreditNoteAdjustment(payload) {
  return apiRequest('/api/v1/admin/credit-note-adjustments', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function reviewAdminCreditNoteAdjustment(adjustmentId, payload) {
  return apiRequest(`/api/v1/admin/credit-note-adjustments/${adjustmentId}/review`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function issueAdminCreditNote(adjustmentId, payload = {}) {
  return apiRequest(`/api/v1/admin/credit-note-adjustments/${adjustmentId}/issue`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

function buildReportQueryString(params = {}) {
  const sp = new URLSearchParams()
  for (const key of ['financialYear', 'month', 'fromDate', 'toDate', 'sellerId', 'state', 'gstRateBps', 'buyerType', 'reportType', 'page', 'pageSize']) {
    if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
      sp.set(key, String(params[key]))
    }
  }
  const qs = sp.toString()
  return qs ? `?${qs}` : ''
}

async function downloadCsvBlob(endpoint, fallbackFilename = 'gst-report.csv') {
  const res = await fetch(endpoint, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'text/csv' },
  })
  if (!res.ok) {
    let errBody = null
    try {
      errBody = await res.json()
    } catch {
      errBody = null
    }
    const err = new Error(errBody?.error?.message || 'Unable to export CSV report.')
    err.status = res.status
    err.code = errBody?.error?.code || 'csv_export_failed'
    throw err
  }
  const cd = res.headers.get('Content-Disposition') || ''
  const match = /filename="([^"]+)"/i.exec(cd)
  const filename = match?.[1] || fallbackFilename
  const capped = res.headers.get('X-Report-Row-Cap-Reached') === 'true'
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return { filename, capped }
  } catch (err) {
    URL.revokeObjectURL(url)
    throw err
  }
}

export function fetchAdminGstReportSummary(params = {}) {
  return apiRequest(`/api/v1/admin/gst/reports/summary${buildReportQueryString(params)}`)
}

export function fetchAdminGstReconciliation(params = {}) {
  return apiRequest(`/api/v1/admin/gst/reports/reconciliation${buildReportQueryString(params)}`)
}

export function exportAdminGstReportCsv(params = {}) {
  return downloadCsvBlob(`/api/v1/admin/gst/reports/export${buildReportQueryString(params)}`, 'gst-admin-report.csv')
}

export function fetchSellerGstReport(reportType, params = {}) {
  return apiRequest(`/api/v1/seller/gst/reports/${encodeURIComponent(reportType)}${buildReportQueryString(params)}`)
}

export function fetchSellerGstReconciliation(params = {}) {
  return apiRequest(`/api/v1/seller/gst/reconciliation${buildReportQueryString(params)}`)
}

export function exportSellerGstReportCsv(reportType, params = {}) {
  return downloadCsvBlob(
    `/api/v1/seller/gst/reports/${encodeURIComponent(reportType)}/export${buildReportQueryString(params)}`,
    `gst-seller-${reportType}.csv`,
  )
}

export async function uploadSellerInvoiceLogo(file) {
  const form = new FormData()
  form.append('logo', file)
  const res = await fetch('/api/v1/seller/gst-settings/logo', {
    method: 'POST',
    credentials: 'include',
    body: form,
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    const err = new Error(body?.error?.message || 'Unable to upload seller logo.')
    err.status = res.status
    err.code = body?.error?.code || 'logo_upload_failed'
    throw err
  }
  return body?.data
}

export async function fetchSellerInvoiceLogoBlob() {
  const res = await fetch('/api/v1/seller/gst-settings/logo', {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'image/png' },
  })
  if (!res.ok) {
    const err = new Error('Unable to load seller logo preview.')
    err.status = res.status
    throw err
  }
  return res.blob()
}

export function removeSellerInvoiceLogo() {
  return apiRequest('/api/v1/seller/gst-settings/logo', {
    method: 'DELETE',
  })
}
