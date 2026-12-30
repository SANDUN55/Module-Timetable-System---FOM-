import { withPhase } from '../utils/moduleLabel.js'
import Select from '../components/ui/Select'
import { useEffect, useRef, useState } from 'react'
import api from '../api/axios'
import Layout from '../components/Layout'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import Table from '../components/ui/Table'
import FilterBar from '../components/ui/FilterBar'
import FilterPanel from '../components/ui/FilterPanel'
import Pagination from '../components/ui/Pagination'
import EmptyState from '../components/ui/EmptyState'
import { LoadingPanel } from '../components/ui/Skeleton'
import useClassFilters from '../hooks/useClassFilters'
import usePagination from '../hooks/usePagination'
import { useFeedbackState } from '../utils/feedback'
import { timetableClassDate } from '../utils/publicClassSchedule'

export default function RepresentativeClasses() {
  const [classes, setClasses] = useState([])
  const [loading, setLoading] = useState(true)
  const [, setError] = useFeedbackState('error')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [reportFilter, setReportFilter] = useState('all')
  const { dropdownFilters, matchesDropdowns, resetDropdowns } = useClassFilters(classes, status, setStatus)
  const [editing, setEditing] = useState(null)
  const [result, setResult] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const dialogRef = useRef(null)
  const savingRef = useRef(false)
  useEffect(() => { savingRef.current = saving }, [saving])
  useEffect(() => {
    if (!editing) return undefined
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusable = () => Array.from(dialogRef.current?.querySelectorAll('button:not(:disabled), select:not(:disabled), textarea:not(:disabled)') || [])
    dialogRef.current?.querySelector('select')?.focus()
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !savingRef.current) setEditing(null)
      if (event.key !== 'Tab') return
      const elements = focusable()
      const first = elements[0]
      const last = elements[elements.length - 1]
      if (!first) { event.preventDefault(); return }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      previousFocus?.focus()
    }
  }, [editing])
  useEffect(() => {
    const controller = new AbortController()
    api.get('/classes', { signal: controller.signal }).then((response) => setClasses(response.data.data || []))
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Could not load assigned classes.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [setError])
  const visible = classes.filter((item) => matchesDropdowns(item)
    && [item.topic, item.venue, item.batch_module?.module?.name, item.batch_module?.module?.code, item.batch_module?.module?.phase?.name].join(' ').toLowerCase().includes(search.trim().toLowerCase())
    && (reportFilter === 'all' || (reportFilter === 'pending' ? item.can_report_attendance && !item.attendance_report : reportFilter === 'reported' ? item.attendance_report : !item.attendance_report && !item.can_report_attendance)))
  const pagination = usePagination(visible, JSON.stringify([search, reportFilter, ...dropdownFilters.map((filter) => filter.value)]))
  const openReport = (item) => { setEditing(item); setResult(''); setNote('') }
  const submit = async (event) => {
    event.preventDefault()
    if (!result || saving || !window.confirm(`Confirm that ?${editing.topic || 'Class'}? on ${timetableClassDate(editing.class_date)} was ${result === 'true' ? 'held' : 'not held'}?\n\nYou cannot change your response or note after submitting.`)) return
    setSaving(true)
    try {
      const response = await api.post(`/classes/${editing.id}/attendance`, { was_held: result === 'true', note: note.trim() || null })
      window.dispatchEvent(new Event('attendance-updated'))
      setClasses((current) => current.map((item) => item.id === editing.id ? { ...item, can_report_attendance: false, attendance_report: response.data.data } : item))
      setEditing(null)
    } catch (err) { setError(Object.values(err.response?.data?.errors || {}).flat().join(' ') || err.response?.data?.message || 'Could not save confirmation.') }
    finally { setSaving(false) }
  }
  return <Layout><div className="space-y-6"><div><h1 className="text-2xl font-bold">My assigned classes</h1><p className="mt-2 text-sm text-slate-500">Confirm whether a published class was held after its scheduled finish time. Lecture hours count once two representatives confirm the class was held.</p></div>
    <FilterPanel><FilterBar search={search} onSearchChange={setSearch} placeholder="Search class, module, or venue..." filters={[...dropdownFilters, { label: 'Confirmation', value: reportFilter, onChange: setReportFilter, options: [{ value: 'all', label: 'All confirmations' }, { value: 'pending', label: 'Needs confirmation' }, { value: 'reported', label: 'Confirmed' }, { value: 'upcoming', label: 'Not finished' }] }]} pageSize={pagination.controls.pageSize} onPageSizeChange={pagination.controls.onPageSizeChange} onReset={() => { setSearch(''); setReportFilter('all'); resetDropdowns() }} /></FilterPanel>
    <Card className="overflow-hidden"><div className="border-b border-slate-200 px-5 py-4"><h2 className="font-semibold">Class confirmations</h2><p className="mt-1 text-xs text-slate-500">Only classes in batch modules assigned to your representative record appear here.</p></div>{loading ? <LoadingPanel /> : !visible.length ? <EmptyState title="No assigned classes found" description="Try another filter, or ask an administrator to check your batch-module assignment." /> : <div className="overflow-x-auto"><Table className="min-w-[800px]"><thead><tr><th>Class / module</th><th>Schedule</th><th>Venue</th><th>Confirmation</th><th className="text-right">Action</th></tr></thead><tbody>{pagination.paginated.map((item) => <tr key={item.id}><td><p className="font-semibold">{item.topic || 'Untitled class'}</p><p className="mt-1 text-xs text-slate-500">Batch {item.batch_module?.batch?.batch_number} · {withPhase(item.batch_module?.module?.code, item.batch_module?.module)}</p></td><td><p>{timetableClassDate(item.class_date)}</p><p className="mt-1 text-xs text-slate-500">{String(item.start_time).slice(0, 5)}–{String(item.end_time).slice(0, 5)}</p></td><td>{item.venue || 'To be announced'}</td><td>{item.attendance_report ? <span className={`rounded-full px-3 py-1 text-xs font-semibold ${item.attendance_report.was_held ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{item.attendance_report.was_held ? 'Held' : 'Not held'}</span> : <span className="text-sm text-slate-500">{item.can_report_attendance ? 'Awaiting confirmation' : 'Available after class finishes'}</span>}</td><td className="text-right">{item.attendance_report ? <span className="text-sm text-slate-500">Submitted</span> : <Button type="button" disabled={!item.can_report_attendance} onClick={() => openReport(item)} variant="primary">Confirm class</Button>}</td></tr>)}</tbody></Table></div>}<Pagination {...pagination.controls} /></Card>
    {editing && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onClick={(event) => { if (event.target === event.currentTarget && !saving) setEditing(null) }}><Card ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="attendance-title" aria-describedby="attendance-description" className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto"><form onSubmit={submit}><div className="space-y-4 p-6"><h2 id="attendance-title" className="text-lg font-bold">Was this class held?</h2><p id="attendance-description" className="text-sm text-slate-500">{editing.topic || 'Class'} · {timetableClassDate(editing.class_date)}</p><label className="block text-sm font-medium">Outcome<Select required value={result} disabled={saving} onChange={(event) => setResult(event.target.value)} className="mt-2 block h-11 w-full rounded-lg border border-slate-200 px-3"><option value="">Select an outcome</option><option value="true">The class was held</option><option value="false">The class was not held</option></Select></label><label className="block text-sm font-medium">Note (optional)<textarea value={note} disabled={saving} maxLength={1000} onChange={(event) => setNote(event.target.value)} rows={3} className="mt-2 block w-full rounded-lg border border-slate-200 p-3" /></label></div><div className="flex justify-end gap-3 border-t border-slate-200 bg-slate-50 p-4"><Button type="button" disabled={saving} onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" variant="primary" disabled={saving || !result}>{saving ? 'Saving...' : 'Save confirmation'}</Button></div></form></Card></div>}
  </div></Layout>
}
