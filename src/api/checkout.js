import { apiRequest } from './client.js'

export function previewCheckout({ addressId }) {
  return apiRequest('/api/v1/checkout/preview', {
    method: 'POST',
    body: JSON.stringify({ addressId }),
  })
}

export function confirmCheckout({ addressId, idempotencyKey, previewToken, businessBilling }) {
  const payload = { addressId, idempotencyKey, previewToken }
  if (businessBilling) {
    payload.businessBilling = businessBilling
  }
  return apiRequest('/api/v1/checkout', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
