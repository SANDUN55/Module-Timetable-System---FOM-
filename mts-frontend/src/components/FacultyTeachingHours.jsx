import { moduleLabel, withPhase } from '../utils/moduleLabel.js'
import { useEffect, useState } from 'react'
import api from '../api/axios'
import useAuth from '../hooks/useAuth'
import Button from './ui/Button'
import Select from './ui/Select'
import Table from './ui/Table'
import Pagination from './ui/Pagination'
import { LoadingPanel } from './ui/Skeleton'
import { apiErrorMessage } from '../utils/apiErrors'
import { emptyHoursFilters, teachingHoursParams, teachingHoursExportParams, teachingHours } from '../utils/teachingHours'
import './FacultyTeachingHours.css'

const selectors = [['lecturer_id','Lecturer','lecturers'],['department_id','Department','departments'],['batch_id','Batch','batches'],['phase_id','Phase','phases'],['strand_id','Strand','strands'],['module_id','Module','modules'],['academic_year','Academic year','academic_years'],['programme','Programme','programmes']]
const optionValue = (item) => typeof item === 'object' ? item.id ?? item.value ?? item.name : item
const optionLabel = (item) => typeof item === 'object' ? item.name || item.label || (item.batch_number != null ? 'Batch ' + item.batch_number : item.code) : item

