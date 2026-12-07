import { Link } from 'react-router-dom'
import { NavGlyph } from './AppSidebar'
import './LecturerCharts.css'

export default function LecturerWeekChart({ week, today, unavailable }) {
  const max = Math.max(1, ...week.map((day) => day.count))
  const count = week.reduce((sum, day) => sum + day.count, 0)
  return <section className="lecturer-chart-card lecturer-week-card" aria-labelledby="lecturer-week-title">
    <header className="lecturer-chart-heading"><div><span className="lecturer-chart-eyebrow"><NavGlyph name="calendar" />YOUR TEACHING WEEK</span><h2 id="lecturer-week-title">Next 7 days</h2><p>Classes on your teaching timetable.</p></div><span className="lecturer-week-total"><strong>{unavailable ? '—' : count}</strong><span>classes</span></span></header>
    {unavailable ? <div className="lecturer-chart-message" role="status"><p>The weekly summary is unavailable.</p><span>Use Try again to reload your schedule.</span></div> : <>
      <div className="lecturer-week-plot" role="img" aria-label={week.map((day) => `${day.label} ${day.key}: ${day.count} ${day.count === 1 ? 'class' : 'classes'}`).join('; ')}><span className="lecturer-plot-grid" aria-hidden="true" />{week.map((day) => <div className="lecturer-week-column" key={day.key} data-today={day.key === today} aria-hidden="true"><div className="lecturer-week-track"><span className="lecturer-week-bar" style={{ height: `${day.count / max * 100}%` }}><strong>{day.count}</strong></span></div><time dateTime={day.key}><span>{day.label}</span><small>{Number(day.key.slice(-2))}</small></time></div>)}</div>
      <footer className="lecturer-chart-footer"><span><i className="lecturer-today-dot" aria-hidden="true" />Today</span><Link to="/timetable">Open calendar <span aria-hidden="true">↗︎</span></Link></footer>
    </>}
  </section>
}
