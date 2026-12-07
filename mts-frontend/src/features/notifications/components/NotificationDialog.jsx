import { useEffect, useId, useRef } from 'react'
import Button from '../../../components/ui/Button'

export default function NotificationDialog({ title, children, footer, onClose, busy = false, wide = false }) {
  const ref = useRef(null)
  const titleId = useId()
  useEffect(() => {
    const prior = document.activeElement
    ref.current?.showModal()
    return () => { prior?.focus?.() }
  }, [])
  return <dialog ref={ref} aria-labelledby={titleId} className={'notification-dialog' + (wide ? ' notification-dialog-wide' : '')}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}
    onClick={(event) => { const r = event.currentTarget.getBoundingClientRect(); if (!busy && event.target === event.currentTarget && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) onClose() }}>
    <header><h2 id={titleId}>{title}</h2><Button size="icon" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</Button></header>
    <div className="notification-dialog-body">{children}</div>
    {footer && <footer>{footer}</footer>}
  </dialog>
}
