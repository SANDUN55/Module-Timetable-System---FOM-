import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatClassDate } from '../utils/timetable'
import './HolidayMarker.css'

export default function HolidayMarker({ date, titles, children, className = '' }) {
  const id = useId()
  const trigger = useRef(null)
  const tooltip = useRef(null)
  const pinned = useRef(false)
  const closeTimer = useRef(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState(null)
  const names = [...new Set(titles)]
  const cancelClose = () => clearTimeout(closeTimer.current)
  const close = useCallback(() => { pinned.current = false; setOpen(false); setPosition(null) }, [])
  const show = () => { cancelClose(); setOpen(true) }
  const scheduleClose = () => {
    cancelClose()
    closeTimer.current = setTimeout(() => {
      if (!pinned.current && document.activeElement !== trigger.current) close()
    }, 150)
  }

  useLayoutEffect(() => {
    if (!open) return
    const anchor = trigger.current.getBoundingClientRect()
    const box = tooltip.current.getBoundingClientRect()
    const left = Math.max(8, Math.min(anchor.left + anchor.width / 2 - box.width / 2, window.innerWidth - box.width - 8))
    const top = anchor.top >= box.height + 12 ? anchor.top - box.height - 8 : Math.min(anchor.bottom + 8, window.innerHeight - box.height - 8)
    setPosition({ left, top: Math.max(8, top) })
  }, [open, date, titles])

  useEffect(() => {
    if (!open) return
    const outside = (event) => {
      if (!trigger.current?.contains(event.target) && !tooltip.current?.contains(event.target)) close()
    }
    const escape = (event) => { if (event.key === 'Escape') close() }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open, close])

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  return <>
    <span ref={trigger} role="button" tabIndex={0} className={`holiday-marker ${className}`}
      aria-label={`${formatClassDate(date, true)}. ${names.join(', ')}. Show holiday details.`}
      aria-describedby={open ? id : undefined}
      onPointerEnter={(event) => { if (event.pointerType !== 'touch') show() }}
      onPointerLeave={scheduleClose}
      onFocus={show} onBlur={close}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => { event.stopPropagation(); pinned.current = true; show() }}
      onKeyDown={(event) => {
        if (['Enter', ' '].includes(event.key)) { event.preventDefault(); event.stopPropagation(); pinned.current = true; show() }
      }}>
      {children}
    </span>
    {open && createPortal(<div ref={tooltip} id={id} role="tooltip" className="holiday-name-tooltip"
      style={position || { left: 0, top: 0, visibility: 'hidden' }}
      onPointerEnter={cancelClose} onPointerLeave={scheduleClose}>
      <p>{formatClassDate(date, true)}</p>
      <ul>{names.map((name) => <li key={name}>{name}</li>)}</ul>
    </div>, document.body)}
  </>
}
