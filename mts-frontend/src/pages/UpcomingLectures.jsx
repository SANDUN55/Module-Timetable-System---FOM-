import { withPhase } from '../utils/moduleLabel.js'
﻿import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import Button from '../components/ui/Button'
import Select from '../components/ui/Select'
import { LoadingPanel } from '../components/ui/Skeleton'
import { PublicLayout } from '../layouts/PublicLayout'
import PublicIcon from '../components/ui/TimetableIcon'
import { classTime, formatClassDate, lecturerNames } from '../utils/timetable'
import { classTiming, timetableDate } from '../utils/publicClassSchedule'
import { departmentColor, departmentStyle } from '../utils/departmentColors'
import './UpcomingLectures.css'

const batchName = (batch) => batch?.batch_number != null ? `Batch ${batch.batch_number}` : batch?.code || 'Batch'
const dateParts = (key) => { const d = new Date(`${key}T12:00:00`); return { day: d.getDate(), month: d.toLocaleDateString('en-GB', { month: 'short' }), weekday: d.toLocaleDateString('en-GB', { weekday: 'short' }) } }
function LectureCard({ item, now, index }) {
  const module = item.batch_module
  const color = departmentColor(module)
  const live = item.timing.start <= now
  const lecturers = lecturerNames(item.staff)
  return <Link to={`/public/calendar?batch_module_id=${module.id}`} state={{ title: module.module?.name, subtitle: `${withPhase(batchName(module.batch), module.module)} · ${module.module?.code || ''}` }} className="up-lecture-card" data-live={live} data-department-color={color || undefined} data-tone={Number(module.batch?.id || 0) % 5} style={{ ...departmentStyle(color), '--up-delay': `${Math.min(index, 5) * 35}ms` }}>
    <div className="up-card-labels"><span>{withPhase(batchName(module.batch), module.module)}</span><span className="up-card-code">{module.module?.code || 'Module'}</span>{item.group_name && <span>{item.group_name}</span>}</div>
    <div className="up-card-top"><span className="up-card-time"><PublicIcon name="clock" />{classTime(item.start_time)}<span>– {classTime(item.end_time)}</span></span><span className={`up-card-state ${live ? 'is-live' : ''}`}>{live ? <><i />Live now</> : item.activity_type?.name || 'Lecture'}</span></div>
    <h3>{item.topic || module.module?.name || 'Lecture'}</h3>{item.topic && item.topic !== module.module?.name && <p className="up-card-module" title={module.module?.name}>{module.module?.name || 'Module'}</p>}
    <div className="up-card-bottom"><div><span><PublicIcon name="location" />{item.venue || 'Venue to be announced'}</span><span title={lecturers.join(', ')}><PublicIcon name="staff" />{lecturers.join(', ') || 'Lecturer to be announced'}</span></div><span className="up-card-arrow" aria-label="Open module timetable"><PublicIcon name="arrow" /></span></div>
  </Link>
}
export default function UpcomingLectures() {
  const [result, setResult] = useState({ key: -1, data: [], timezone: 'Asia/Colombo', offset: 0, failed: false })
  const [retry, setRetry] = useState(0)
  const [clock, setClock] = useState(Date.now)
  const [query, setQuery] = useState('')
  const [batch, setBatch] = useState('')
  const [range, setRange] = useState('week')
  const [day, setDay] = useState('')
  const [limit, setLimit] = useState(12)
  const loading = result.key !== retry
  const now = clock + result.offset
  const today = timetableDate(now, result.timezone)
  useEffect(() => {
    const controller = new AbortController()
    const started = Date.now()
    api.get('/public/upcoming-classes', { params: { days: 60 }, signal: controller.signal, timeout: 15000 })
      .then(({ data }) => {
        if (controller.signal.aborted) return
        const server = Date.parse(data.server_time)
        setResult({ key: retry, data: data.data || [], timezone: data.timezone || 'Asia/Colombo', offset: Number.isFinite(server) ? server - (started + Date.now()) / 2 : 0, failed: false })
      }).catch(() => { if (!controller.signal.aborted) setResult({ key: retry, data: [], timezone: 'Asia/Colombo', offset: 0, failed: true }) })
    return () => controller.abort()
  }, [retry])
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') setClock(Date.now()) }, 30000)
    return () => window.clearInterval(timer)
  }, [])
  const lectures = useMemo(() => result.data.map((item) => ({ ...item, timing: classTiming(item, result.timezone) }))
    .filter((item) => item.status === 'published' && item.timing.start !== null && item.timing.end > now)
    .sort((a, b) => a.timing.start - b.timing.start || a.id - b.id), [result.data, result.timezone, now])
  const batches = useMemo(() => [...new Map(lectures.map((item) => [item.batch_module.batch.id, item.batch_module.batch])).values()].sort((a, b) => (a.batch_number || 0) - (b.batch_number || 0)), [lectures])
  const dates = Array.from({ length: 7 }, (_, i) => timetableDate(now + i * 86400000, result.timezone))
  const base = lectures.filter((item) => (!batch || String(item.batch_module.batch.id) === batch)
    && [item.topic, item.batch_module.module?.name, item.batch_module.module?.code, item.batch_module.module?.phase?.name, item.venue, ...lecturerNames(item.staff)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const filtered = base.filter((item) => (range === 'all' || item.class_date <= dates[6]) && (!day || item.class_date === day))
  const groups = [...Map.groupBy(filtered.slice(0, limit), (item) => item.class_date)]
  const reset = () => { setQuery(''); setBatch(''); setDay(''); setRange('week'); setLimit(12) }
  return <PublicLayout><div className="upcoming-page">
    <nav className="up-breadcrumb" aria-label="Breadcrumb"><Link to="/">Public home</Link><span aria-hidden="true">/</span><span>Upcoming lectures</span></nav>
    <section className="up-schedule" aria-labelledby="upcoming-title"><div className="up-heading"><div><h2 id="upcoming-title">Upcoming lectures<span>{loading || result.failed ? '—' : filtered.length}</span></h2><p>Published sessions, organised around your day.</p></div><div className="up-range" aria-label="Date range">{[['week','Next 7 days'],['all','Next 60 days']].map(([value, label]) => <button key={value} type="button" aria-pressed={range === value} onClick={() => { setRange(value); setDay(''); setLimit(12) }}>{label}</button>)}</div></div>
      <div className="up-filters"><label className="up-search"><PublicIcon name="grid" /><span className="sr-only">Search lectures, lecturers or venues</span><input type="search" placeholder="Search lectures, lecturers or venues…" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(12) }} /></label><Select aria-label="Filter by batch" value={batch} onValueChange={(value) => { setBatch(value); setDay(''); setLimit(12) }} className="min-w-40"><option value="">All batches</option>{batches.map((b) => <option key={b.id} value={b.id}>{batchName(b)}</option>)}</Select><Button size="compact" type="button" onClick={() => setRetry((n) => n + 1)} disabled={loading} aria-label="Refresh upcoming lectures"><PublicIcon name="clock" /></Button></div>
      {!loading && !result.failed && range === 'week' && <div className="up-day-strip" aria-label="Choose a day">{dates.map((key, index) => { const d = dateParts(key); const count = base.filter((item) => item.class_date === key).length; return <button key={key} type="button" aria-pressed={day === key} aria-label={`${formatClassDate(key, true)}, ${count} lectures`} onClick={() => { setDay(day === key ? '' : key); setLimit(12) }}><span>{index === 0 ? 'Today' : index === 1 ? 'Tomorrow' : d.weekday}</span><strong>{d.day}</strong><small>{count} {count === 1 ? 'lecture' : 'lectures'}</small><i aria-hidden="true" data-filled={count > 0} /></button> })}</div>}
      {loading ? <div className="up-loading"><LoadingPanel label="Loading upcoming lectures" /></div> : result.failed ? <div className="up-empty"><PublicIcon name="calendar" /><h3>We couldn't load the timetable</h3><p>Please try again in a moment.</p><Button onClick={() => setRetry((n) => n + 1)}>Try again</Button></div> : filtered.length ? <><div className="up-groups">{groups.map(([key, items]) => { const d = dateParts(key); return <section key={key} className="up-date-group" aria-label={formatClassDate(key, true)}><div className="up-group-date"><span>{d.weekday}</span><strong>{d.day}</strong><span>{d.month}</span></div><div className="up-group-content"><div className="up-group-heading"><h3>{key === today ? 'Today' : key === dates[1] ? 'Tomorrow' : formatClassDate(key)}</h3><span>{filtered.filter((item) => item.class_date === key).length} scheduled</span></div><div className="up-card-grid">{items.map((item, index) => <LectureCard key={item.id} item={item} now={now} index={index} />)}</div></div></section> })}</div><div className="up-results-footer"><span aria-live="polite">Showing {Math.min(limit, filtered.length)} of {filtered.length} lectures</span>{limit < filtered.length && <Button onClick={() => setLimit((n) => n + 12)}>Show more lectures<PublicIcon name="chevron" /></Button>}</div></> : <div className="up-empty"><PublicIcon name="calendar" /><h3>{query || batch || day ? 'No lectures match your selection' : 'A little room in your calendar'}</h3><p>{query || batch || day ? 'Try another day, batch, or search.' : 'There are no published lectures in this date range yet.'}</p>{query || batch || day || range !== 'all' ? <Button onClick={() => { reset(); setRange('all') }}>Explore all upcoming lectures</Button> : <Link to="/">Back to public home</Link>}</div>}
    </section>
    <p className="up-footnote"><PublicIcon name="clock" />Times shown in Sri Lanka time. Open a module calendar for the latest schedule details.</p>
  </div></PublicLayout>
}
