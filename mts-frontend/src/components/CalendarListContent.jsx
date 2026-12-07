import { departmentStyle } from '../utils/departmentColors'
import ClassLockBadge from './ClassLockBadge'

const statusLabels = { draft: 'Draft', scheduled: 'Tentative', published: 'Published', conducted: 'Conducted' }

export default function CalendarListContent({ details, compact = false, showLocks = false }) {
  const summary = [details.batch, details.group, details.activity].filter(Boolean)
  if (compact) return <div className="timetable-agenda-class" style={departmentStyle(details.departmentColor)}>
    <div className="timetable-agenda-heading"><span className="timetable-agenda-code">{details.moduleCode}</span><strong>{details.topic}</strong>{showLocks && <ClassLockBadge classItem={details} />}</div>
    <div className="timetable-agenda-details">{details.moduleName && <span>{details.moduleName}</span>}<span>{summary.join(' · ')}</span>{statusLabels[details.status] && <span className="timetable-agenda-status">{statusLabels[details.status]}</span>}</div>
    <div className="timetable-agenda-details">{details.venue && <span>{details.venue}</span>}{details.lecturers?.length > 0 && <span>{details.lecturers.join(', ')}</span>}</div>
  </div>
  return <div className="calendar-list-class" style={departmentStyle(details.departmentColor)}>
    <div className="calendar-list-heading">
      <span className="calendar-list-code">{details.moduleCode}</span>
      <strong>{details.topic}</strong>
      {statusLabels[details.status] && <span className="calendar-list-status">{statusLabels[details.status]}</span>}
      {showLocks && <ClassLockBadge classItem={details} />}
    </div>
    {details.moduleName && <p className="calendar-list-module">{details.moduleName}</p>}
    {summary.length > 0 && <p className="calendar-list-meta">{summary.join(' · ')}</p>}
    {details.venue && <p className="calendar-list-meta"><span className="calendar-list-label">Venue:</span> {details.venue}</p>}
    {details.lecturers?.length > 0 && <p className="calendar-list-meta"><span className="calendar-list-label">Lecturers:</span> {details.lecturers.join(', ')}</p>}
  </div>
}
