import useClassStartClock from '../hooks/useClassStartClock'
import { useEffect, useId, useRef, useState } from 'react'
import Button from './ui/Button'
import TimetableIcon from './ui/TimetableIcon'
import ClassLockBadge from './ClassLockBadge'
import { isClassLocked } from '../utils/classSchedule'
import { formatClassDate } from '../utils/timetable'
import { departmentStyle } from '../utils/departmentColors'
import './CalendarClassDetails.css'

function DetailRow({ label, icon, paired = false, children }) {
  return <div className={`calendar-class-detail${paired ? ' calendar-class-detail-paired' : ''}`}><dt><TimetableIcon name={icon} />{label}</dt><dd>{children}</dd></div>
}

export default function CalendarClassDetails({ details, onClose, triggerRef, onEdit, onDelete, onPostpone, busy = false, showLocks = false }) {
  const dialogRef = useRef(null)
  const titleId = useId()
  const [closing, setClosing] = useState(false)
  const lecturers = details.lecturers || []
  useClassStartClock([details])
  const locked = isClassLocked(details)
  const canManage = !locked && details.canEdit && Boolean(onEdit || onDelete || onPostpone)

  useEffect(() => {
    const dialog = dialogRef.current
    const trigger = triggerRef?.current || document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [triggerRef])

  useEffect(() => {
    if (!closing) return undefined
    const timeout = window.setTimeout(onClose, 140)
    return () => window.clearTimeout(timeout)
  }, [closing, onClose])

  const dismiss = () => {
    if (busy) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) onClose()
    else setClosing(true)
  }

  const runAction = async (action) => {
    if (busy || closing) return
    const dialog = dialogRef.current
    const control = document.activeElement
    // Let the existing confirmation and edit dialogs receive focus and clicks.
    dialog.close()
    try {
      await action(details)
    } finally {
      if (dialog.isConnected && !dialog.open) {
        dialog.showModal()
        if (control?.isConnected && !control.disabled) control.focus({ preventScroll: true })
      }
    }
  }

  const minutes = (value) => { const [hour, minute] = value.split(':').map(Number); return hour * 60 + minute }
  const duration = minutes(details.end) - minutes(details.start)
  const durationLabel = [Math.floor(duration / 60) > 0 && `${Math.floor(duration / 60)}h`, duration % 60 > 0 && `${duration % 60}m`].filter(Boolean).join(' ')

  return <dialog ref={dialogRef} role="dialog" data-closing={closing} onCancel={(event) => { event.preventDefault(); dismiss() }} onClick={(event) => {
    if (event.target !== event.currentTarget) return
    const bounds = event.currentTarget.getBoundingClientRect()
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dismiss()
  }} aria-labelledby={titleId} aria-busy={busy} className="calendar-class-dialog" data-department-color={details.departmentColor || undefined} style={departmentStyle(details.departmentColor)}>
    <header className="calendar-class-header">
      <div className="calendar-class-eyebrow"><span className="calendar-class-kicker"><i aria-hidden="true" />Class details</span>{details.activity && <span className="calendar-class-activity">{details.activity}</span>}{details.status && <span className="calendar-class-status">{details.status}</span>}</div>
      <Button type="button" onClick={dismiss} size="icon" aria-label="Close class details" className="calendar-class-dismiss" disabled={busy} autoFocus><TimetableIcon name="close" /></Button>
      <h2 id={titleId}>{details.topic}</h2>
      <p className="calendar-class-module"><span className="sr-only">Module: </span><span className="calendar-class-module-code">{details.moduleCode}</span>{details.moduleName && <span>{details.moduleName}</span>}</p>
    </header>
    <div className="calendar-class-body">
      {showLocks && locked && <p className="calendar-class-lock-notice"><ClassLockBadge classItem={details} /><span>This class has started and cannot be edited, rescheduled, or deleted.</span></p>}
      <div className="calendar-class-schedule">
        <div><TimetableIcon name="calendar" /><time dateTime={details.date}>{formatClassDate(details.date, true)}</time></div>
        <div><TimetableIcon name="clock" /><span className="calendar-class-time"><time dateTime={`${details.date}T${details.start}`}>{details.start}</time><span aria-label="to">–</span><time dateTime={`${details.date}T${details.end}`}>{details.end}</time></span>{durationLabel && <span className="calendar-class-duration">{durationLabel}</span>}</div>
      </div>
      <dl className="calendar-class-details">
        <DetailRow label="Batch" icon="batch" paired>{details.batch}</DetailRow>
        <DetailRow label="Group" icon="grid" paired>{details.group}</DetailRow>
        <DetailRow label="Venue" icon="location">{details.venue}</DetailRow>
        {lecturers.length > 0 && <DetailRow label={lecturers.length === 1 ? 'Lecturer' : 'Lecturers'} icon="staff"><ul className="calendar-class-lecturers">{lecturers.map((name, index) => <li key={`${name}-${index}`}>{name}</li>)}</ul></DetailRow>}
      </dl>
    </div>
    <footer className="calendar-class-footer">
      {canManage ? <div className="calendar-class-actions">
        {onDelete && <Button type="button" size="compact" variant="danger" onClick={() => runAction(onDelete)} disabled={busy}>Delete class</Button>}
        {onPostpone && !['draft', 'conducted', 'cancelled', 'postponed'].includes(details.status) && <Button type="button" size="compact" onClick={() => runAction(onPostpone)} disabled={busy}>Postpone class</Button>}
        {onEdit && <Button type="button" size="compact" variant="primary" onClick={() => runAction(onEdit)} disabled={busy}>Edit class</Button>}
      </div> : <span className="calendar-class-hint"><kbd>Esc</kbd> to dismiss</span>}
      <Button type="button" onClick={dismiss} size="compact" variant={canManage ? 'secondary' : 'primary'} disabled={busy}>Close</Button>
    </footer>
  </dialog>
}
