import { Children, Fragment, isValidElement, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './Select.css'

const labelText = (node) => Children.toArray(node).map((child) => isValidElement(child) ? labelText(child.props.children) : String(child)).join('')
const readOptions = (children, inheritedDisabled = false, group) => Children.toArray(children).flatMap((child) => {
  if (!isValidElement(child)) return []
  if (child.type === 'option') return [{ value: String(child.props.value ?? labelText(child.props.children)), label: labelText(child.props.children), group, disabled: inheritedDisabled || child.props.disabled }]
  if (child.type === Fragment || child.type === 'optgroup') return readOptions(child.props.children, inheritedDisabled || child.props.disabled, child.type === 'optgroup' ? child.props.label : group)
  return []
})

export default function Select({ children, options: suppliedOptions, value, defaultValue, onChange, onValueChange,
  className = '', id, disabled = false, searchable = true, searchPlaceholder = 'Search options...', emptyMessage = 'No matches found.', onSearchChange, remoteSearch = false, pageSize, onLoadMore, loading = false, ...props }) {
  const generatedId = useId()
  const controlId = id || generatedId
  const options = suppliedOptions ? suppliedOptions.map((option) => ({ ...option, value: String(option.value) })) : readOptions(children)
  const [internalValue, setInternalValue] = useState(String(defaultValue ?? options[0]?.value ?? ''))
  const currentValue = String(value ?? internalValue)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [active, setActive] = useState(0)
  const [visibleCount, setVisibleCount] = useState(pageSize || Infinity)
  const [position, setPosition] = useState({})
  const root = useRef(null), trigger = useRef(null), popup = useRef(null), searchInput = useRef(null), native = useRef(null)
  const lastActiveOption = useRef(null)
  const selected = options.find((option) => option.value === currentValue)
  const matches = remoteSearch ? options : options.filter((option) => `${option.label} ${option.group || ''}`.toLowerCase().includes(search.trim().toLowerCase()))
  const enabled = matches.filter((option) => !option.disabled)
  const visibleMatches = matches.slice(0, visibleCount)
  const place = () => {
    const rect = trigger.current?.getBoundingClientRect()
    if (!rect) return
    const below = window.innerHeight - rect.bottom - 12, above = rect.top - 12
    const upwards = below < 280 && above > below
    const width = Math.min(Math.max(rect.width, 220), window.innerWidth - 16)
    setPosition({ width, left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      ...(upwards ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }), maxHeight: Math.max(80, upwards ? above : below) })
  }
  const close = () => { setOpen(false); trigger.current?.focus() }
  const choose = (option) => {
    if (!option || option.disabled) return
    setInternalValue(option.value)
    if (native.current) {
      native.current.value = option.value
      native.current.dispatchEvent(new Event('change', { bubbles: true }))
    }
    onValueChange?.(option.value)
    close()
  }
  const show = () => { place(); setSearch(''); onSearchChange?.(''); setActive(0); setVisibleCount(pageSize || Infinity); setOpen(true) }
  useEffect(() => {
    if (!open) return
    ;(searchInput.current || popup.current)?.focus()
    const outside = (event) => { if (!root.current?.contains(event.target) && !popup.current?.contains(event.target)) setOpen(false) }
    const reposition = () => place()
    document.addEventListener('pointerdown', outside)
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [open])
  useEffect(() => {
    const activeIndex = matches.indexOf(enabled[active])
    if (pageSize && activeIndex >= visibleCount) {
      setVisibleCount(Math.ceil((activeIndex + 1) / pageSize) * pageSize)
      return
    }
    const activeOption = popup.current?.querySelector('[data-active="true"]')
    if (activeOption && activeOption !== lastActiveOption.current) {
      activeOption.scrollIntoView({ block: 'nearest' })
      lastActiveOption.current = activeOption
    }
  }, [active, search, visibleCount])
  const keys = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((previous) => enabled.length ? (previous + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length : 0)
    }
    if (event.key === 'Enter') { event.preventDefault(); choose(enabled[active]) }
    if (event.key === 'Tab') { setOpen(false); trigger.current?.focus() }
  }
  return <div ref={root} className={`shared-select ${className}`} onKeyDown={(event) => event.stopPropagation()}>
    <select {...props} ref={native} id={`${controlId}-native`} value={currentValue} disabled={disabled}
      tabIndex={-1} aria-hidden="true" className="shared-select-native"
      onChange={(event) => { setInternalValue(event.target.value); onChange?.(event) }}
      onInvalid={(event) => { event.preventDefault(); trigger.current?.focus(); show() }}>
      {options.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
    </select>
    <button ref={trigger} id={controlId} type="button" disabled={disabled} role="combobox"
      aria-expanded={open && !disabled} aria-controls={`${controlId}-list`} aria-haspopup="listbox"
      aria-label={props['aria-label']} aria-labelledby={props['aria-labelledby']} aria-describedby={props['aria-describedby']}
      aria-required={props.required} aria-invalid={props['aria-invalid']}
      className="shared-select-trigger" onClick={() => open ? close() : show()}
      onKeyDown={(event) => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); show() } }}>
      <span>{selected?.label || 'Select an option'}</span>
      <svg aria-hidden="true" viewBox="0 0 20 20"><path d="m5 7 5 5 5-5" /></svg>
    </button>
    {open && !disabled && createPortal(<div ref={popup} style={position} className="shared-select-popup" tabIndex={-1}
      onPointerDown={(event) => event.stopPropagation()} onKeyDown={(event) => { event.stopPropagation(); keys(event) }}>
      {searchable && <div className="shared-select-search"><input ref={searchInput} type="search" value={search}
        aria-label="Search dropdown options" placeholder={searchPlaceholder}
        role="combobox" aria-expanded="true" aria-controls={`${controlId}-list`}
        aria-activedescendant={enabled[active] ? `${controlId}-option-${options.indexOf(enabled[active])}` : undefined}
        onChange={(event) => { setSearch(event.target.value); onSearchChange?.(event.target.value); setActive(0); setVisibleCount(pageSize || Infinity); popup.current?.querySelector('[role="listbox"]')?.scrollTo(0, 0) }} /></div>}
      <div id={`${controlId}-list`} role="listbox" aria-label={props['aria-label'] || 'Options'} className="shared-select-options"
        onScroll={(event) => {
          const list = event.currentTarget
          if (pageSize && list.scrollHeight - list.scrollTop - list.clientHeight < 80) {
            setVisibleCount((count) => Math.min(count + pageSize, matches.length))
            if (visibleCount >= matches.length && !loading) onLoadMore?.()
          }
        }}>
        {matches.length ? visibleMatches.map((option, index) => <Fragment key={option.value}>
          {option.group && option.group !== matches[index - 1]?.group && <div className="shared-select-group" role="presentation">{option.group}</div>}
          <button type="button" role="option" tabIndex={-1}
          id={`${controlId}-option-${options.indexOf(option)}`} disabled={option.disabled}
          aria-selected={option.value === currentValue} data-active={option === enabled[active]}
          onMouseEnter={() => { const index = enabled.indexOf(option); if (index >= 0) setActive(index) }}
          onClick={() => choose(option)}><span>{option.label}</span>{option.value === currentValue && <span aria-hidden="true">✓</span>}</button></Fragment>)
          : <p role="status">{emptyMessage}</p>}
        {loading && matches.length > 0 && <p role="status">Loading staff...</p>}
      </div>
    </div>, document.body)}
  </div>
}
