import HolidayMarker from './HolidayMarker'
import { dateKey } from '../utils/timetable'

export default function HolidayCalendarDay({ info, holidays }) {
  const titles = holidays.get(dateKey(info.date))
  return titles?.length
    ? <HolidayMarker date={info.date} titles={titles} className="holiday-month-marker">{info.dayNumberText}</HolidayMarker>
    : info.dayNumberText
}
