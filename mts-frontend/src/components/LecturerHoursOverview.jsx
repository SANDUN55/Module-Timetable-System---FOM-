import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import Button from './ui/Button'
import { LoadingPanel } from './ui/Skeleton'
import { NavGlyph } from './AppSidebar'
import './LecturerCharts.css'

const hours = (minutes = 0) => `${Number((minutes / 60).toFixed(1))} h`

export default function LecturerHoursOverview({ refreshKey }) {
  const [retry, setRetry] = useState(0)
  const key = `${refreshKey}:${retry}`
  const [result, setResult] = useState({ key: '', data: null })
  useEffect(() => {
    const controller = new AbortController()
    api.get('/lecturer-hours', { params: { period: 'quarter', view: 'overview' }, signal: controller.signal, timeout: 12000 })
      .then((response) => { if (!controller.signal.aborted) setResult({ key, data: response.data.data }) })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, data: null }) })
    return () => controller.abort()
  }, [key])
  useEffect(() => {
    const refresh = () => { if (document.visibilityState !== 'hidden') setRetry((value) => value + 1) }
    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    window.addEventListener('attendance-updated', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('attendance-updated', refresh) }
  }, [])

  const loading = result.key !== key
  const months = result.data?.months || []
  const month = months.at(-1)
  const held = month?.held_minutes || 0
  const pending = (month?.pending_minutes || 0) + (month?.disputed_minutes || 0)
  const notHeld = month?.not_held_minutes || 0
  const elapsed = held + pending + notHeld
  const percent = elapsed ? Math.round(held / elapsed * 100) : 0
  const max = Math.max(60, ...months.map((item) => item.held_minutes))
  const total = months.reduce((sum, item) => sum + item.held_minutes, 0)
  const segments = [
    { label: 'Confirmed held', minutes: held, tone: 'confirmed', color: '#7a0019' },
    { label: 'Unconfirmed', minutes: pending, tone: 'pending', color: '#d3a254' },
    { label: 'Not held', minutes: notHeld, tone: 'not-held', color: '#c493a7' },
  ]

  return <section className="lecturer-hours-overview" aria-label="Teaching hours charts" aria-busy={loading}>
    <article className="lecturer-chart-card lecturer-delivery-card" aria-labelledby="hours-overview-title">
      <header className="lecturer-chart-heading"><div><span className="lecturer-chart-eyebrow"><NavGlyph name="check" />TEACHING DELIVERY</span><h2 id="hours-overview-title">Your teaching hours</h2><p>Class confirmations this month.</p></div></header>
      {loading ? <div className="lecturer-chart-loading"><LoadingPanel compact rows={2} /></div> : !result.data ? <div className="lecturer-chart-message" role="status"><p>Teaching hours are unavailable.</p><Button size="compact" onClick={() => setRetry((value) => value + 1)}>Retry</Button></div> : <>
        <div className="lecturer-delivery-body">
          <div className="lecturer-delivery-ring"><svg viewBox="0 0 120 120" role="img" aria-label={`${percent}% of elapsed hours confirmed held this month. ${segments.map((segment) => `${segment.label}: ${hours(segment.minutes)}`).join(', ')}.`}><circle cx="60" cy="60" r="47" stroke="#f2e9ee" strokeWidth="11" fill="none" />{segments.map((segment, index) => {
            const size = elapsed ? segment.minutes / elapsed * 100 : 0
            const offset = elapsed ? segments.slice(0, index).reduce((sum, item) => sum + item.minutes, 0) / elapsed * 100 : 0
            return size > 0 && <circle key={segment.tone} cx="60" cy="60" r="47" fill="none" stroke={segment.color} strokeWidth="11" pathLength="100" strokeDasharray={`${size} ${100 - size}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)" />
          })}</svg><span className="lecturer-delivery-total" aria-hidden="true"><strong>{percent}%</strong><span>confirmed</span></span></div>
          <dl className="lecturer-delivery-legend">{segments.map((segment) => <div key={segment.tone}><dt><i data-tone={segment.tone} aria-hidden="true" />{segment.label}</dt><dd>{hours(segment.minutes)}</dd></div>)}</dl>
        </div>
        <footer className="lecturer-chart-footer"><span><i className="lecturer-upcoming-dot" aria-hidden="true" /><strong>{hours(month?.upcoming_minutes)}</strong> upcoming</span><Link to="/lecture-hours">Full report <span aria-hidden="true">↗︎</span></Link></footer>
      </>}
    </article>

    <article className="lecturer-chart-card lecturer-trend-card" aria-labelledby="lecturer-trend-title">
      <header className="lecturer-chart-heading"><div><span className="lecturer-chart-eyebrow"><NavGlyph name="clock" />MONTHLY PROGRESS</span><h2 id="lecturer-trend-title">Confirmed hours</h2><p>Your last three months of teaching.</p></div></header>
      {loading ? <div className="lecturer-chart-loading"><LoadingPanel compact rows={2} /></div> : !result.data ? <div className="lecturer-chart-message"><p>Monthly progress is unavailable.</p><Link to="/lecture-hours">Open teaching report</Link></div> : months.length ? <>
        <div className="lecturer-month-chart" role="img" aria-label={months.map((item) => `${item.label}: ${hours(item.held_minutes)} confirmed`).join('; ')}><div className="lecturer-chart-scale" aria-hidden="true"><span>{hours(max)}</span><span>{hours(max / 2)}</span><span>0 h</span></div><div className="lecturer-month-plot" aria-hidden="true"><span className="lecturer-plot-grid" />{months.map((item, index) => <div key={item.month} className="lecturer-month-column" data-current={index === months.length - 1}><div className="lecturer-month-track"><span className="lecturer-month-bar" style={{ height: `${item.held_minutes / max * 100}%` }}><span>{hours(item.held_minutes)}</span></span></div><span className="lecturer-month-label">{item.label}</span></div>)}</div></div>
        <footer className="lecturer-chart-footer"><span><strong>{hours(total)}</strong> confirmed this period</span></footer>
      </> : <div className="lecturer-chart-message"><p>No teaching hours recorded yet.</p></div>}
    </article>
  </section>
}
