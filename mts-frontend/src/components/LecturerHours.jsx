import { withPhase } from '../utils/moduleLabel.js'
﻿import { useEffect, useState } from 'react'
import api from '../api/axios'
import Button from './ui/Button'
import Select from './ui/Select'
import Table from './ui/Table'
import Pagination from './ui/Pagination'
import usePagination from '../hooks/usePagination'
import { LoadingPanel } from './ui/Skeleton'
import { NavGlyph } from './AppSidebar'
import './LecturerHours.css'

const hours = (minutes = 0) => `${Number((minutes / 60).toFixed(2))} h`
const states = [
  { key: 'held', label: 'Confirmed held', color: '#7a0019', icon: 'check' },
  { key: 'not_held', label: 'Not held', color: '#ce6872', icon: 'close' },
  { key: 'pending', label: 'Awaiting confirmation', color: '#d5a447', icon: 'clock' },
  { key: 'disputed', label: 'Disputed', color: '#9776bc', icon: 'users' },
  { key: 'upcoming', label: 'Upcoming', color: '#86a6bb', icon: 'calendar' },
]
const periods = [{ key: 'month', label: 'This month' }, { key: 'quarter', label: 'Last 3 months' }, { key: 'year', label: 'This year' }]
const total = (row) => states.reduce((sum, state) => sum + (Number(row[`${state.key}_minutes`]) || 0), 0)
const dateLabel = (value, options = { day: 'numeric', month: 'short', year: 'numeric' }) => value
  ? new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', options) : ''

function ReportIcon({ name }) {
  if (name === 'search') return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
  if (name === 'refresh') return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6.1 7a7 7 0 0 1 11.5-1L20 9M4 15l2.4 3A7 7 0 0 0 17.9 17" /></svg>
  return <NavGlyph name={name} />
}

function StatusBadge({ state }) {
  const status = states.find((item) => item.key === state)
  return <span className="hours-status" data-state={state}><i aria-hidden="true" />{status?.label || 'Unknown'}</span>
}

function StackedBar({ row, max }) {
  return <div className="hours-stacked-bar" role="img" aria-label={states.map((state) => `${state.label}: ${hours(row[`${state.key}_minutes`])}`).join(', ')}>
    {states.map((state) => <span key={state.key} style={{ width: `${max ? (row[`${state.key}_minutes`] || 0) / max * 100 : 0}%`, background: state.color }} />)}
  </div>
}

function Legend() {
  return <ul className="hours-chart-legend" aria-label="Chart legend">{states.map((state) => <li key={state.key}><i style={{ background: state.color }} aria-hidden="true" />{state.label}</li>)}</ul>
}

function EmptyReport({ title, children }) {
  return <div className="hours-empty"><span className="hours-empty-icon"><NavGlyph name="book" /></span><h3>{title}</h3><p>{children}</p></div>
}

function SessionCards({ sessions, self }) {
  return <ul className="hours-session-cards" aria-label="Teaching sessions">
    {sessions.map((session) => <li key={`${session.id}:${session.lecturer_id}`}>
      <div className="hours-session-card-meta"><div><time dateTime={session.date}>{dateLabel(session.date, { day: 'numeric', month: 'short' })}</time><span>{session.start_time} – {session.end_time}</span></div><strong>{hours(session.minutes)}</strong></div>
      <h3>{session.topic || session.module}</h3><p>Batch {session.batch} · {withPhase(session.module, session)}</p>
      <footer>{!self && <span>{session.lecturer}</span>}<StatusBadge state={session.state} /></footer>
    </li>)}
  </ul>
}

