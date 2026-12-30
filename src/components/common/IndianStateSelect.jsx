import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import {
  INDIAN_STATES,
  findIndianState,
  formatIndianStateDisplay,
  formatIndianStateLabel,
  getIndianStateValue,
} from '@/constants/indianStates.js'

export default function IndianStateSelect({
  id,
  name,
  value = '',
  onChange,
  onBlur,
  valueFormat = 'stateCode',
  placeholder = 'Select State / UT',
  searchPlaceholder = 'Search state or code...',
  emptyText = 'No matching state found.',
  required = false,
  disabled = false,
  readOnly = false,
  allowClear = false,
  allowAllStates = false,
  allStatesLabel = 'All States',
  error = false,
  valid = false,
  ariaDescribedBy,
  ariaLabel,
  className = '',
  style,
}) {
  const generatedId = useId()
  const controlId = id || `indian-state-${generatedId}`
  const listboxId = `${controlId}-listbox`

  const containerRef = useRef(null)
  const triggerRef = useRef(null)
  const searchInputRef = useRef(null)
  const listRef = useRef(null)

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const isLocked = Boolean(disabled || readOnly)

  const selectedState = useMemo(() => findIndianState(value), [value])
  const hasRawValue = Boolean(value !== null && value !== undefined && String(value).trim() !== '')

  const displayLabel = useMemo(() => {
    if (allowAllStates && !hasRawValue) return allStatesLabel
    if (selectedState) return formatIndianStateLabel(selectedState)
    if (hasRawValue) return formatIndianStateDisplay(value)
    return placeholder
  }, [allowAllStates, allStatesLabel, hasRawValue, placeholder, selectedState, value])

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase()
    const stateItems = q
      ? INDIAN_STATES.filter((st) => {
          const label = formatIndianStateLabel(st).toLowerCase()
          return (
            st.name.toLowerCase().includes(q) ||
            st.stateCode.toLowerCase().includes(q) ||
            st.gstCode.toLowerCase().includes(q) ||
            label.includes(q)
          )
        })
      : INDIAN_STATES

    const items = stateItems.map((st) => ({
      key: st.stateCode,
      value: getIndianStateValue(st, valueFormat),
      label: formatIndianStateLabel(st),
      state: st,
    }))

    if (allowAllStates && (!q || allStatesLabel.toLowerCase().includes(q))) {
      return [
        { key: '__ALL__', value: '', label: allStatesLabel, state: null },
        ...items,
      ]
    }
    return items
  }, [allStatesLabel, allowAllStates, query, valueFormat])

  const safeActiveIndex = filteredOptions.length === 0
    ? -1
    : Math.min(Math.max(activeIndex, 0), filteredOptions.length - 1)

  useEffect(() => {
    if (!open) return undefined
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false)
        setQuery('')
        onBlur?.()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [open, onBlur])

  useEffect(() => {
    if (!open) return undefined
    const raf = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus()
    })
    return () => window.cancelAnimationFrame(raf)
  }, [open])

  useEffect(() => {
    if (!open || safeActiveIndex < 0 || !listRef.current) return
    const activeEl = listRef.current.querySelector(`[data-option-index="${safeActiveIndex}"]`)
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' })
    }
  }, [safeActiveIndex, open])

  function openDropdown() {
    if (isLocked) return
    const selectedIdx = filteredOptions.findIndex((opt) =>
      opt.state && selectedState ? opt.state.stateCode === selectedState.stateCode : !hasRawValue && opt.value === '',
    )
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0)
    setOpen(true)
  }

  function closeAndFocusTrigger() {
    setOpen(false)
    setQuery('')
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus()
    })
  }

  function commitOption(opt) {
    if (!opt) return
    onChange?.(opt.value, opt.state)
    closeAndFocusTrigger()
  }

  function handleClear(event) {
    event.stopPropagation()
    if (isLocked) return
    onChange?.('', null)
    onBlur?.()
  }

  function handleTriggerKeyDown(event) {
    if (isLocked) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openDropdown()
    }
  }

  function handleDropdownKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeAndFocusTrigger()
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (filteredOptions.length === 0) return
      setActiveIndex((prev) => (prev + 1) % filteredOptions.length)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (filteredOptions.length === 0) return
      setActiveIndex((prev) => (prev <= 0 ? filteredOptions.length - 1 : prev - 1))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (safeActiveIndex >= 0 && filteredOptions[safeActiveIndex]) {
        commitOption(filteredOptions[safeActiveIndex])
      }
      return
    }
    if (event.key === 'Tab') {
      setOpen(false)
      setQuery('')
      onBlur?.()
    }
  }

  const triggerClass = [
    'auth-input',
    'indian-state-trigger',
    error ? 'is-error' : '',
    valid ? 'is-valid' : '',
    isLocked ? 'is-disabled' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  const showClear = Boolean(allowClear && !required && hasRawValue && !isLocked && !allowAllStates)

  return (
    <div
      ref={containerRef}
      className="indian-state-select"
      style={{ position: 'relative', width: '100%', ...style }}
    >
      {name && (
        <input
          type="hidden"
          name={name}
          value={value ?? ''}
        />
      )}

      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', width: '100%' }}>
        <button
          ref={triggerRef}
          id={controlId}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-haspopup="listbox"
          aria-required={required || undefined}
          aria-invalid={Boolean(error)}
          aria-describedby={ariaDescribedBy || undefined}
          aria-label={ariaLabel || undefined}
          disabled={isLocked}
          className={triggerClass}
          onClick={() => {
            if (isLocked) return
            if (open) {
              setOpen(false)
              setQuery('')
            } else {
              openDropdown()
            }
          }}
          onKeyDown={handleTriggerKeyDown}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            width: '100%',
            textAlign: 'left',
            cursor: isLocked ? 'not-allowed' : 'pointer',
            paddingRight: showClear ? 58 : 34,
            color: hasRawValue || allowAllStates ? 'inherit' : 'var(--text-muted, #64748b)',
            minHeight: 42,
            height: 'auto',
          }}
        >
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              flex: 1,
              minWidth: 0,
            }}
          >
            {displayLabel}
          </span>
        </button>

        {showClear && (
          <button
            type="button"
            aria-label="Clear state selection"
            onClick={handleClear}
            style={{
              position: 'absolute',
              right: 28,
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'transparent',
              border: 0,
              padding: 4,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted, #64748b)',
              cursor: 'pointer',
            }}
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}

        <ChevronDown
          size={16}
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 10,
            top: '50%',
            transform: open ? 'translateY(-50%) rotate(180deg)' : 'translateY(-50%)',
            transition: 'transform 150ms ease',
            pointerEvents: 'none',
            color: 'var(--text-muted, #64748b)',
          }}
        />
      </div>

      {open && !isLocked && (
        <div
          className="indian-state-popover"
          onKeyDown={handleDropdownKeyDown}
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            minWidth: '100%',
            zIndex: 'var(--z-popover, 120)',
            background: 'var(--surface-elevated, #ffffff)',
            border: '1px solid var(--border-subtle, #cbd5e1)',
            borderRadius: 12,
            boxShadow: '0 14px 36px rgba(15, 23, 42, 0.16)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 10px',
              borderBottom: '1px solid var(--border-subtle, #e2e8f0)',
              background: 'var(--surface-subtle, #f8fafc)',
            }}
          >
            <Search size={15} aria-hidden="true" style={{ color: 'var(--text-muted, #64748b)', flexShrink: 0 }} />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActiveIndex(0)
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              style={{
                width: '100%',
                border: 0,
                outline: 'none',
                background: 'transparent',
                fontSize: 14,
                color: 'var(--text-primary, #0f172a)',
              }}
            />
          </div>

          <ul
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label="Indian States and Union Territories"
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 4,
              maxHeight: 260,
              overflowY: 'auto',
            }}
          >
            {filteredOptions.length === 0 ? (
              <li
                style={{
                  padding: '10px 12px',
                  fontSize: 13.5,
                  color: 'var(--text-muted, #64748b)',
                }}
              >
                {emptyText}
              </li>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.state && selectedState
                  ? opt.state.stateCode === selectedState.stateCode
                  : !hasRawValue && opt.value === ''
                const isActive = idx === safeActiveIndex
                return (
                  <li
                    key={opt.key}
                    data-option-index={idx}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      commitOption(opt)
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '9px 10px',
                      borderRadius: 8,
                      fontSize: 13.5,
                      lineHeight: 1.35,
                      cursor: 'pointer',
                      whiteSpace: 'normal',
                      wordBreak: 'break-word',
                      background: isActive
                        ? 'var(--surface-hover, #ecfdf5)'
                        : isSelected
                          ? 'var(--surface-selected, #f0fdf4)'
                          : 'transparent',
                      color: isSelected ? 'var(--brand-primary-dark, #065f46)' : 'var(--text-primary, #0f172a)',
                      fontWeight: isSelected ? 600 : 400,
                    }}
                  >
                    <span>{opt.label}</span>
                    {isSelected && <Check size={15} aria-hidden="true" style={{ flexShrink: 0 }} />}
                  </li>
                )
              })
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
