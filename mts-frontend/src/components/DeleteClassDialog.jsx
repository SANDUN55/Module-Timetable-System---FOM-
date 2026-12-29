import { withPhase } from '../utils/moduleLabel.js'
import { useEffect, useId, useRef } from 'react'
import Button from './ui/Button'
import TimetableIcon from './ui/TimetableIcon'
import { batchLabel, classTime, formatClassDate } from '../utils/timetable'
import { timetableClassDate } from '../utils/publicClassSchedule'
import './DeleteClassDialog.css'

export default function DeleteClassDialog({ classItem, onCancel, onConfirm, busy = false, error = '' }) {
  const dialogRef = useRef(null)
  const titleId = useId()
  const descriptionId = useId()
  const module = classItem.batch_module?.module || classItem.module
  const date = timetableClassDate(classItem.class_date)
  const start = classTime(classItem.start_time)
  const end = classTime(classItem.end_time)

  useEffect(() => {
    const dialog = dialogRef.current
    const trigger = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    return () => {
      dialog.close()
      document.body.style.overflow = overflow
      const target = trigger?.isConnected ? trigger : document.querySelector('[data-published-classes-title]')
      target?.focus({ preventScroll: true })
    }
  }, [])

  const dismiss = () => { if (!busy) onCancel() }

  return <dialog ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} aria-busy={busy}
    className="delete-class-dialog" onCancel={(event) => { event.preventDefault(); dismiss() }} onClick={(event) => {
      if (event.target !== event.currentTarget) return
      const bounds = event.currentTarget.getBoundingClientRect()
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dismiss()
    }}>
    <header className="delete-class-header">
      <span className="delete-class-icon"><TimetableIcon name="trash" /></span>
      <div><h2 id={titleId}>Delete published class?</h2><p id={descriptionId}>This class will be removed from the published timetable.</p></div>
      <Button type="button" size="icon" className="delete-class-dismiss" aria-label="Close delete confirmation" onClick={dismiss} disabled={busy}><TimetableIcon name="close" /></Button>
    </header>
    <div className="delete-class-body">
      <div className="delete-class-summary">
        <p className="delete-class-module">{[withPhase(module?.code || classItem.module_code, module), batchLabel(classItem.batch_module?.batch), classItem.group_name].filter(Boolean).join(' · ')}</p>
        <p className="delete-class-topic">{classItem.topic || 'Untitled class'}</p>
        <div className="delete-class-schedule">
          <span><TimetableIcon name="calendar" />{formatClassDate(date, true)}</span>
          {start && end && <span><TimetableIcon name="clock" />{start} – {end}</span>}
        </div>
      </div>
      <p className="delete-class-warning">This action cannot be undone.</p>
      {error && <p role="alert" className="delete-class-error">{error}</p>}
    </div>
    <footer className="delete-class-footer">
      <Button type="button" onClick={dismiss} disabled={busy} autoFocus>Cancel</Button>
      <Button type="button" variant="danger" className="delete-class-confirm" onClick={onConfirm} disabled={busy}>{busy ? 'Deleting…' : 'Delete class'}</Button>
    </footer>
  </dialog>
}
