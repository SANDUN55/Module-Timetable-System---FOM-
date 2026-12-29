import TimetableIcon from './ui/TimetableIcon'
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

function ScheduleComparison({ title, message, subtitle, schedules }) {
  const dateOnly = schedules[0].time === schedules[1].time
  return <div className="ui-shift-body">
    <header>
      <span className="ui-shift-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v3M7 2v4m9-4v4M3 9h17" />
          <circle cx="17" cy="17" r="5" /><path d="M17 14.5V17l1.8 1" />
        </svg>
      </span>
      <div>
        <h2 id="confirmation-title">{title}</h2>
        <p id="shift-subtitle" className="ui-shift-subtitle">{subtitle}</p>
      </div>
    </header>
    <p id="confirmation-message" className="ui-shift-topic">{message}</p>
    <div id="shift-schedules" className="ui-shift-schedules">
      {schedules.map(({ label, date, time }) => (
        <section key={label} className="ui-shift-schedule" aria-label={label}>
          <h3>{label}</h3>
          <p>{dateOnly ? time : date}</p>
          <strong className={dateOnly ? 'ui-shift-date' : undefined}>{dateOnly ? date : time}</strong>
        </section>
      ))}
      <span className="ui-shift-arrow" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 12h16m-7-7 7 7-7 7" />
        </svg>
      </span>
    </div>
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
    {confirmation && <div className="ui-dialog-backdrop">
      <section ref={dialog} role="alertdialog" aria-modal="true" aria-labelledby="confirmation-title" aria-describedby={confirmation.schedules ? 'shift-subtitle confirmation-message shift-schedules' : 'confirmation-message'}
        className={`ui-confirm-card${confirmation.schedules ? ' ui-shift-confirm' : ''}`}>
        {confirmation.schedules ? <ScheduleComparison {...confirmation} /> : <div className="ui-confirm-body">
          <span className="ui-confirm-icon"><TimetableIcon name={confirmation.icon || 'calendar'} className="size-6" /></span>
          <div>
            <h2 id="confirmation-title">{confirmation.title || 'Confirm action'}</h2>
            <p id="confirmation-message">{confirmation.message}</p>
            {confirmation.subtitle && <p>{confirmation.subtitle}</p>}
          </div>
        </div>}
        <div className={confirmation.schedules ? 'ui-shift-actions' : 'ui-confirm-actions'}>
          <Button type="button" variant="secondary" onClick={() => finish(false)}>{confirmation.cancelLabel || 'Cancel'}</Button>
          <Button type="button" variant="primary" onClick={() => finish(true)}>{confirmation.schedules ? 'Move class' : confirmation.action || 'Confirm'}</Button>
        </div>
      </section>
    </div>}
  </>, document.body)
}
