import Button from './ui/Button'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { notify, registerFeedback } from '../utils/feedback'

function Toast({ item, dismiss }) {
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused) return
    const timer = setTimeout(() => dismiss(item.id), 2500)
    return () => clearTimeout(timer)
  }, [item, dismiss, paused])
  return <div role={item.type === 'error' ? 'alert' : 'status'} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} className={`ui-toast ui-toast-${item.type}`}>
    <span className="ui-toast-icon" aria-hidden="true">{item.type === 'error' ? '!' : item.type === 'info' ? 'i' : '✓'}</span>
    <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-900">{item.type === 'error' ? 'Please check' : item.type === 'info' ? 'Cancelled' : 'Success'}</p><p className="mt-1 break-words text-sm leading-5 text-slate-600">{item.message}</p></div>
    <Button type="button" aria-label="Dismiss notification" onClick={() => dismiss(item.id)} className="ui-icon-button shrink-0 text-slate-400"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 6 12 12M18 6 6 18" /></svg></Button>
  </div>
}

export default function Feedback() {
  const [toasts, setToasts] = useState([])
  const [confirmation, setConfirmation] = useState(null)
  const queue = useRef([])
  const dialog = useRef(null)
  const dismiss = useCallback((id) => setToasts((current) => current.filter((item) => item.id !== id)), [])
  useEffect(() => {
    const receive = (item) => setToasts((current) => [...current.filter((existing) => existing.message !== item.message), item].slice(-3))

    const handler = (message, options = {}) => new Promise((resolve) => {
      queue.current.push({ message, ...options, resolve })
      if (queue.current.length === 1) setConfirmation(queue.current[0])
    })
    const unregister = registerFeedback(receive, handler)
    const handleCancel = (event) => {
      const target = event.target.closest?.('button, a')
      if (!target || target.disabled || target.textContent.trim() !== 'Cancel' || target.closest('.ui-confirm-card')) return
      notify('Action cancelled.', 'info')
    }
    document.addEventListener('click', handleCancel)
    return () => { unregister(); document.removeEventListener('click', handleCancel); queue.current.forEach((item) => item.resolve(false)); queue.current = [] }
  }, [])
  const finish = useCallback((accepted) => {
    const current = queue.current.shift()
    current?.resolve(accepted)
    setConfirmation(queue.current[0] || null)
    if (!accepted) notify('No changes were made.', 'info')
  }, [])
  useEffect(() => {
    if (!confirmation) return
    const previousFocus = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.querySelector('button')?.focus()
    const handleKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); finish(false) }
      if (event.key === 'Tab') {
        const buttons = dialog.current?.querySelectorAll('button')
        if (!buttons?.length) return
        if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons[buttons.length - 1].focus() }
        if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) { event.preventDefault(); buttons[0].focus() }
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', handleKey); previousFocus?.focus() }
  }, [confirmation, finish])
  return createPortal(<>
    <div className="ui-toast-stack" aria-label="Notifications">{toasts.map((item) => <Toast key={item.id} item={item} dismiss={dismiss} />)}</div>
    {confirmation && <div className="ui-dialog-backdrop"><section ref={dialog} role="alertdialog" aria-modal="true" aria-labelledby="confirmation-title" aria-describedby="confirmation-message" className={`ui-confirm-card${confirmation.schedules ? ' ui-shift-confirm' : ''}`}><div className="p-6"><div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700" aria-hidden="true">!</div><h2 id="confirmation-title" className="text-lg font-bold text-slate-900">{confirmation.title || 'Confirm action'}</h2><p id="confirmation-message" className="mt-2 break-words text-sm leading-6 text-slate-600">{confirmation.message}</p>{confirmation.subtitle && <p className="ui-shift-subtitle">{confirmation.subtitle}</p>}{confirmation.schedules && <div className="ui-shift-schedules">{confirmation.schedules.map((schedule) => <section key={schedule.label} className="ui-shift-schedule" aria-label={schedule.label}><h3>{schedule.label}</h3><p>{schedule.date}</p><strong>{schedule.time}</strong></section>)}</div>}</div><div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4"><Button type="button" className="ui-button ui-button-secondary" onClick={() => finish(false)}>Cancel</Button><Button type="button" className="ui-button ui-button-primary" onClick={() => finish(true)}>Confirm</Button></div></section></div>}
  </>, document.body)
}
