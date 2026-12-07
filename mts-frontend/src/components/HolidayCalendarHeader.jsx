import HolidayMarker from './HolidayMarker'

export default function HolidayCalendarHeader({ info, holidays }) {
  const key = `${info.date.getFullYear()}-${String(info.date.getMonth() + 1).padStart(2, '0')}-${String(info.date.getDate()).padStart(2, '0')}`
  const titles = holidays.get(key)
  if (!titles?.length || !/\d/.test(info.text)) return info.text
  return <HolidayMarker date={info.date} titles={titles}>{info.text.split(/(\d+)/).map((part, index) => /^\d+$/.test(part)
    ? <span key={index} className="holiday-date-circle">{part}</span>
    : part)}</HolidayMarker>
}
