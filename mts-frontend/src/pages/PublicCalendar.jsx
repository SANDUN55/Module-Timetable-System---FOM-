import { withPhase } from '../utils/moduleLabel.js'
import HolidayCalendarHeader from '../components/HolidayCalendarHeader'
import HolidayCalendarDay from '../components/HolidayCalendarDay'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import listPlugin from '@fullcalendar/list'
import api from '../api/axios'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import CalendarClassDetails from '../components/CalendarClassDetails'
import CalendarEventContent from '../components/CalendarEventContent'
import CalendarNowIndicator from '../components/CalendarNowIndicator'
import EmptyState from '../components/ui/EmptyState'
import { PageSkeleton } from '../components/ui/Skeleton'
import { useFeedbackState } from '../utils/feedback'
import { PublicLayout } from '../layouts/PublicLayout'
import PublicIcon from '../components/ui/TimetableIcon'
import { batchLabel, classTime, dateKey, formatClassDate, lecturerNames } from '../utils/timetable'
import { calendarDepartmentColors, departmentColor } from '../utils/departmentColors'
import './TimetableCalendar.css'
import './PublicCalendar.css'

const plugins = [dayGridPlugin, timeGridPlugin, interactionPlugin, listPlugin]
const views = [{ id: 'dayGridMonth', label: 'Month' }, { id: 'timeGridWeek', label: 'Week' }, { id: 'timeGridDay', label: 'Day' }, { id: 'listWeek', label: 'List' }]
const minutes = (time) => { const [hour, minute] = time.split(':').map(Number); return hour * 60 + minute }
const padded = (number) => String(number).padStart(2, '0')

function toEvent(item) {
  const date = dateKey(item.class_date)
  if (!date) return null
  const start = classTime(item.start_time) || '08:00'
  let end = classTime(item.end_time) || '09:00'
  if (minutes(end) <= minutes(start)) {
    const endMinutes = Math.min(minutes(start) + 60, 1439)
    end = `${padded(Math.floor(endMinutes / 60))}:${padded(endMinutes % 60)}`
  }
  return {
    id: String(item.id), title: item.topic || 'Published class', start: `${date}T${start}:00`, end: `${date}T${end}:00`,
    ...(calendarDepartmentColors(item) || { backgroundColor: '#f9e9ed', borderColor: '#edcbd3', textColor: '#541524' }),
    classNames: ['timetable-class-event'],
    extendedProps: {
      topic: item.topic || 'Published class', date, start, end, startTime: start, endTime: end, class_date: item.class_date, start_time: item.start_time, end_time: item.end_time, status: item.status, departmentColor: departmentColor(item),
      moduleCode: withPhase(item.batch_module?.module?.code || item.module?.code || 'Module', item.batch_module?.module || item.module),
      moduleName: item.batch_module?.module?.name || item.module?.name || '',
      batch: batchLabel(item.batch_module?.batch),
      activity: item.activity_type?.name || item.activity_type?.title || item.activity_type?.code || '',
      venue: item.venue || 'Venue to be announced', group: item.group_name || 'All groups',
      lecturers: lecturerNames(item.staff),
    },
  }
}

function savedCalendarPosition(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (!views.some((view) => view.id === saved?.view) || !/^\d{4}-\d{2}-\d{2}$/.test(saved?.date || '')) return null
    return dateKey(new Date(`${saved.date}T12:00:00`)) === saved.date ? saved : null
  } catch { return null }
}