export default function FacultyTeachingHours({ compact = false, refreshKey = 0 }) {
  const { hasPermission } = useAuth()
  const [filters, setFilters] = useState({ ...emptyHoursFilters })
  const [options, setOptions] = useState({})
  const [optionsError, setOptionsError] = useState('')
  const [optionsRetry, setOptionsRetry] = useState(0)
  const [result, setResult] = useState({ key: '', data: null, error: '' })
  const [page, setPage] = useState(1)
  const [sessionPage, setSessionPage] = useState(1)
  const [sort, setSort] = useState('name')
  const [direction, setDirection] = useState('asc')
  const [retry, setRetry] = useState(0)
  const [exporting, setExporting] = useState('')
  const [exportError, setExportError] = useState('')
  const key = JSON.stringify([filters,page,sessionPage,sort,direction,retry,refreshKey])
  const loading = result.key !== key
  const data = result.key === key ? result.data : null
  useEffect(() => {
    const controller = new AbortController()
    api.get('/lecturer-hours/options', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) { setOptions(data.data || {}); setOptionsError('') } })
      .catch((error) => { if (!controller.signal.aborted) setOptionsError(apiErrorMessage(error, 'Could not load reporting filters.')) })
    return () => controller.abort()
  }, [refreshKey, optionsRetry, retry])
  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      api.get('/lecturer-hours', { params: teachingHoursParams(filters, { view: 'faculty', sort, direction, page, session_page: sessionPage, per_page: compact ? 5 : 20 }), signal: controller.signal, timeout: 30000 })
        .then(({ data }) => { if (!controller.signal.aborted) setResult({ key, data: data.data, error: '' }) })
        .catch((error) => { if (!controller.signal.aborted) setResult({ key, data: null, error: apiErrorMessage(error, 'Could not load teaching hours.') }) })
    }, filters.search ? 250 : 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [key, filters, page, sessionPage, sort, direction, compact])
  const update = (name, value) => { setFilters((current) => ({ ...current, [name]: value })); setPage(1); setSessionPage(1); setExportError('') }
  const sortBy = (field) => { setDirection(field === sort && direction === 'asc' ? 'desc' : 'asc'); setSort(field); setPage(1) }
  const exportReport = async (format, report) => {
    if (exporting) return
    setExportError(''); setExporting(format + report)
    try {
      const params = teachingHoursExportParams(filters, format, report)
      const response = await api.get('/lecturer-hours/export', { params, responseType: 'blob', timeout: 120000 })
      const url = URL.createObjectURL(response.data)
      const link = document.createElement('a'); link.href = url; link.download = 'teaching-hours-' + report + '.' + format; document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      let message = error.message || 'Could not export report.'
      if (error.response?.data instanceof Blob) { try { const body = JSON.parse(await error.response.data.text()); message = Object.values(body.errors || {}).flat().join(' ') || body.message || message } catch { /* Use the request error if the response is not JSON. */ } }
      else message = apiErrorMessage(error, message)
      setExportError(message)
    } finally { setExporting('') }
  }
  const summary = data?.summary || {}
  const lecturers = data?.lecturers || []
  const pagination = data?.pagination || {}
  return <section className="faculty-hours" aria-labelledby="faculty-hours-title">
    <header className="faculty-hours-header"><div><p className="faculty-hours-eyebrow">FACULTY OVERSIGHT</p>{compact ? <h2 id="faculty-hours-title">Teaching hours overview</h2> : <h1 id="faculty-hours-title">Lecturer teaching hours</h1>}<p>Completed teaching activities and faculty reports.</p></div><Button type="button" disabled={loading} onClick={() => setRetry((n) => n + 1)}>{loading ? 'Refreshing...' : 'Refresh'}</Button></header>
    {optionsError && <div role="alert" className="faculty-hours-error">{optionsError}<Button type="button" onClick={() => setOptionsRetry((n) => n + 1)}>Retry reporting filters</Button></div>}
    <form className="faculty-hours-filters" onSubmit={(event) => event.preventDefault()}><label>Reporting period<Select value={filters.period} onValueChange={(value) => { update('period',value); update('from',''); update('to','') }} searchable={false}><option value="month">This month</option><option value="quarter">Last 3 months</option><option value="year">This year</option></Select></label>
      {selectors.map(([name,label,source]) => <label key={name}>{label}<Select aria-label={label} value={filters[name]} onValueChange={(value) => update(name,value)}><option value="">All {label === 'Academic year' ? 'academic years' : label.toLowerCase() + 's'}</option>{(options[source] || []).map((item) => <option key={optionValue(item)} value={optionValue(item)}>{source === 'modules' ? moduleLabel(item) : optionLabel(item)}</option>)}</Select></label>)}
      <label>From<input type="date" value={filters.from} onChange={(event) => update('from',event.target.value)} /></label><label>To<input type="date" min={filters.from || undefined} value={filters.to} onChange={(event) => update('to',event.target.value)} /></label><label className="faculty-hours-search">Search<input type="search" aria-label="Search lecturers or departments" value={filters.search} placeholder="Lecturer or department" onChange={(event) => update('search',event.target.value)} /></label><Button type="button" onClick={() => { setFilters({...emptyHoursFilters}); setPage(1); setSessionPage(1) }}>Reset filters</Button></form>
    {result.key === key && result.error ? <div role="alert" className="faculty-hours-error">{result.error}<Button onClick={() => setRetry((n) => n + 1)}>Try again</Button></div> : loading ? <LoadingPanel label="Loading faculty teaching hours" /> : data && <>
      <p className="faculty-hours-period">{data.faculty_name || 'Faculty of Medicine'} | {data.from} | {data.to} | Sri Lanka time</p>
      <div className="faculty-hours-metrics">{[['Total lecturers',data.total_lecturers ?? lecturers.length],['Completed teaching hours',teachingHours(summary.held_minutes) + ' h'],['Completed classes',data.completed_classes ?? summary.held_classes ?? 0],['Hours for selected period',teachingHours(data.selected_period_minutes ?? summary.held_minutes) + ' h']].map(([label,value]) => <article key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
      <section className="faculty-hours-panel" aria-labelledby="faculty-hours-lecturers"><header><h2 id="faculty-hours-lecturers">Lecturer hours</h2><p>Select a lecturer to view their completed sessions.</p></header><Table className="faculty-hours-table"><thead><tr>{[['name','Lecturer'],['department','Department'],['held_classes','Classes conducted'],['held_minutes','Total hours']].map(([field,label]) => <th key={field} aria-sort={sort === field ? direction === 'asc' ? 'ascending' : 'descending' : 'none'}><button type="button" onClick={() => sortBy(field)}>{label}{sort === field ? direction === 'asc' ? ' (asc)' : ' (desc)' : ''}</button></th>)}</tr></thead><tbody>{lecturers.length ? lecturers.map((person) => <tr key={person.id}><td><button className="faculty-hours-person" type="button" onClick={() => update('lecturer_id',String(person.id))}>{person.name}</button></td><td>{typeof person.department === 'object' ? person.department?.name : person.department || 'Unassigned'}</td><td>{person.held_classes || 0}</td><td>{teachingHours(person.held_minutes)} h</td></tr>) : <tr><td colSpan={4} className="faculty-hours-empty">No completed teaching activities match these filters.</td></tr>}</tbody></Table><Pagination total={pagination.total ?? lecturers.length} page={pagination.current_page ?? page} pageSize={pagination.per_page ?? (compact ? 5 : 20)} onPageChange={setPage} /></section>
      {filters.lecturer_id && <section className="faculty-hours-panel"><header><h2>Individual lecturer details</h2><p>Completed sessions matching the current filters.</p></header><Table className="faculty-hours-table"><thead><tr>{['Date','Topic / module','Department','Batch / programme','Time','Duration'].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{(data.sessions || []).length ? data.sessions.map((session) => <tr key={(session.source || 'timetable') + ':' + session.id + ':' + session.lecturer_id}><td>{session.date}</td><td>{session.topic || session.module}<span className="block text-xs text-slate-500">{withPhase(session.module, session)}</span></td><td>{session.department || 'Unassigned'}</td><td>{session.batch != null ? 'Batch ' + session.batch : session.programme || 'Unassigned'}</td><td>{session.start_time} | {session.end_time}</td><td>{teachingHours(session.minutes)} h</td></tr>) : <tr><td colSpan={6} className="faculty-hours-empty">No completed sessions in this selection.</td></tr>}</tbody></Table><Pagination total={data.session_pagination?.total ?? data.session_count} page={data.session_pagination?.current_page ?? sessionPage} pageSize={data.session_pagination?.per_page ?? 100} onPageChange={setSessionPage} /></section>}
      {hasPermission('lecturer-hours.export') && <section className="faculty-hours-panel"><header><h2>Teaching hours reports</h2><p>Exports use the same filters and confirmed teaching calculations as this dashboard.</p></header><div className="faculty-hours-exports">{[['summary','Faculty summary'],['individual','Individual lecturer details']].map(([report,label]) => <div key={report}><strong>{label}</strong><div>{['pdf','xlsx'].map((format) => <Button type="button" key={format} disabled={Boolean(exporting) || (report === 'individual' && !filters.lecturer_id)} onClick={() => exportReport(format,report)}>{exporting === format + report ? 'Preparing...' : format.toUpperCase()}</Button>)}</div>{report === 'individual' && !filters.lecturer_id && <small>Select a lecturer to enable.</small>}</div>)}</div>{exportError && <p role="alert" className="faculty-hours-error">{exportError}</p>}</section>}
      <footer className="faculty-hours-note">Only confirmed held sessions count as completed teaching hours. Cancelled and postponed sessions are excluded. Each assigned lecturer receives the full session duration.</footer>
    </>}
  </section>
}
