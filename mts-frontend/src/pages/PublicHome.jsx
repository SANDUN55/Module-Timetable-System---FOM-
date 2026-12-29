import { withPhase } from '../utils/moduleLabel.js'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import './PublicHome.css'
import api from '../api/axios'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import EmptyState from '../components/ui/EmptyState'
import { PageSkeleton } from '../components/ui/Skeleton'
import { useFeedbackState } from '../utils/feedback'
import { PublicLayout } from '../layouts/PublicLayout'
import PublicIcon from '../components/ui/TimetableIcon'
import { batchLabel as fallbackBatchLabel, lecturerNames } from '../utils/timetable'
import { timetableDate } from '../utils/publicClassSchedule'
import { departmentColor, departmentStyle } from '../utils/departmentColors'

const emptyHome = { batches: [], batch_modules: [], upcoming_classes: [], timezone: 'Asia/Colombo', clockOffset: 0, loadedDate: '' }
const batchLabel = (batch) => batch?.batch_number != null ? `Batch ${batch.batch_number}` : fallbackBatchLabel(batch)

function SectionHeading({ icon, title, description, count }) {
  return <div className="home-section-heading">
    <div><h2><PublicIcon name={icon} />{title}{typeof count === 'number' && <span className="home-section-count">{count}</span>}</h2><p>{description}</p></div>
  </div>
}

function BatchCard({ batch, index }) {
  const number = batch.batch_number ?? batch.code ?? '—'
  return <Card as={Link} to={`/public/calendar?batch_id=${batch.id}`} state={{ title: batchLabel(batch) }} data-tone={index % 5} style={{ '--card-delay': `${Math.min(index, 5) * 35}ms` }} className="home-calendar-card home-batch-card">
    <div className="home-batch-face">
      <span className={`home-batch-number${String(number).length > 3 ? ' home-batch-number-long' : ''}`} aria-hidden="true" title={String(number)}>{number}</span>
      <div className="home-batch-centre"><h3>Batch <span className="sr-only">{number}</span></h3><span className="home-batch-year">{batch.current_year ? `Year ${batch.current_year} · MBBS` : 'MBBS'}</span><p><span className="sr-only">Academic year </span>{batch.academic_year || 'Academic year not specified'}</p></div>
    </div>
    <div className="home-batch-bottom"><span>View timetable</span><span className="home-batch-arrow" aria-hidden="true"><PublicIcon name="arrow" /></span></div>
  </Card>
}

function ModuleCard({ item, index }) {
  const convener = lecturerNames(item.convener)[0]
  const moduleName = item.module?.name || 'Batch module'
  const batchAndPhase = withPhase(batchLabel(item.batch), item.module)
  const color = departmentColor(item)
  return <Card as={Link} to={`/public/calendar?batch_module_id=${item.id}`} state={{ title: moduleName, subtitle: `${item.module?.code || 'Module'} · ${batchAndPhase}` }} data-tone={Number(item.batch?.id || 0) % 5} data-department-color={color || undefined} style={{ '--card-delay': `${Math.min(index, 5) * 35}ms`, ...departmentStyle(color) }} className="home-calendar-card home-module-card">
    <div className="home-module-panel">
      <span className="home-module-eyebrow">Module</span>
      <strong className="home-module-code">{item.module?.code || 'MBBS'}</strong>
      <span className="home-module-panel-caption"><PublicIcon name="calendar" />Module timetable</span>
    </div>
    <div className="home-module-content">
      <span className="home-module-batch">{batchAndPhase}</span>
      <h3>{moduleName}</h3>
      <div className="home-module-meta">
        <div className="home-convener"><span className="home-convener-avatar" aria-hidden="true">{convener ? convener.trim().split(/\s+/).slice(0, 2).map((name) => name[0]).join('').toUpperCase() : <PublicIcon name="staff" className="h-4 w-4" />}</span><div><span>Module convener</span><strong>{convener || 'Not assigned'}</strong></div></div>
        <span className="home-module-action">Open calendar<PublicIcon name="arrow" /></span>
      </div>
    </div>
  </Card>
}