export default function PublicCalendar() {
  const [params] = useSearchParams()
  const location = useLocation()
  const batchId = params.get('batch_id')
  const batchModuleId = params.get('batch_module_id')
  const id = batchModuleId || batchId
  const validScope = Boolean(id && /^[1-9]\d*$/.test(id) && !(batchId && batchModuleId))
  const scopeKey = `${batchModuleId ? 'module' : 'batch'}:${id || ''}`
  const memoryKey = `mts-public-calendar-position:${scopeKey}`
  const savedPosition = useMemo(() => savedCalendarPosition(memoryKey), [memoryKey])
  const initialView = savedPosition?.view || (window.innerWidth < 768 ? 'timeGridDay' : 'timeGridWeek')
  const [classes, setClasses] = useState([])
  const [holidays, setHolidays] = useState([])
  const [scope, setScope] = useState(null)
  const [loading, setLoading] = useState(validScope)
  const [error, setError] = useFeedbackState('error')
  const [refresh, setRefresh] = useState(0)
  const [selectedClass, setSelectedClass] = useState(null)
  const [calendarTitle, setCalendarTitle] = useState('')
  const [activeView, setActiveView] = useState(initialView)
  const [today] = useState(() => dateKey(new Date()))
  const calendarRef = useRef(null)
  const classTriggerRef = useRef(null)

  useEffect(() => {
    if (!validScope) return undefined
    const controller = new AbortController()
    const load = async () => {
      setLoading(true)
      setError('')
      setSelectedClass(null)
      try {
        const [classResult, holidayResult] = await Promise.allSettled([
          api.get('/public/classes', { params: batchModuleId ? { batch_module_id: batchModuleId } : { batch_id: batchId }, signal: controller.signal }),
          api.get('/public/holidays', { signal: controller.signal }),
        ])
        if (controller.signal.aborted) return
        if (classResult.status === 'rejected') throw classResult.reason
        const response = classResult.value.data
        setClasses(Array.isArray(response?.data) ? response.data : [])
        setScope(response?.scope || null)
        setHolidays(holidayResult.status === 'fulfilled' && Array.isArray(holidayResult.value.data?.data) ? holidayResult.value.data.data : [])
      } catch (err) {
        if (!controller.signal.aborted) setError(err.response?.data?.message || 'We could not load this timetable. Please try again.')
      } finally { if (!controller.signal.aborted) setLoading(false) }
    }
    load()
    return () => controller.abort()
  }, [validScope, batchId, batchModuleId, refresh, setError])

  const events = useMemo(() => classes.filter((item) => !item.status || ['published', 'conducted'].includes(String(item.status).toLowerCase())).map(toEvent).filter(Boolean), [classes])
  const holidayNames = useMemo(() => {
    const map = new Map()
    holidays.forEach((holiday) => {
      const date = dateKey(holiday.holiday_date)
      if (date) map.set(date, [...(map.get(date) || []), holiday.title])
    })
    return map
  }, [holidays])
  const calendarEvents = events
  const initialDate = useMemo(() => {
    if (savedPosition?.date) return savedPosition.date
    const dates = events.map((event) => event.extendedProps.date).sort()
    return dates.find((date) => date >= today) || dates.at(-1) || undefined
  }, [events, savedPosition, today])
  const slotRange = useMemo(() => {
    let min = 7
    let max = 20
    events.forEach(({ extendedProps }) => { min = Math.min(min, Math.floor(minutes(extendedProps.start) / 60)); max = Math.max(max, Math.ceil(minutes(extendedProps.end) / 60)) })
    return { slotMinTime: `${padded(min)}:00:00`, slotMaxTime: `${padded(Math.min(max + 1, 24))}:00:00` }
  }, [events])
  const title = scope?.module?.name || (scope?.batch && batchLabel(scope.batch)) || location.state?.title || (batchModuleId ? 'Module timetable' : 'Batch timetable')
  const subtitle = scope?.module ? `${scope.module.code || 'Module'} · ${withPhase(batchLabel(scope.batch), scope.module)}` : scope?.batch?.academic_year ? `Academic year ${scope.batch.academic_year}` : location.state?.subtitle || ''
  const closeDetails = useCallback(() => setSelectedClass(null), [])
  const onDatesSet = useCallback(({ view }) => {
    setCalendarTitle(view.title)
    setActiveView(view.type)
    try { localStorage.setItem(memoryKey, JSON.stringify({ date: dateKey(view.calendar.getDate()), view: view.type })) } catch { /* Browsing works when browser storage is unavailable. */ }
  }, [memoryKey])
  const onEventMount = useCallback(({ event, el }) => {
    if (event.extendedProps.isHoliday) return
    el.setAttribute('aria-label', `${event.title}, ${formatClassDate(event.extendedProps.date)}, ${event.extendedProps.start} to ${event.extendedProps.end}. View class details.`)
    el.style.setProperty('--class-accent', event.borderColor || '#9b3b51'); el.setAttribute('role', 'button')
    el.tabIndex = 0
    el.onkeydown = (keyEvent) => {
      if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
        keyEvent.preventDefault()
        classTriggerRef.current = el
        setSelectedClass(event.extendedProps)
      }
    }
  }, [])
  const navigate = (action) => calendarRef.current?.getApi()?.[action]()

  return <PublicLayout>
    <section className="public-calendar-page compact-timetable" aria-label="Published timetable">
    <header className="public-calendar-context"><Link to="/" className="public-calendar-back"><PublicIcon name="back" className="h-4 w-4" />All timetables</Link><div className="public-calendar-scope"><h1 title={title}>{title}</h1>{subtitle && <p title={subtitle}>{subtitle}</p>}</div>{validScope && !loading && !error && <span className="timetable-class-count"><i aria-hidden="true" /><strong>{events.length}</strong> published {events.length === 1 ? 'class' : 'classes'}</span>}</header>
    {!validScope ? <Card><EmptyState title="Choose a timetable first" description="Select an active batch or batch module on the home page to view its classes." /><div className="flex justify-center pb-6"><Button as={Link} to="/" variant="primary">Browse timetables</Button></div></Card> : loading ? <PageSkeleton label="Loading published classes..." /> : error ? <Card className="p-6 text-center"><EmptyState title="This timetable is unavailable" description={error} /><Button onClick={() => setRefresh((value) => value + 1)} variant="primary">Try again</Button></Card> : <>
      {!events.length && <p className="timetable-empty-notice" role="status"><strong>No published classes yet.</strong> You can still browse dates and holidays below.</p>}
      <Card className="timetable-calendar-card" aria-label="Published class calendar">
        <div className="timetable-calendar-toolbar">
          <div className="timetable-calendar-navigation"><Button size="icon" onClick={() => navigate('prev')} aria-label="Previous calendar period"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m15 18-6-6 6-6" /></svg></Button><Button size="icon" onClick={() => navigate('next')} aria-label="Next calendar period"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m9 18 6-6-6-6" /></svg></Button><Button size="compact" onClick={() => navigate('today')}>Today</Button><h2 aria-live="polite" className="timetable-calendar-title">{calendarTitle}</h2></div>
          <div role="group" aria-label="Calendar view" className="timetable-view-options">{views.map((view) => <Button key={view.id} size="compact" aria-pressed={view.id === activeView} onClick={() => calendarRef.current?.getApi()?.changeView(view.id)}>{view.label}</Button>)}</div>
        </div>
        <div className="timetable-calendar">
          <FullCalendar
            key={scopeKey}
            ref={calendarRef}
            plugins={plugins}
            initialView={initialView}
            initialDate={initialDate}
            headerToolbar={false}
            datesSet={onDatesSet}
            events={calendarEvents}
            eventContent={(info) => <CalendarEventContent eventInfo={info} />}
            eventClick={({ event, el }) => { if (!event.extendedProps.isHoliday) { classTriggerRef.current = el; setSelectedClass(event.extendedProps) } }}
            eventDidMount={onEventMount}
            height="auto"
            noEventsContent="No classes scheduled for this week."
            nowIndicator
            nowIndicatorContent={CalendarNowIndicator}
            {...slotRange}
            scrollTime={slotRange.slotMinTime}
            slotDuration="00:30:00"
            slotLabelInterval="01:00:00"
            slotEventOverlap={false}
            allDaySlot={false}
            eventDisplay="block"
            eventMinHeight={28}
            dayMaxEvents
            moreLinkClick="popover"
            editable={false}
            selectable={false}
            weekends
            dayHeaderFormat={{ weekday: 'short', day: 'numeric' }}
            views={{ dayGridMonth: { dayHeaderFormat: { weekday: 'short' } }, timeGridWeek: { eventMaxStack: 1 }, timeGridDay: { eventMaxStack: 2 } }}
            slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            dayCellContent={(info) => <HolidayCalendarDay info={info} holidays={holidayNames} />}
            dayCellClassNames={({ date }) => holidayNames.has(dateKey(date)) ? ['holiday-calendar-day'] : []}
            dayHeaderContent={(info) => <HolidayCalendarHeader info={info} holidays={holidayNames} />}
            dayHeaderClassNames={({ date }) => holidayNames.has(dateKey(date)) ? ['holiday-calendar-header'] : []}
          />
        </div>
      </Card>
      <p className="public-calendar-note">Select a class for details. Only published classes are shown; the timetable may change.</p>
      {selectedClass && <CalendarClassDetails details={selectedClass} onClose={closeDetails} triggerRef={classTriggerRef} />}
    </>}
    </section>
  </PublicLayout>
}
