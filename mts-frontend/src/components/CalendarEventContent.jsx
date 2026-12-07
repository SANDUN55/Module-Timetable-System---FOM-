import CalendarListContent from './CalendarListContent'
import ClassLockBadge from './ClassLockBadge'

const pad = (value) => String(value).padStart(2, '0')
const toMinutes = (time = '00:00') => { const [hour, minute] = time.split(':').map(Number); return hour * 60 + minute }

export default function CalendarEventContent({ eventInfo, showLocks = false }) {
  const event = eventInfo.event
  const mirrorTime = (date) => date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : ''
  const p = { ...event.extendedProps,
    ...(eventInfo.isMirror && !event.allDay ? { startTime: mirrorTime(event.start), endTime: mirrorTime(event.end) } : {}),
  }
  // Holidays are all-day background markers, not class cards.
  if (p.isHoliday) return null
  if (eventInfo.view.type === 'listWeek') return <CalendarListContent details={p} compact showLocks={showLocks} />

  if (eventInfo.isMirror && !event.id && !event.allDay) {
    return <div className="timetable-selection-time" role="status" aria-live="polite" aria-atomic="true">
      {p.startTime} – {p.endTime}
    </div>
  }

  const isMonth = eventInfo.view.type === 'dayGridMonth'
  const foreground = p.departmentColor ? { color: event.textColor } : undefined

  // Month cells are small: one compact line
  if (isMonth) {
    return (
    <div style={foreground} className="flex items-center gap-1 w-full overflow-hidden px-1 text-[11px] text-[#541524] cursor-pointer">
        {showLocks && <ClassLockBadge classItem={p} compact />}
        <span className="font-semibold shrink-0">{p.startTime}</span>
        <span className="truncate">
          {p.moduleCode} - {p.topic}
        </span>
      </div>
    )
  }

  // Week / Day: detailed block, extra lines only if the block is tall enough
  const duration = toMinutes(p.endTime) - toMinutes(p.startTime)
  const roomy = duration >= 60

  return (
    <div className="timetable-class-card">
      <div className="timetable-class-card-top">
        <span className="timetable-class-card-time">{p.startTime} - {p.endTime}</span>{showLocks && <ClassLockBadge classItem={p} compact />}
      </div>
      <div className="timetable-class-card-module">{p.moduleCode}</div>
      <div className="timetable-class-card-topic">{p.topic}</div>
      {roomy && (
        <div className="timetable-class-card-details">
          <div className="timetable-class-card-activity">{p.activity}</div>
          <div className="timetable-class-card-venue" title={p.venue}><svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="M12.5 6.5c0 3-4.5 7-4.5 7s-4.5-4-4.5-7a4.5 4.5 0 1 1 9 0Z" stroke="currentColor"/><circle cx="8" cy="6.5" r="1.5" stroke="currentColor"/></svg><span>{p.venue}</span></div>
        </div>
      )}
    </div>
  )
}