export default function PublicHome() {
  const { hash } = useLocation()
  const [home, setHome] = useState(emptyHome)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useFeedbackState('error')
  const [refresh, setRefresh] = useState(0)
  const [visibleModules, setVisibleModules] = useState(12)
  const homeRef = useRef(null)

  useEffect(() => {
    if (!home.loadedDate) return undefined
    const interval = window.setInterval(() => {
      if (timetableDate(Date.now() + home.clockOffset, home.timezone) !== home.loadedDate) {
        setRefresh((value) => value + 1)
      }
    }, 30000)
    return () => window.clearInterval(interval)
  }, [home.clockOffset, home.loadedDate, home.timezone])

  useEffect(() => {
    const root = homeRef.current
    if (!root || !window.IntersectionObserver || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return
        target.classList.add('home-card-revealed')
        observer.unobserve(target)
      })
    }, { threshold: 0.08 })
    root.querySelectorAll('.ui-card').forEach((card) => {
      if (!card.classList.contains('home-card-revealed')) observer.observe(card)
    })
    return () => observer.disconnect()
  }, [loading, visibleModules])

  useEffect(() => {
    if (loading || !hash) return undefined
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [hash, loading])

  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const { data } = await api.get('/public/home', { signal: controller.signal })
        if (!controller.signal.aborted) {
          const serverTime = Date.parse(data?.data?.server_time)
          const timezone = data?.data?.timezone || 'Asia/Colombo'
          const synchronizedNow = Number.isFinite(serverTime) ? serverTime : Date.now()
          setHome({
            batches: Array.isArray(data?.data?.batches) ? data.data.batches : [],
            batch_modules: Array.isArray(data?.data?.batch_modules) ? data.data.batch_modules : [],
            upcoming_classes: Array.isArray(data?.data?.upcoming_classes) ? data.data.upcoming_classes : [],
            timezone, clockOffset: synchronizedNow - Date.now(), loadedDate: timetableDate(synchronizedNow, timezone),
          })
        }
      } catch (err) { if (!controller.signal.aborted) setError(err.response?.data?.message || 'We could not load the timetable. Please try again.') }
      finally { if (!controller.signal.aborted) setLoading(false) }
    }
    load()
    return () => controller.abort()
  }, [refresh, setError])

  return <PublicLayout>
    {loading ? <PageSkeleton label="Loading public timetables..." /> : error ? <Card className="p-6 text-center"><EmptyState title="Timetables are temporarily unavailable" description="Please try loading the timetable again." /><Button onClick={() => setRefresh((value) => value + 1)} variant="primary">Try again</Button></Card> : <div ref={homeRef} className="public-home">
      <div className="home-main">

      <h1 id="home-welcome-title" className="home-page-title">MBBS Module Timetables</h1>

      <section className="home-section" aria-labelledby="active-batches-title">
        <SectionHeading icon="batch" title={<span id="active-batches-title">All active batches</span>} description="See every published class for your batch in one calendar." count={home.batches.length} />
        {home.batches.length ? <div className="home-batch-grid">{home.batches.map((batch, index) => <BatchCard key={batch.id} batch={batch} index={index} />)}</div> : <Card><EmptyState title="No active batches yet" description="Active batches will appear here when they become available." /></Card>}
      </section>

      <section className="home-section" aria-labelledby="available-modules-title">
        <SectionHeading icon="book" title={<span id="available-modules-title">Active modules</span>} description="Choose a module to explore its published timetable." count={home.batch_modules.length} />
        {home.batch_modules.length ? <><div id="home-module-grid" className="home-module-grid">{home.batch_modules.slice(0, visibleModules).map((item, index) => <ModuleCard key={item.id} item={item} index={index} />)}</div>{visibleModules < home.batch_modules.length && <div className="home-load-more"><Button type="button" className="home-load-more-button" aria-controls="home-module-grid" aria-label={`Show ${Math.min(12, home.batch_modules.length - visibleModules)} more modules`} onClick={() => setVisibleModules((value) => value + 12)}><span>Show more modules</span><span className="home-load-more-count" aria-hidden="true">+{Math.min(12, home.batch_modules.length - visibleModules)}</span><svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m6 8 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></Button></div>}</> : <Card><EmptyState title="No batch modules available yet" description="Available batch modules will appear here when they are created." /></Card>}
      </section>
      </div>
    </div>}
  </PublicLayout>
}
