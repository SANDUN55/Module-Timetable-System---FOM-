import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import Select from '../../components/ui/Select'
import StaffSelect from '../../components/StaffSelect'
import api from '../../api/axios'
import { apiErrorMessage } from '../../utils/apiErrors'
import { label, staffName } from './utils'

export function PageHeading({ title, description, children }) {
  return <header className="programme-page-heading"><div><p className="programme-eyebrow">OTHER DEGREE PROGRAMMES</p><h1>{title}</h1><p>{description}</p></div>{children && <div className="programme-heading-actions">{children}</div>}</header>
}
export function Notice({ children, type = 'error' }) {
  return children ? <div className={`programme-notice programme-notice-${type}`} role={type === 'error' ? 'alert' : 'status'}>{children}</div> : null
}
export function Status({ value }) { return <span className={`programme-status programme-status-${value}`}>{label(value)}</span> }
export function Field({ label: text, children, hint, className = '' }) {
  return <div className={`programme-field ${className}`}><label>{text}{children}</label>{hint && <p>{hint}</p>}</div>
}
export function Choice({ label: text, value, onChange, options, empty = 'All', ...props }) {
  return <Field label={text}><Select aria-label={text} value={value} onChange={(event) => onChange(event.target.value)} {...props}>
    <option value="">{empty}</option>{options.map((option) => <option key={option.value ?? option.id} value={option.value ?? option.id} disabled={option.disabled}>{option.label ?? option.name}</option>)}
  </Select></Field>
}
export function Pager({ pagination, onPage, page }) {
  if (!pagination) return null
  const current = pagination.current_page ?? page ?? 1
  return <footer className="programme-pagination"><span>{pagination.total} records · Page {current} of {pagination.last_page || 1}</span><div><Button type="button" size="compact" disabled={current <= 1} onClick={() => onPage(current - 1)}>Previous</Button><Button type="button" size="compact" disabled={current >= pagination.last_page} onClick={() => onPage(current + 1)}>Next</Button></div></footer>
}
export function ProgrammeModal({ title, children, busy = false, onClose }) {
  const content = useRef(null), returnFocus = useRef(null)
  useEffect(() => {
    returnFocus.current = document.activeElement
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    content.current?.querySelector('input, textarea, button')?.focus()
    return () => { document.body.style.overflow = previous; returnFocus.current?.focus() }
  }, [])
  const keyDown = (event) => {
    if (event.key === 'Escape' && !busy) { event.preventDefault(); onClose() }
    if (event.key === 'Tab') {
      const fields = [...content.current.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex="0"]')].filter((item) => item.getClientRects().length && item.getAttribute('aria-hidden') !== 'true')
      const first = fields[0], last = fields.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
  }
  return createPortal(<div className="programme-modal-backdrop other-programmes" onKeyDown={keyDown} onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <section ref={content} className="programme-modal" role="dialog" aria-modal="true" aria-labelledby="programme-modal-title"><header><h2 id="programme-modal-title">{title}</h2><Button type="button" size="icon" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</Button></header>{children}</section>
  </div>, document.body)
}
export function ActionDialog({ record, action, onClose, onDone }) {
  const [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const needsReason = ['reject', 'correct', 'cancel', 'return-to-draft'].includes(action)
  const actionText = { cancel: 'Cancel session', delete: 'Delete draft', correct: 'Start correction', reject: 'Reject record', submit: 'Submit record' }[action] || label(action)
  const submit = async (event) => {
    event.preventDefault(); if (pending.current) return
    pending.current = true; setBusy(true); setError('')
    try {
      const body = { revision: record.revision, reason }
      if (action === 'delete') await api.delete(`/external-teaching-sessions/${record.id}`, { data: body })
      else await api.post(`/external-teaching-sessions/${record.id}/${action}`, body)
      onDone()
    } catch (failure) { setError(apiErrorMessage(failure, 'Could not update the teaching record.')) }
    finally { pending.current = false; setBusy(false) }
  }
  return <ProgrammeModal title={`${label(action)} teaching record`} busy={busy} onClose={onClose}><form onSubmit={submit} className="programme-modal-form">
    <p>{record.topic || record.module?.module_name} · {record.teaching_date}</p>
    {action === 'verify' && <Notice type="info">Confirm that you conducted your own credited teaching. This does not verify another lecturer’s participation.</Notice>}
    {action === 'correct' && <Notice type="warning">The current approved values remain in the audit history. This record returns to draft and its hours are excluded until all lecturers verify it again and the coordinator approves it.</Notice>}
    {action === 'approve' && <Notice type="info">Approve the verified lecturer allocations for official teaching-hour reporting.</Notice>}
    <Notice>{error}</Notice>
    {needsReason && <Field label="Reason *"><textarea required maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} disabled={busy} rows={4} /></Field>}
    <footer><Button type="button" disabled={busy} onClick={onClose}>Back</Button><Button type="submit" variant={['cancel', 'delete', 'reject'].includes(action) ? 'danger' : 'primary'} disabled={busy || (needsReason && !reason.trim())}>{busy ? 'Saving…' : actionText}</Button></footer>
  </form></ProgrammeModal>
}
export function LecturerPicker({ onPick, selectedIds = [], disabled = false }) {
  const [search, setSearch] = useState(''), [page, setPage] = useState(1), [people, setPeople] = useState([])
  const [loading, setLoading] = useState(false), [more, setMore] = useState(false), [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setLoading(true); setError('')
      api.get('/staff-options', { params: { eligibility: 'lecturer', search, page }, signal: controller.signal }).then(({ data }) => {
        if (!controller.signal.aborted) { setPeople((current) => page === 1 ? data.data : [...current, ...data.data]); setMore(data.has_more) }
      }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure, 'Could not load lecturers.')) })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 200)
    return () => { clearTimeout(timer); controller.abort() }
  }, [search, page])
  return <div><StaffSelect staffList={people} value="" aria-label="Add lecturer" placeholder="Search and add a lecturer" disabled={disabled} remoteSearch loading={loading}
    onSearchChange={(value) => { setSearch(value); setPage(1) }} onLoadMore={more ? () => setPage((value) => value + 1) : undefined}
    isOptionDisabled={(person) => selectedIds.includes(Number(person.id))} onValueChange={(value) => { const person = people.find((p) => Number(p.id) === Number(value)); if (person) onPick(person) }} />
    <Notice>{error}</Notice></div>
}
export function LecturerFilter({ value, onChange, initial = [] }) {
  const [search, setSearch] = useState(''), [page, setPage] = useState(1), [people, setPeople] = useState(initial)
  const [selected, setSelected] = useState(null), [more, setMore] = useState(false), [loading, setLoading] = useState(false), [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setLoading(true)
      api.get('/other-programmes/options', { params: { staff_search: search, staff_page: page }, signal: controller.signal }).then(({ data }) => {
        if (!controller.signal.aborted) {
          setPeople((current) => page === 1 ? data.data.lecturers : [...current, ...data.data.lecturers])
          setMore(data.data.has_more_lecturers); setError('')
        }
      }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure, 'Could not load lecturer filter.')) })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 200)
    return () => { clearTimeout(timer); controller.abort() }
  }, [search, page])
  const choices = selected && !people.some((p) => p.id === selected.id) ? [selected, ...people] : people
  return <div><Field label="Lecturer"><Select aria-label="Lecturer" value={value} remoteSearch pageSize={25} loading={loading}
    onSearchChange={(query) => { setSearch(query); setPage(1) }} onLoadMore={more ? () => setPage((current) => current + 1) : undefined}
    onChange={(event) => { setSelected(choices.find((person) => Number(person.id) === Number(event.target.value)) || null); onChange(event.target.value) }}>
    <option value="">All lecturers</option>{choices.map((person) => <option key={person.id} value={person.id}>{staffName(person)}</option>)}
  </Select></Field><Notice>{error}</Notice></div>
}
export function SessionActions({ record, onAction, showView = true }) {
  const buttons = [['submit', 'Submit'], ['verify', 'Verify participation'], ['approve', 'Approve'], ['reject', 'Reject'], ['correct', 'Correct'], ['return_to_draft', 'Return to draft'], ['cancel', 'Cancel session'], ['delete', 'Delete draft']]
  return <div className="programme-row-actions">{showView && <Button as={Link} to={`/other-programmes/sessions/${record.id}`} size="compact">View</Button>}
    {record.actions?.edit && <Button as={Link} to={`/other-programmes/sessions/${record.id}/edit`} size="compact">Edit</Button>}
    {buttons.filter(([action]) => record.actions?.[action]).map(([action, text]) => <Button key={action} type="button" size="compact" variant={['approve', 'verify', 'submit'].includes(action) ? 'primary' : 'secondary'} onClick={() => onAction(record, action.replaceAll('_', '-'))}>{text}</Button>)}
  </div>
}
