import { withPhase } from '../utils/moduleLabel.js'
import { getStaffOptions } from '../api/staffOptions'
import './batch-modules/AssignRepresentatives.css'
import StaffSelect from '../components/StaffSelect'
import FilterPanel from '../components/ui/FilterPanel'
import Table from '../components/ui/Table'
import Pagination from '../components/ui/Pagination'
import usePagination from '../hooks/usePagination'
import EmptyState from '../components/ui/EmptyState'
import ErrorAlert from '../components/ui/ErrorAlert'
import useListFilters from '../hooks/useListFilters'
import FilterBar from '../components/ui/FilterBar'
import { LoadingPanel } from '../components/ui/Skeleton'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import { useFeedbackState } from '../utils/feedback'
import { useEffect, useRef, useState } from 'react'
import api from '../api/axios'
import Layout from '../components/Layout'

const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7A0019] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40'
const name = (staff) => [staff.title, staff.first_name, staff.last_name].filter(Boolean).join(' ')
const label = (item) => `${item.batch?.code || item.batch?.batch_number || item.batch_id} — ${withPhase(item.module?.name || item.module_id, item.module)}`

export default function TimetableManagers() {
  const [modules, setModules] = useState([])
  const [staff, setStaff] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useFeedbackState('error')
  const [, setMessage] = useFeedbackState('success')
  const [search, setSearch] = useState('')
  const { listFilters, matchesList, resetListFilters } = useListFilters(modules, 'assignments')
  const [staffLoading, setStaffLoading] = useState(false)
  const [staffError, setStaffError] = useFeedbackState('error')
  const [resultIds, setResultIds] = useState([])
  const [editing, setEditing] = useState(null)
  const [selected, setSelected] = useState([])
  const [saving, setSaving] = useState(false)
  const dialogRef = useRef(null)
  const savingRef = useRef(false)
  const dialogOpen = Boolean(editing)
  useEffect(() => { savingRef.current = saving }, [saving])
  useEffect(() => {
    if (!dialogOpen) return
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const elements = () => Array.from(dialogRef.current?.querySelectorAll('input:not(:disabled), button:not(:disabled)') || []).filter((element) => element.getClientRects().length)
    elements()[0]?.focus()
    const handleKey = (event) => {
      if (event.key === 'Escape' && !savingRef.current) { setEditing(null); setError('') }
      if (event.key !== 'Tab') return
      const list = elements()
      if (!list.length) { event.preventDefault(); return }
      if (event.shiftKey && document.activeElement === list[0]) { event.preventDefault(); list[list.length - 1].focus() }
      else if (!event.shiftKey && document.activeElement === list[list.length - 1]) { event.preventDefault(); list[0].focus() }
    }
    document.addEventListener('keydown', handleKey)
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', handleKey); previousFocus?.focus() }
  }, [dialogOpen, setError])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    api.get('/batch-modules', { params: { manager_assignments: true }, signal: controller.signal }).then((items) => {
      if (active) setModules(items.data.data || [])
    }).catch((err) => { if (active) setError(err.response?.data?.message || 'Could not load assignments.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false; controller.abort() }
  }, [setError])

  useEffect(() => {
    if (!dialogOpen) return
    let active = true
    const controller = new AbortController()
    const timer = setTimeout(() => {
      getStaffOptions('/staff-options', { params: { eligibility: 'manager', picker: true, include_department: true }, signal: controller.signal }).then((response) => {
        if (!active) return
        const people = response.data.data || []
        setStaff((current) => Array.from(new Map([...current, ...people].map((person) => [person.id, person])).values()))
        setResultIds(people.map((person) => person.id))
      }).catch((err) => { if (active) setStaffError(err.response?.data?.message || 'Could not load staff. Try another search.') })
        .finally(() => { if (active) setStaffLoading(false) })
    }, 0)
    return () => { active = false; clearTimeout(timer); controller.abort() }
  }, [dialogOpen, setStaffError])



  const save = async (event) => {
    event.preventDefault()
    if (saving) return
    if (!selected.length) { setError('Select at least one timetable manager.'); return }
    setSaving(true)
    setError('')
    try {
      const response = await api.post(`/batch-modules/${editing.id}/managers`, { manager_ids: selected })
      setModules((current) => current.map((item) => item.id === editing.id ? response.data.data : item))
      setMessage(response.data.message)
      setEditing(null)
    } catch (err) { setError(Object.values(err.response?.data?.errors || {}).flat().join(' ') || err.response?.data?.message || 'Could not save assignments.') }
    finally { setSaving(false) }
  }
  const visible = modules.filter((item) => matchesList(item) && `${label(item)} ${(item.timetable_managers || []).map(name).join(' ')}`.toLowerCase().includes(search.toLowerCase()))
  const selectedStaff = selected.map((id) => staff.find((person) => person.id === id) || editing?.timetable_managers?.find((person) => person.id === id)).filter(Boolean)
  const matchingStaff = resultIds.map((id) => staff.find((person) => person.id === id)).filter(Boolean).sort((a, b) =>
    (a.department?.name || 'Unassigned department').localeCompare(b.department?.name || 'Unassigned department')
    || name(a).localeCompare(name(b)))

  const pagination = usePagination(visible, JSON.stringify([search, ...listFilters.map((filter) => filter.value)]))
  return <Layout><div className="min-h-screen bg-gray-50 p-4 sm:p-6"><div className="mx-auto max-w-[1600px] space-y-6">
    <div><h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">Assign timetable managers</h1><p className="mt-1 text-sm text-gray-500">Add or remove up to two timetable managers for each batch module.</p></div>
    
    
    <><FilterPanel><FilterBar pageSize={pagination.controls.pageSize} onPageSizeChange={pagination.controls.onPageSizeChange} search={search} onSearchChange={setSearch} placeholder="Search batch, module, or manager" filters={listFilters} onReset={() => { setSearch(''); resetListFilters() }} /></FilterPanel><Card className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm"><div className="border-b border-slate-200 p-5"><h2 className="mb-3 font-semibold text-slate-800">Batch module assignments</h2></div>
    <div className="overflow-x-auto"><Table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-gray-50 text-xs uppercase tracking-wider text-gray-500"><tr>{['Batch module', 'Timetable managers', 'Actions'].map((heading) => <th key={heading} className={`px-5 py-3 ${heading === 'Actions' ? 'text-right' : ''}`}>{heading}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">
      {loading ? <tr><td colSpan={3} className="p-8 text-center"><LoadingPanel compact /></td></tr> : !visible.length ? <tr><td colSpan={3} className="p-8 text-center text-gray-500"><EmptyState>No batch modules found.</EmptyState></td></tr> : pagination.paginated.map((item) => <tr key={item.id} className="transition hover:bg-gray-50"><td className="px-5 py-4 font-medium">{label(item)}</td><td className="px-5 py-4"><div className="flex flex-wrap gap-2">{item.timetable_managers?.length ? item.timetable_managers.map((manager) => <span key={manager.id} className="rounded-lg bg-[#7A0019]/10 px-2.5 py-1 text-xs font-semibold text-[#7A0019]">{name(manager)}</span>) : <span className="text-gray-400">No managers assigned</span>}</div></td><td className="px-5 py-4 text-right"><Button type="button" onClick={() => { setStaffLoading(true); setStaffError(''); setResultIds([]); setEditing(item); setSelected((item.timetable_managers || []).map((manager) => manager.id)); setError(''); setMessage('') }} className={`${button} border border-gray-200 bg-white text-gray-600 hover:border-[#7A0019] hover:bg-[#7A0019]/5 hover:text-[#7A0019]`}>Manage managers</Button></td></tr>)}
    </tbody></Table>
            <Pagination {...pagination.controls} /></div></Card></>
    {editing && (
      <div className="representative-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !saving) { setEditing(null); setError('') } }}>
        <Card ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="manager-title" className="representative-dialog">
          <header className="representative-dialog-header">
            <h2 id="manager-title">Manage timetable managers</h2>
            <Button type="button" size="icon" disabled={saving} aria-label="Close manager dialog" onClick={() => { setEditing(null); setError('') }}>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </Button>
          </header>
          <form onSubmit={save}>
            <div className="representative-dialog-body">
              <div className="representative-field">
                <label>Batch module</label>
                <p className="text-sm text-slate-700">{label(editing)}</p>
              </div>
              <div className="representative-field">
                <div className="representative-field-label"><label htmlFor="manager-staff-select">Timetable managers</label><span aria-live="polite">{selected.length} of 2 selected</span></div>
                <StaffSelect id="manager-staff-select" aria-label="Timetable manager"
                  staffList={matchingStaff.filter((person) => !selected.includes(person.id))}
                  value="" placeholder={staffLoading ? 'Loading managers...' : selected.length >= 2 ? 'Both places are filled' : 'Select timetable manager'}
                  disabled={saving || staffLoading || selected.length >= 2}
                  onValueChange={(value) => { if (value) setSelected((current) => current.length < 2 && !current.includes(Number(value)) ? [...current, Number(value)] : current) }} />
                <p className="representative-help">Select at least one timetable manager (maximum two).</p>
                {staffError && <p role="alert" className="representative-dialog-error">{staffError}</p>}
              </div>
              {selectedStaff.length > 0 && <ul className="representative-selection" aria-label="Selected timetable managers">
                {selectedStaff.map((person) => <li key={person.id}>
                  <div><strong>{name(person)}</strong><span>{person.department?.name || 'Unassigned department'}</span></div>
                  <Button type="button" size="icon" disabled={saving} aria-label={'Remove ' + name(person)} onClick={() => setSelected((current) => current.filter((id) => id !== person.id))}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m6 6 12 12M18 6 6 18" /></svg>
                  </Button>
                </li>)}
              </ul>}
              <ErrorAlert message={error} />
            </div>
            <footer className="representative-dialog-footer">
              <Button type="button" size="compact" disabled={saving} onClick={() => { setEditing(null); setError('') }}>Cancel</Button>
              <Button type="submit" size="compact" variant="primary" disabled={saving || !selected.length}>{saving ? 'Saving...' : 'Save changes'}</Button>
            </footer>
          </form>
        </Card>
      </div>
    )}
  </div></div></Layout>
}