export default function LecturerHours({ self, refreshKey }) {
  const [period, setPeriod] = useState('month')
  const [lecturer, setLecturer] = useState('')
  const [search, setSearch] = useState('')
  const [sessionState, setSessionState] = useState('all')
  const [result, setResult] = useState({ key: '', filterKey: '', data: null, failed: false })
  const [retry, setRetry] = useState(0)
  const filterKey = `${period}:${lecturer}:${refreshKey}`
  const key = `${filterKey}:${retry}`
  const loading = result.key !== key
  const data = result.data
  const initialLoading = loading && (!data || result.filterKey !== filterKey)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/lecturer-hours', { params: { period, lecturer_id: lecturer || undefined }, signal: controller.signal, timeout: 15000 })
      .then((response) => { if (!controller.signal.aborted) setResult({ key, filterKey, data: response.data.data, failed: false }) })
      .catch(() => {
        if (!controller.signal.aborted) setResult((previous) => ({ key, filterKey,
          data: previous.filterKey === filterKey ? previous.data : null, failed: true }))
      })
    return () => controller.abort()
  }, [period, lecturer, key, filterKey])

  useEffect(() => {
    const refresh = () => { if (document.visibilityState !== 'hidden') setRetry((value) => value + 1) }
    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('attendance-updated', refresh)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('attendance-updated', refresh); window.removeEventListener('focus', refresh) }
  }, [])

  const sessions = data?.sessions || []
  const query = search.trim().toLowerCase()
  const filteredSessions = sessions.filter((session) => (sessionState === 'all' || session.state === sessionState)
    && (!query || [session.topic, session.module, session.phase?.name, session.lecturer, session.date, dateLabel(session.date), `Batch ${session.batch}`]
      .filter(Boolean).join(' ').toLowerCase().includes(query)))
  const pagination = usePagination(filteredSessions, `${filterKey}:${query}:${sessionState}`)
  const summary = data?.summary
  const elapsed = summary ? total(summary) - summary.upcoming_minutes : 0
  const percent = elapsed ? Math.round(summary.held_minutes / elapsed * 100) : 0
  const maxModule = Math.max(1, ...(data?.modules || []).map(total))
  const maxMonth = Math.max(60, ...(data?.months || []).map(total))
  const hasSessionFilters = Boolean(search || sessionState !== 'all')
  const resetSessionFilters = () => { setSearch(''); setSessionState('all') }
  const changePeriod = (value) => { if (value !== period) { setPeriod(value); setLecturer('') } }
  const range = data && result.filterKey === filterKey
    ? `${dateLabel(data.from, { day: 'numeric', month: 'short' })} – ${dateLabel(data.to)}`
    : loading ? 'Loading report dates…' : 'Report dates unavailable'

  return <section className="hours-report" aria-labelledby="teaching-hours-title">
    <header className="hours-page-heading">
      <div><p className="hours-eyebrow"><NavGlyph name="clock" />TEACHING INSIGHTS</p><h1 id="teaching-hours-title">{self ? 'My teaching hours' : 'Teaching hours'}</h1><p>MBBS and other programme teaching time, from scheduled classes to approved sessions.</p></div>
      <div className="hours-date-card"><span className="hours-date-icon"><NavGlyph name="calendar" /></span><div><span>REPORTING WINDOW</span><strong>{range}</strong><small>Sri Lanka time</small></div></div>
    </header>

    <div className="hours-toolbar">
      <div className="hours-period-control"><span id="hours-period-label" className="hours-control-label">Reporting period</span><div className="hours-period-options" role="group" aria-labelledby="hours-period-label">{periods.map((item) => <button key={item.key} type="button" aria-pressed={period === item.key} onClick={() => changePeriod(item.key)}>{item.label}</button>)}</div></div>
      <div className="hours-toolbar-actions">
        {!self && <div className="hours-lecturer-control"><label htmlFor="hours-lecturer" className="hours-control-label">Lecturer</label><Select id="hours-lecturer" aria-label="Lecturer" value={lecturer} onValueChange={setLecturer} searchPlaceholder="Find a lecturer…"><option value="">All lecturers</option>{data?.lecturer_options?.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</Select></div>}
        <Button type="button" className="hours-refresh" disabled={loading} onClick={() => setRetry((value) => value + 1)}><span className={loading ? 'hours-refreshing' : ''}><ReportIcon name="refresh" /></span>{loading ? 'Refreshing…' : 'Refresh'}</Button>
      </div>
    </div>

    {initialLoading ? <div className="hours-panel hours-loading"><LoadingPanel label="Loading teaching hours" /></div>
      : !data ? <div className="hours-panel hours-load-error" role="status"><span className="hours-empty-icon"><NavGlyph name="clock" /></span><h2>We couldn’t load your report</h2><p>Please try again to see teaching hours for this period.</p><Button variant="primary" onClick={() => setRetry((value) => value + 1)}>Try again</Button></div>
        : <div className="hours-report-content" aria-busy={loading}>
          {result.failed && <div className="hours-refresh-warning" role="status"><p>The report couldn’t refresh. Previously loaded figures are shown.</p><Button size="compact" onClick={() => setRetry((value) => value + 1)}>Try again</Button></div>}

          <div className="hours-metrics">{states.map((state) => <article key={state.key} className="hours-metric" data-state={state.key}>
            <div className="hours-metric-heading"><span>{state.label}</span><span className="hours-metric-icon"><NavGlyph name={state.icon} /></span></div>
            <strong>{hours(summary[`${state.key}_minutes`])}</strong><p>{summary[`${state.key}_classes`]} {self ? 'classes' : 'lecturer sessions'}<span>{state.key === 'held' ? 'Verified teaching time' : state.key === 'upcoming' ? 'Scheduled ahead' : state.key === 'pending' ? 'Confirmation needed' : state.key === 'disputed' ? 'Conflicting reports' : 'Reported as not held'}</span></p>
          </article>)}</div>

          {Object.keys(data.programme_totals || {}).length > 0 && <article className="hours-panel" aria-labelledby="hours-programmes-title">
            <header className="hours-panel-heading"><div><h2 id="hours-programmes-title">Hours by programme</h2><p>Confirmed MBBS teaching and approved allocations from other degree programmes.</p></div></header>
            <div className="hours-table-scroll"><Table className="hours-table"><thead><tr><th scope="col">Degree programme</th><th scope="col">Completed hours</th></tr></thead><tbody>{Object.entries(data.programme_totals).map(([programme, minutes]) => <tr key={programme}><th scope="row">{programme}</th><td>{hours(minutes)}</td></tr>)}</tbody><tfoot><tr><th scope="row">Total teaching hours</th><td>{hours(summary.held_minutes)}</td></tr></tfoot></Table></div>
          </article>}

          <div className="hours-overview-grid">
            <article className="hours-panel hours-delivery" aria-labelledby="hours-delivery-title">
              <header className="hours-panel-heading"><div><h2 id="hours-delivery-title">Delivery overview</h2><p>Confirmation status of elapsed teaching hours.</p></div><span className="hours-heading-icon"><NavGlyph name="check" /></span></header>
              <div className="hours-delivery-body"><div className="hours-delivery-ring"><svg viewBox="0 0 140 140" role="img" aria-label={`${percent}% of elapsed teaching hours confirmed held`}><circle cx="70" cy="70" r="57" fill="none" stroke="#f1edf0" strokeWidth="12" />{states.slice(0, 4).map((state, index) => {
                const size = elapsed ? summary[`${state.key}_minutes`] / elapsed * 100 : 0
                const offset = elapsed ? states.slice(0, index).reduce((sum, item) => sum + summary[`${item.key}_minutes`], 0) / elapsed * 100 : 0
                return size > 0 && <circle key={state.key} cx="70" cy="70" r="57" fill="none" stroke={state.color} strokeWidth="12" pathLength="100" strokeDasharray={`${size} ${100 - size}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />
              })}</svg><div aria-hidden="true"><strong>{percent}%</strong><span>confirmed</span></div></div><dl className="hours-delivery-legend">{states.slice(0, 4).map((state) => <div key={state.key}><dt><i style={{ background: state.color }} aria-hidden="true" />{state.label}</dt><dd>{hours(summary[`${state.key}_minutes`])}</dd></div>)}</dl></div>
              <div className="hours-delivery-note"><NavGlyph name="clock" /><p><strong>{hours(summary.held_minutes)}</strong> confirmed out of <strong>{hours(elapsed)}</strong> elapsed. Upcoming hours are excluded.</p></div>
            </article>

            <article className="hours-panel hours-modules" aria-labelledby="hours-modules-title">
              <header className="hours-panel-heading"><div><h2 id="hours-modules-title">Hours by module</h2><p>Teaching time across {self ? 'your ' : ''}batch modules.</p></div><span className="hours-count">{data.modules.length} modules</span></header>
              {data.modules.length ? <><div className="hours-module-list">{data.modules.map((module) => <div key={module.id} className="hours-module-row"><div className="hours-module-label"><span className="hours-module-icon"><NavGlyph name="book" /></span><div><strong title={withPhase(module.name, module)}>{withPhase(module.code || module.name, module)}</strong><span>Batch {module.batch}{module.code ? ` · ${module.name}` : ''}</span></div><p><strong>{hours(module.held_minutes)}</strong><span> / {hours(total(module))} total</span></p></div><StackedBar row={module} max={maxModule} /></div>)}</div><Legend /></>
                : <EmptyReport title="No teaching sessions yet">Module hours will appear when classes are scheduled in this period.</EmptyReport>}
            </article>
          </div>

          {data.months.length > 1 && <article className="hours-panel hours-monthly" aria-labelledby="hours-monthly-title"><header className="hours-panel-heading"><div><h2 id="hours-monthly-title">Monthly teaching hours</h2><p>Compare delivery and confirmations over time.</p></div><span className="hours-total-chip"><strong>{hours(summary.held_minutes)}</strong> confirmed</span></header><div className="hours-month-chart" role="img" aria-label={data.months.map((month) => `${month.label}: ${states.map((state) => `${state.label} ${hours(month[`${state.key}_minutes`])}`).join(', ')}`).join('; ')}><div className="hours-month-scale" aria-hidden="true"><span>{hours(maxMonth)}</span><span>{hours(maxMonth / 2)}</span><span>0 h</span></div><div className="hours-month-scroll"><div className="hours-month-plot" aria-hidden="true">{data.months.map((month) => <div key={month.month} className="hours-month-column"><div className="hours-month-track">{states.map((state) => <span key={state.key} style={{ height: `${month[`${state.key}_minutes`] / maxMonth * 100}%`, background: state.color }} />)}</div><span>{month.label}</span></div>)}</div></div></div><Legend /></article>}

          {!self && data.lecturers.length > 0 && <article className="hours-panel hours-lecturers" aria-labelledby="hours-lecturers-title"><header className="hours-panel-heading"><div><h2 id="hours-lecturers-title">Lecturer summary</h2><p>Select a lecturer to explore their teaching report.</p></div><span className="hours-heading-icon"><NavGlyph name="users" /></span></header><div className="hours-table-scroll" tabIndex={0} role="region" aria-label="Lecturer summary table"><Table className="hours-table"><thead><tr><th scope="col">Lecturer</th>{states.map((state) => <th key={state.key} scope="col" className="hours-number">{state.label}</th>)}</tr></thead><tbody>{data.lecturers.map((person) => <tr key={person.id}><td><button className="hours-person-link" type="button" onClick={() => setLecturer(String(person.id))}><span className="hours-person-avatar" aria-hidden="true">{person.name.split(/\s+/).filter(Boolean).slice(-2).map((part) => part[0]).join('')}</span><span>{person.name}</span><span className="hours-person-arrow" aria-hidden="true">↗</span></button></td>{states.map((state) => <td key={state.key} className="hours-number" data-state={state.key}>{hours(person[`${state.key}_minutes`])}</td>)}</tr>)}</tbody></Table></div></article>}

          <article className="hours-panel hours-sessions" aria-labelledby="hours-sessions-title"><header className="hours-panel-heading"><div><h2 id="hours-sessions-title">Session breakdown <span className="hours-count">{data.session_count}</span></h2><p>{self ? 'Your classes, durations and confirmation status.' : 'Explore individual classes and lecturer sessions.'}</p></div><span className="hours-heading-icon"><NavGlyph name="calendar" /></span></header>
            <div className="hours-session-controls"><label className="hours-session-search"><ReportIcon name="search" /><span className="sr-only">Search sessions</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={self ? 'Search topic, module, batch or date…' : 'Search topic, module, lecturer or date…'} />{search && <button type="button" onClick={() => setSearch('')} aria-label="Clear session search"><NavGlyph name="close" /></button>}</label><div className="hours-status-control"><Select aria-label="Session confirmation status" value={sessionState} onValueChange={setSessionState} searchable={false}><option value="all">All statuses</option>{states.map((state) => <option key={state.key} value={state.key}>{state.label}</option>)}</Select></div>{hasSessionFilters && <button type="button" className="hours-clear-filters" onClick={resetSessionFilters}>Clear filters</button>}</div>
            {data.session_count > sessions.length && <p className="hours-session-limit">Search and filters apply to the latest {sessions.length} lecturer sessions. Summary totals include the full selected period.</p>}
            {filteredSessions.length ? <><div className="hours-table-scroll hours-session-table-scroll" tabIndex={0} role="region" aria-label="Session breakdown table"><Table className="hours-table hours-session-table"><thead><tr>{['Date & time', 'Class / module', ...(!self ? ['Lecturer'] : []), 'Duration', 'Confirmation'].map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead><tbody>{pagination.paginated.map((session) => <tr key={`${session.id}:${session.lecturer_id}`}><td><strong className="hours-cell-title hours-nowrap">{dateLabel(session.date, { day: 'numeric', month: 'short' })}</strong><span className="hours-cell-detail hours-nowrap">{session.start_time} – {session.end_time}</span></td><td><strong className="hours-cell-title">{session.topic || session.module}</strong><span className="hours-cell-detail">Batch {session.batch} · {withPhase(session.module, session)}</span></td>{!self && <td className="hours-session-lecturer">{session.lecturer}</td>}<td className="hours-duration">{hours(session.minutes)}</td><td><StatusBadge state={session.state} /></td></tr>)}</tbody></Table></div><SessionCards sessions={pagination.paginated} self={self} /><Pagination {...pagination.controls} /></>
              : <><EmptyReport title={hasSessionFilters ? 'No matching sessions' : 'No sessions in this period'}>{hasSessionFilters ? 'Try another search or status to find the sessions you need.' : 'Choose another reporting period to explore your teaching history.'}</EmptyReport>{hasSessionFilters && <div className="hours-empty-action"><Button onClick={resetSessionFilters}>Clear filters</Button></div>}</>}
          </article>

          <footer className="hours-report-footer"><span><NavGlyph name="check" />Completed teaching hours include confirmed held classes and approved programme sessions.</span><p>MBBS classes use the full class duration for each assigned lecturer. Other programme sessions use each lecturer’s approved credited minutes. Conflicting representative reports remain disputed.</p></footer>
        </div>}
  </section>
}
