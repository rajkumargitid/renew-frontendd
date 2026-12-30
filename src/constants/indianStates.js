export const DEFAULT_STATE_REQUIRED_ERROR = 'Please select a state or Union Territory.'

/**
 * Canonical 36 Indian States (28) and Union Territories (8), sorted alphabetically by name.
 * Excludes obsolete GST codes (25, 28) and special/non-domestic codes (97, 99) from new selections.
 */
export const INDIAN_STATES = Object.freeze([
  Object.freeze({ name: 'Andaman and Nicobar Islands', stateCode: 'AN', gstCode: '35' }),
  Object.freeze({ name: 'Andhra Pradesh', stateCode: 'AP', gstCode: '37' }),
  Object.freeze({ name: 'Arunachal Pradesh', stateCode: 'AR', gstCode: '12' }),
  Object.freeze({ name: 'Assam', stateCode: 'AS', gstCode: '18' }),
  Object.freeze({ name: 'Bihar', stateCode: 'BR', gstCode: '10' }),
  Object.freeze({ name: 'Chandigarh', stateCode: 'CH', gstCode: '04' }),
  Object.freeze({ name: 'Chhattisgarh', stateCode: 'CG', gstCode: '22' }),
  Object.freeze({ name: 'Dadra and Nagar Haveli and Daman and Diu', stateCode: 'DN', gstCode: '26' }),
  Object.freeze({ name: 'Delhi', stateCode: 'DL', gstCode: '07' }),
  Object.freeze({ name: 'Goa', stateCode: 'GA', gstCode: '30' }),
  Object.freeze({ name: 'Gujarat', stateCode: 'GJ', gstCode: '24' }),
  Object.freeze({ name: 'Haryana', stateCode: 'HR', gstCode: '06' }),
  Object.freeze({ name: 'Himachal Pradesh', stateCode: 'HP', gstCode: '02' }),
  Object.freeze({ name: 'Jammu and Kashmir', stateCode: 'JK', gstCode: '01' }),
  Object.freeze({ name: 'Jharkhand', stateCode: 'JH', gstCode: '20' }),
  Object.freeze({ name: 'Karnataka', stateCode: 'KA', gstCode: '29' }),
  Object.freeze({ name: 'Kerala', stateCode: 'KL', gstCode: '32' }),
  Object.freeze({ name: 'Ladakh', stateCode: 'LA', gstCode: '38' }),
  Object.freeze({ name: 'Lakshadweep', stateCode: 'LD', gstCode: '31' }),
  Object.freeze({ name: 'Madhya Pradesh', stateCode: 'MP', gstCode: '23' }),
  Object.freeze({ name: 'Maharashtra', stateCode: 'MH', gstCode: '27' }),
  Object.freeze({ name: 'Manipur', stateCode: 'MN', gstCode: '14' }),
  Object.freeze({ name: 'Meghalaya', stateCode: 'ML', gstCode: '17' }),
  Object.freeze({ name: 'Mizoram', stateCode: 'MZ', gstCode: '15' }),
  Object.freeze({ name: 'Nagaland', stateCode: 'NL', gstCode: '13' }),
  Object.freeze({ name: 'Odisha', stateCode: 'OD', gstCode: '21' }),
  Object.freeze({ name: 'Puducherry', stateCode: 'PY', gstCode: '34' }),
  Object.freeze({ name: 'Punjab', stateCode: 'PB', gstCode: '03' }),
  Object.freeze({ name: 'Rajasthan', stateCode: 'RJ', gstCode: '08' }),
  Object.freeze({ name: 'Sikkim', stateCode: 'SK', gstCode: '11' }),
  Object.freeze({ name: 'Tamil Nadu', stateCode: 'TN', gstCode: '33' }),
  Object.freeze({ name: 'Telangana', stateCode: 'TS', gstCode: '36' }),
  Object.freeze({ name: 'Tripura', stateCode: 'TR', gstCode: '16' }),
  Object.freeze({ name: 'Uttar Pradesh', stateCode: 'UP', gstCode: '09' }),
  Object.freeze({ name: 'Uttarakhand', stateCode: 'UK', gstCode: '05' }),
  Object.freeze({ name: 'West Bengal', stateCode: 'WB', gstCode: '19' }),
])

/**
 * Legacy 2-letter postal/ISO aliases and obsolete GST codes mapped to current canonical stateCode.
 * Used only when reading historical/saved values; never offered as new dropdown options.
 */
export const LEGACY_STATE_ALIASES = Object.freeze({
  UA: 'UK',
  OR: 'OD',
  CT: 'CG',
  DD: 'DN',
  DH: 'DN',
  TG: 'TS',
  '25': '26',
  '28': '37',
})

const BY_STATE_CODE = new Map(INDIAN_STATES.map((s) => [s.stateCode, s]))
const BY_GST_CODE = new Map(INDIAN_STATES.map((s) => [s.gstCode, s]))
const BY_NAME = new Map(INDIAN_STATES.map((s) => [s.name.toLowerCase(), s]))

export function formatIndianStateLabel(state) {
  if (!state) return ''
  return `${state.name} (${state.stateCode} \u2013 ${state.gstCode})`
}

/**
 * Resolves a saved state name, 2-letter stateCode, 2-digit gstCode, or legacy alias
 * to its canonical { name, stateCode, gstCode } record.
 */
export function findIndianState(rawValue) {
  if (rawValue === null || rawValue === undefined) return null
  const trimmed = String(rawValue).trim()
  if (!trimmed) return null

  const upper = trimmed.toUpperCase()
  const aliased = LEGACY_STATE_ALIASES[upper] || upper

  if (BY_STATE_CODE.has(aliased)) return BY_STATE_CODE.get(aliased)
  if (BY_GST_CODE.has(aliased)) return BY_GST_CODE.get(aliased)

  const lower = trimmed.toLowerCase().replace(/\s*&\s*/g, ' and ')
  if (BY_NAME.has(lower)) return BY_NAME.get(lower)

  return null
}

export function formatIndianStateDisplay(rawValue) {
  const matched = findIndianState(rawValue)
  if (matched) return formatIndianStateLabel(matched)
  const trimmed = String(rawValue ?? '').trim()
  if (trimmed === '97') return 'Other Territory (97)'
  return trimmed
}

export function getIndianStateValue(state, valueFormat = 'stateCode') {
  if (!state) return ''
  if (valueFormat === 'gstCode') return state.gstCode
  if (valueFormat === 'name') return state.name
  return state.stateCode
}

/**
 * Derived GST state options for backward compatibility with existing GST consumers.
 */
export const GST_STATE_OPTIONS = Object.freeze(
  INDIAN_STATES.map((s) => Object.freeze({ code: s.gstCode, name: s.name, stateCode: s.stateCode })),
)
