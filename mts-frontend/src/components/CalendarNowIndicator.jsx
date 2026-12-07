export default function CalendarNowIndicator({ isAxis, date }) {
  return isAxis ? <span className="timetable-now-marker" title={`Current time: ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}`} /> : null
}
