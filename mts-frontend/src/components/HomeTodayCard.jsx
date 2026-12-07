import { useEffect, useState } from 'react'
import api from '../api/axios'
import PublicIcon from './ui/TimetableIcon'
import { formatClassDate } from '../utils/timetable'
import { timetableClassDate } from '../utils/publicClassSchedule'
import { TodayArtwork } from './HomeBannerArtwork'
import './HomeTodayCard.css'

export default function HomeTodayCard({ today, timezone }) {
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState({ key: -1, rows: [], failed: false })
  const loading = result.key !== retry

  useEffect(() => {
    const controller = new AbortController()
    api.get('/public/holidays', { signal: controller.signal, timeout: 15000 })
      .then(({ data }) => {
        if (!Array.isArray(data.data)) throw new Error('Holiday data unavailable')
        if (!controller.signal.aborted) setResult({ key: retry, rows: data.data, failed: false })
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key: retry, rows: [], failed: true })
      })
    return () => controller.abort()
  }, [retry])

  const date = new Date(`${today}T12:00:00`)
  const holidays = result.rows.filter((holiday) => timetableClassDate(holiday.holiday_date, timezone) === today)

  return <aside className="home-today-card" aria-label="Today's date" aria-busy={loading}>
    <TodayArtwork />
    <div className="home-today-heading"><span><i aria-hidden="true" />TODAY</span><PublicIcon name="clock" /></div>
    <time className="home-today-date" dateTime={today} aria-label={formatClassDate(today, true)}><strong>{date.getDate()}</strong><span><b>{date.toLocaleDateString('en-GB', { weekday: 'long' })}</b><span>{date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</span></span></time>
    <p className="home-today-timezone">Sri Lanka time</p>
    <div className="home-today-holiday-status" aria-live="polite">
      {!loading && result.failed ? <div className="home-today-unavailable"><span>Holiday information unavailable.</span><button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></div> : !loading && holidays.length > 0 && <ul className="home-today-holidays" aria-label="Today's holidays">{holidays.map((holiday) => <li key={holiday.id} data-type={holiday.type === 'faculty' ? 'faculty' : 'public'}><span>{holiday.type === 'faculty' ? 'Faculty holiday' : 'Public holiday'}</span><strong>{holiday.title || 'Holiday'}</strong></li>)}</ul>}
    </div>
  </aside>
}
