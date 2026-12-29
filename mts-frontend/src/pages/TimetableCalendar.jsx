import { withPhase } from '../utils/moduleLabel.js'
import HolidayCalendarHeader from '../components/HolidayCalendarHeader'
import HolidayCalendarDay from '../components/HolidayCalendarDay'
import CalendarNowIndicator from '../components/CalendarNowIndicator'
import useClassStartClock from '../hooks/useClassStartClock'
import Select from '../components/ui/Select'
import useCalendarClasses from '../hooks/useCalendarClasses'
import { PageSkeleton } from '../components/ui/Skeleton'
import Card from '../components/ui/Card'
import CalendarClassDetails from '../components/CalendarClassDetails'
import CalendarEventContent from '../components/CalendarEventContent'
import Button from '../components/ui/Button'
import { confirmAction, confirmClassDeletion, confirmPostponement, useFeedbackState } from '../utils/feedback'
import { useCallback, useMemo, useRef, useState } from 'react'

import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import listPlugin from '@fullcalendar/list'

import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { batchLabel, dateKey, lecturerNames } from '../utils/timetable'
import { timetableClassDate, timetableDate } from '../utils/publicClassSchedule'
import { isClassLocked, isPastClassDate } from '../utils/classSchedule'
import { calendarPermissions, calendarMovePayload, calendarPayloadRange, emptyCalendarRange, calendarMoveError, sameCalendarSchedule } from '../utils/calendarEditing'
import api from '../api/axios'
import Layout from '../components/Layout'
import useAuth from '../hooks/useAuth'
import { userHasRoleId } from '../utils/auth'
import { canEditClass } from '../utils/classPermissions'
import { calendarDepartmentColors, departmentColor } from '../utils/departmentColors'
import './TimetableCalendar.css'

/* ==================================================
   CONSTANTS
================================================== */
const DEFAULT_START = '08:00'
const DEFAULT_END = '09:00'
const DEFAULT_MIN_HOUR = 7
const DEFAULT_MAX_HOUR = 20
const PLUGINS = [dayGridPlugin, timeGridPlugin, interactionPlugin, listPlugin]

const VIEW_OPTIONS = [
  { type: 'dayGridMonth', label: 'Month' },
  { type: 'timeGridWeek', label: 'Week' },
  { type: 'timeGridDay', label: 'Day' },
  { type: 'listWeek', label: 'List' },
]

/* ==================================================
   HELPERS (pure, no React)
================================================== */
const pad = (n) => String(n).padStart(2, '0')

/** Returns 'YYYY-MM-DD' from "2025-03-01", "2025-03-01 10:00:00", "2025-03-01T10:00:00Z", etc. */
const toDateKey = (value) => value instanceof Date ? dateKey(value) : timetableClassDate(value) || null

/**
 * Returns 'HH:mm' from: "8:30", "08:30:00", "08:30:00.000", "8:30 PM",
 * or a full datetime string such as "2025-03-01 08:30:00".
 */
const toTime = (value, fallback) => {
  if (!value) return fallback

  const match = String(value)
    .trim()
    .match(/(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*([AP]M)?/i)

  if (!match) return fallback

  let hours = Number(match[1])
  const minutes = match[2]
  const period = match[3]?.toUpperCase()

  if (period === 'PM' && hours < 12) hours += 12
  if (period === 'AM' && hours === 12) hours = 0
  if (hours > 23 || Number(minutes) > 59) return fallback

  return `${pad(hours)}:${minutes}`
}

const toMinutes = (hhmm = '00:00') => {
  const [h = 0, m = 0] = String(hhmm || '00:00').split(':').map(Number)
  return h * 60 + m
}

const addMinutes = (hhmm, extra) => {
  const total = Math.min(toMinutes(hhmm) + extra, 23 * 60 + 59)
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}

const formatClassDate = (dateKey, style = 'long') => {
  if (!dateKey) return '-'
  const [y, m, d] = dateKey.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: style,
    day: 'numeric',
    month: style,
    year: 'numeric',
  })
}

const toHolidayEvent = (holiday) => {
  const dateKey = toDateKey(holiday.holiday_date)
  if (!dateKey) return null

  const [year, month, day] = dateKey.split('-').map(Number)
  const nextDate = new Date(year, month - 1, day + 1)
  const endDate = `${nextDate.getFullYear()}-${pad(nextDate.getMonth() + 1)}-${pad(nextDate.getDate())}`

  return {
    id: `holiday-${holiday.id}`,
    title: holiday.title,
    start: dateKey,
    end: endDate,
    allDay: true,
    display: 'background',
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    extendedProps: {
      isHoliday: true,
      dateKey,
      holidayTitle: holiday.title,
    },
  }
}

/** Maps one API class record to a FullCalendar event. Returns null if unusable. */
const toCalendarEvent = (item, canManage, user) => {
  const dateKey = toDateKey(item.class_date)
  if (!dateKey) {
    console.warn('Skipping class with invalid date:', item)
    return null
  }

  const startTime = toTime(item.start_time, DEFAULT_START)
  let endTime = toTime(item.end_time, DEFAULT_END)

  // Guard against end <= start, which time-grid views cannot render properly
  if (toMinutes(endTime) <= toMinutes(startTime)) {
    endTime = addMinutes(startTime, 60)
  }

  const topic = item.topic || 'Class'

  return {
    id: String(item.id),
    title: topic,
    // Local ISO strings (no timezone suffix) -> identical behaviour in every view
    start: `${dateKey}T${startTime}:00`,
    end: `${dateKey}T${endTime}:00`,
    allDay: false,
    startEditable: canManage && canEditClass(user, item) && item.status !== 'cancelled',
    durationEditable: false,
    ...(calendarDepartmentColors(item) || {
      backgroundColor: item.status === 'draft' ? '#eef1fb' : item.status === 'scheduled' ? '#fff4df' : '#f9e9ed',
      borderColor: '#edcbd3', textColor: '#541524',
    }),
    classNames: ['timetable-class-event', ...(departmentColor(item) ? ['department-calendar-event', `department-class-${item.status}`] : [])],
    extendedProps: {
      id: item.id, status: item.status, batchModuleId: item.batch_module_id || item.batch_module?.id,
      class_date: item.class_date, start_time: item.start_time, end_time: item.end_time, laboratoryId: item.laboratory_id, isSaving: item.isSaving,
      canEdit: canEditClass(user, item),
      departmentColor: departmentColor(item),
      topic,
      dateKey,
      startTime,
      endTime,
      moduleCode: withPhase(item.batch_module?.module?.code || item.module?.code || item.module_code || '-', item.batch_module?.module || item.module),
      moduleName: item.batch_module?.module?.name || item.module?.name || '',
      activity:
        item.activity_type?.name ||
        item.activity_type?.title ||
        item.activity_type?.code ||
        '-',
      venue: item.venue || 'Venue not assigned',
      group: item.group_name || 'All Groups',
      batch: batchLabel(item.batch_module?.batch),
      lecturers: lecturerNames(item.staff),
    },
  }
}

/** Widen the visible time range so no class is hidden in week/day views. */
const getSlotRange = (events) => {
  let minHour = DEFAULT_MIN_HOUR
  let maxHour = DEFAULT_MAX_HOUR

  events.forEach(({ extendedProps: { startTime, endTime } }) => {
    minHour = Math.min(minHour, Math.floor(toMinutes(startTime) / 60))
    maxHour = Math.max(maxHour, Math.ceil(toMinutes(endTime) / 60))
  })

  return {
    slotMinTime: `${pad(Math.max(minHour, 0))}:00:00`,
    slotMaxTime: `${pad(Math.min(maxHour + 1, 24))}:00:00`,
  }
}

/** Open on today if there is anything upcoming, else on the latest class. */
const getInitialDate = (events) => {
  if (!events.length) return undefined

  const today = new Date()
  const todayKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
  const keys = events.map((e) => e.extendedProps.dateKey).sort()

  return keys.find((k) => k >= todayKey) || keys[keys.length - 1]
}

/* ==================================================
   EVENT RENDERING (view-aware)
================================================== */
/* ==================================================
   PAGE
================================================== */
function TimetableCalendar() {
  const { user } = useAuth()
  const permissions = calendarPermissions(user)
  const showClassLocks = userHasRoleId(user, 1, 2, 4, 5)
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const moduleId = searchParams.get('batch_module_id') || ''
  const [updating, setUpdating] = useState(false)
  const [draggingClass, setDraggingClass] = useState(false)
  const [pendingMove, setPendingMove] = useState(null)
  const movePending = useRef(false)
  const [actionError, setActionError] = useFeedbackState('error')
  const calendarMemoryKey = `mts-calendar-position:${user.id}`
  const [savedPosition] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(calendarMemoryKey))
      if (!saved || !VIEW_OPTIONS.some((option) => option.type === saved.view)) return null
      if (typeof saved.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(saved.date)) return null
      const parsed = new Date(`${saved.date}T12:00:00`)
      return toDateKey(parsed) === saved.date ? saved : null
    } catch {
      return null
    }
  })
  const { classes, holidays, modules, loading, refreshing, error, reload } = useCalendarClasses(permissions.showDrafts, moduleId, user.id, user.active_role?.id ?? user.role?.id ?? user.role_id)
  const classClock = useClassStartClock(classes)
  const busy = updating
  const selectedModule = modules.find((module) => String(module.id) === moduleId)
  const canCreate = permissions.create && !busy && modules.some((module) => permissions.manage || module.status !== 'completed') && (!moduleId || (selectedModule && (permissions.manage || selectedModule.status !== 'completed')))
  const [selectedClass, setSelectedClass] = useState(null)
  const calendarRef = useRef(null)
  const classTriggerRef = useRef(null)

  const events = useMemo(
    () => classes.map((item) => toCalendarEvent(String(item.id) === pendingMove?.id
      ? { ...item, class_date: pendingMove.schedule.class_date, start_time: pendingMove.schedule.start_time, end_time: pendingMove.schedule.end_time, isSaving: pendingMove.phase === 'saving' }
      : item, permissions.manage && !busy && !isClassLocked(item, classClock), user)).filter(Boolean),
    [classes, permissions.manage, busy, user, pendingMove, classClock]
  )

  const holidayEvents = useMemo(
    () => holidays.map(toHolidayEvent).filter(Boolean),
    [holidays]
  )

  const calendarEvents = useMemo(
    () => events,
    [events]
  )

  const holidayNamesByDate = useMemo(() => {
    const namesByDate = new Map()
    holidays.forEach((holiday) => {
      const dateKey = toDateKey(holiday.holiday_date)
      if (dateKey) namesByDate.set(dateKey, [...(namesByDate.get(dateKey) || []), holiday.title])
    })
    return namesByDate
  }, [holidays])

  const { slotMinTime, slotMaxTime } = useMemo(
    () => getSlotRange(events),
    [events]
  )

  const initialDate = useMemo(
    () => savedPosition?.date || getInitialDate(events.length ? events : holidayEvents),
    [savedPosition, events, holidayEvents]
  )

  // Phones: a 7-column week grid is unreadable, start in day view instead
  const initialView = useMemo(
    () => savedPosition?.view || (window.innerWidth < 768 ? 'timeGridDay' : 'timeGridWeek'),
    [savedPosition]
  )
  const [calendarTitle, setCalendarTitle] = useState('')
  const [activeView, setActiveView] = useState(initialView)
  const [today] = useState(() => timetableDate(Date.now()))

  const closeModal = useCallback(() => setSelectedClass(null), [])

  const openCreate = (selection = {}) => {
    if (!canCreate) return
    const visibleDay = toDateKey(calendarRef.current?.getApi()?.getDate()) || today
    const day = selection.class_date || (visibleDay < today ? today : visibleDay)
    if (isPastClassDate(day)) {
      setActionError('Classes cannot be scheduled on past dates. Choose today or a future date.')
      return
    }
    const query = new URLSearchParams({
      class_date: day,
      start_time: selection.start_time || DEFAULT_START,
      end_time: selection.end_time || DEFAULT_END,
    })
    if (moduleId) query.set('batch_module_id', moduleId)
    navigate(`/classes/create?${query}`, { state: { backgroundLocation: location, batchModules: modules, batchModulesComplete: true } })
  }

  const openCreateFromRange = (start, end, allDay) => {
    if (!canCreate) return
    const chosenStart = allDay ? DEFAULT_START : `${pad(start.getHours())}:${pad(start.getMinutes())}`
    const chosenEnd = allDay || !end ? addMinutes(chosenStart, 60) : `${pad(end.getHours())}:${pad(end.getMinutes())}`
    const day = toDateKey(start)
    const range = { start: new Date(`${day}T${chosenStart}:00`), end: new Date(`${day}T${chosenEnd}:00`) }
    if ((!allDay && end && toDateKey(end) !== day) || !emptyCalendarRange(range.start, range.end, calendarRef.current?.getApi()?.getEvents() || [])) {
      setActionError('Choose an empty time slot within one day.')
      return
    }
    openCreate({ class_date: day, start_time: chosenStart, end_time: chosenEnd })
  }

  const editClass = (data) => {
    if (!data.canEdit || isClassLocked(data) || busy) return
    setSelectedClass(null)
    navigate(`/classes/${data.id}/edit`, { state: { backgroundLocation: location } })
  }

  const deleteClass = async (data) => {
    if (!data.canEdit || isClassLocked(data) || busy) return
    if (!await confirmClassDeletion(`${data.topic} · ${formatClassDate(data.dateKey)} at ${data.startTime}`)) return
    setUpdating(true)
    try {
      await api.delete(`/classes/${data.id}`)
      setSelectedClass(null)
      window.dispatchEvent(new Event('classes-updated'))
    } catch (err) { setActionError(err.response?.data?.message || 'Failed to delete class.') }
    finally { setUpdating(false) }
  }

  const postponeClass = async (data) => {
    if (!data.canEdit || isClassLocked(data) || busy) return
    if (!await confirmPostponement(data.topic)) return
    setUpdating(true)
    try {
      await api.post(`/classes/${data.id}/postpone`)
      setSelectedClass(null)
      window.dispatchEvent(new Event('classes-updated'))
    } catch (error) { setActionError(error.response?.data?.message || 'Failed to postpone class.') }
    finally { setUpdating(false) }
  }

  const allowMove = (drop, event) => {
    if (!permissions.manage || busy || movePending.current || !event.extendedProps.canEdit || isClassLocked(event.extendedProps)
      || event.extendedProps.isHoliday || event.extendedProps.status === 'cancelled') return false
    const payload = calendarMovePayload({ start: drop.start, end: drop.end, allDay: drop.allDay, extendedProps: event.extendedProps }, moduleId)
    const range = calendarPayloadRange(payload)
    return Boolean(range && !calendarMoveError(payload, event.extendedProps) && emptyCalendarRange(range.start, range.end, calendarRef.current?.getApi()?.getEvents() || [], event.id))
  }

  const saveMove = async (info) => {
    const payload = calendarMovePayload(info.event, moduleId)
    const range = calendarPayloadRange(payload)
    const problem = calendarMoveError(payload, info.event.extendedProps)
    if (!permissions.manage || busy || movePending.current || !info.event.extendedProps.canEdit
      || problem || !range || !emptyCalendarRange(range.start, range.end, calendarRef.current?.getApi()?.getEvents() || [], info.event.id)) {
      info.revert()
      setActionError(problem || 'Choose an empty time slot and wait for any previous move to finish.')
      return
    }
    if (sameCalendarSchedule(payload, info.event.extendedProps)) return
    movePending.current = true
    setActionError('')
    setPendingMove({ id: String(info.event.id), schedule: payload, phase: 'confirming' })
    setUpdating(true)
    try {
      const original = info.event.extendedProps
      const confirmed = await confirmAction(original.topic, {
        title: 'Reschedule class',
        subtitle: [original.moduleCode, /^\d+$/.test(original.batch) ? `Batch ${original.batch}` : original.batch, original.group].filter(Boolean).join(' · '),
        schedules: [
          { label: 'Current schedule', date: formatClassDate(original.dateKey, 'short'), time: `${toTime(original.start_time, DEFAULT_START)} – ${toTime(original.end_time, DEFAULT_END)}` },
          { label: 'New schedule', date: formatClassDate(payload.class_date, 'short'), time: `${payload.start_time} – ${payload.end_time}` },
        ],
      })
      if (!confirmed) {
        info.revert()
        return
      }
      setPendingMove({ id: String(info.event.id), schedule: payload, phase: 'saving' })
      const response = await api.post(`/classes/${info.event.id}/reschedule`, payload)
      const saved = response.data?.data
      if (!saved?.id || String(saved.id) !== String(info.event.id)) throw new Error('The server did not confirm the moved class. Refresh the calendar to check its time.')
      window.dispatchEvent(new CustomEvent('classes-updated', { detail: { class: saved } }))
    } catch (err) {
      info.revert()
      const validation = [...new Set(Object.values(err.response?.data?.errors || {}).flat())].join(' ')
      if (err.response?.data?.code === 'CLASS_SCHEDULE_CHANGED' && String(err.response.data.data?.id) === String(info.event.id)) {
        window.dispatchEvent(new CustomEvent('classes-updated', { detail: { class: err.response.data.data } }))
        setActionError(err.response.data.message)
      } else {
        setActionError(`${validation || err.response?.data?.message || err.message || 'The class could not be moved.'} Its original time has been restored.`)
      }
    } finally {
      setPendingMove(null)
      setUpdating(false)
      movePending.current = false
    }
  }

  const handleEventClick = useCallback((info) => {
    if (info.event.extendedProps.isHoliday) return
    classTriggerRef.current = info.el
    setSelectedClass(info.event.extendedProps)
  }, [])

  const handleDatesSet = useCallback(({ view }) => {
    setCalendarTitle(view.title)
    setActiveView(view.type)
    try {
      const date = toDateKey(view.calendar.getDate())
      localStorage.setItem(calendarMemoryKey, JSON.stringify({ date, view: view.type }))
    } catch {
      // Calendar navigation still works when browser storage is unavailable.
    }
  }, [calendarMemoryKey])

  const navigateCalendar = (action) => calendarRef.current?.getApi()?.[action]()
  const changeCalendarView = (view) => calendarRef.current?.getApi()?.changeView(view)

  const renderEventContent = useCallback(
    (eventInfo) => <CalendarEventContent eventInfo={eventInfo} showLocks={showClassLocks} />,
    [showClassLocks]
  )

  /* ---------- LOADING ---------- */
  if (loading) { return <Layout><PageSkeleton /></Layout> }

  /* ---------- UI ---------- */
  return (
    <Layout>
      <div className={`timetable-page compact-timetable${draggingClass ? ' timetable-dragging-class' : ''}`}>
        <div className="timetable-page-controls">
          <label className="timetable-module-filter">Batch module<Select aria-label="Calendar batch module" className="mt-1" value={moduleId} disabled={busy} onChange={(event) => { const params = new URLSearchParams(searchParams); if (event.target.value) params.set('batch_module_id', event.target.value); else params.delete('batch_module_id'); setSearchParams(params) }}><option value="">All assigned modules</option>{modules.map((module) => <option key={module.id} value={module.id}>Batch {module.batch?.batch_number || module.batch?.code || module.batch_id} - {withPhase(module.module?.name || module.module?.code, module.module)}</option>)}</Select></label>
          {permissions.create && <Button type="button" variant="primary" onClick={() => openCreate()} disabled={!canCreate}>Add class</Button>}
          {canCreate && activeView === 'listWeek' && <Button type="button" onClick={() => changeCalendarView(window.innerWidth < 768 ? 'timeGridDay' : 'timeGridWeek')}>Drag to create</Button>}
          <Button type="button" onClick={reload} disabled={busy || refreshing}>{busy ? 'Updating…' : refreshing ? 'Refreshing…' : 'Refresh'}</Button>
          <span className="timetable-class-count"><i aria-hidden="true" /><strong>{classes.length}</strong> {permissions.showDrafts ? 'classes' : 'published classes'}</span>
        </div>
        {permissions.showDrafts && <div className="timetable-calendar-help">{(permissions.manage || activeView === 'listWeek') && <span role={pendingMove ? 'status' : undefined} className={pendingMove ? 'timetable-saving-status' : undefined}>{pendingMove ? (pendingMove.phase === 'confirming' ? 'Confirm the proposed move to save it.' : 'Saving move and checking availability…') : activeView === 'listWeek' ? 'Select a class to view its details.' : 'Drag a class to an empty slot to reschedule.'}</span>}<span>Draft / Scheduled / Published / Conducted</span></div>}
        {error && <p role="status" className="timetable-calendar-error">{error}</p>}
        {actionError && <p role="alert" className="timetable-calendar-error">{actionError}</p>}

        {/* EMPTY STATE */}
        {!error && events.length === 0 && (
          <p className="timetable-empty-notice" role="status"><strong>{permissions.showDrafts ? 'No classes in this calendar.' : 'No published classes yet.'}</strong> {permissions.create ? 'Select an empty slot or use Add class to get started.' : 'You can still browse dates and holidays below.'}</p>
        )}

        {/* CALENDAR */}
        <Card className="timetable-calendar-card" aria-label="Timetable calendar">
          <div className="timetable-calendar-toolbar">
            <div className="timetable-calendar-navigation">
              <div className="flex shrink-0 items-center gap-1">
                <Button type="button" onClick={() => navigateCalendar('prev')} aria-label="Previous period" className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#7A0019]/25">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5"><path d="m15 18-6-6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </Button>
                <Button type="button" onClick={() => navigateCalendar('next')} aria-label="Next period" className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#7A0019]/25">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5"><path d="m9 18 6-6-6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </Button>
              </div>
              <Button type="button" onClick={() => navigateCalendar('today')} className="h-9 shrink-0 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#7A0019]/25">Today</Button>
              <h2 aria-live="polite" className="timetable-calendar-title">{calendarTitle}</h2>
            </div>
            <div role="group" aria-label="Calendar view" className="timetable-view-options">
              {VIEW_OPTIONS.map(({ type, label }) => (
                <Button key={type} type="button" onClick={() => changeCalendarView(type)} aria-pressed={activeView === type} className={`rounded-md px-3 py-1.5 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-[#7A0019]/25 ${activeView === type ? 'bg-white text-[#7A0019] shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
                  {label}
                </Button>
              ))}
            </div>
          </div>
          <div className="timetable-calendar">
            <FullCalendar
              ref={calendarRef}
              // Keep the current view mounted during class updates
              key={user.id}
              plugins={PLUGINS}
              initialView={initialView}
              initialDate={initialDate}
              headerToolbar={false}
              datesSet={handleDatesSet}
              events={calendarEvents}
              dayCellContent={(info) => <HolidayCalendarDay info={info} holidays={holidayNamesByDate} />}
              dayCellClassNames={(info) => holidayNamesByDate.has(toDateKey(info.date)) ? ['holiday-calendar-day'] : []}
              dayHeaderContent={(info) => <HolidayCalendarHeader info={info} holidays={holidayNamesByDate} />}
              dayHeaderClassNames={(info) => holidayNamesByDate.has(toDateKey(info.date)) ? ['holiday-calendar-header'] : []}
              eventContent={renderEventContent}
              eventClassNames={(info) => info.event.extendedProps.isSaving ? ['timetable-event-saving'] : info.isMirror ? [info.event.id ? 'timetable-drag-preview' : 'timetable-selection-preview'] : []}
              eventClick={handleEventClick}
              /* sizing */
              height="auto"
              noEventsContent="No classes scheduled for this week."
              /* time grid */
              nowIndicator
              nowIndicatorContent={CalendarNowIndicator}
              slotMinTime={slotMinTime}
              slotMaxTime={slotMaxTime}
              scrollTime={slotMinTime}
              slotDuration="00:30:00"
              snapDuration="00:15:00"
              slotLabelInterval="01:00:00"
              slotEventOverlap={false}
              allDaySlot={false}
              /* events */
              eventDisplay="block"
              eventMinHeight={28}
              dayMaxEvents
              moreLinkClick="popover"
              /* behaviour */
              editable={permissions.manage && !busy}
              eventDurationEditable={false}
              eventDragMinDistance={5}
              eventLongPressDelay={250}
              dragRevertDuration={150}
              fixedMirrorParent={document.body}
              dragScroll
              selectable={canCreate}
              selectMirror
              selectMinDistance={5}
              dateClick={(info) => openCreateFromRange(info.date, null, info.allDay)}
              select={(info) => { openCreateFromRange(info.start, info.end, info.allDay); calendarRef.current?.getApi()?.unselect() }}
              selectOverlap={(event) => Boolean(event.extendedProps.isHoliday)}
              selectAllow={(info) => !busy && !isPastClassDate(toDateKey(info.start)) && (info.allDay || toDateKey(info.start) === toDateKey(new Date(info.end.getTime() - 1)))}
              eventAllow={allowMove}
              eventDrop={saveMove}
              eventDragStart={() => setDraggingClass(true)}
              eventDragStop={() => setDraggingClass(false)}
              eventDidMount={({ event, el, isMirror }) => { if (!isMirror && !event.extendedProps.isHoliday) { el.style.setProperty('--class-accent', event.borderColor || '#9b3b51'); el.setAttribute('role', 'button'); el.tabIndex = 0; el.setAttribute('aria-label', event.title + '. View class details.'); el.onkeydown = (key) => { if (key.key === 'Enter' || key.key === ' ') { key.preventDefault(); classTriggerRef.current = el; setSelectedClass(event.extendedProps) } } } }}
              weekends
              /* formatting */
              dayHeaderFormat={{
                weekday: 'short',
                day: 'numeric',
              }}
              views={{
                dayGridMonth: { dayHeaderFormat: { weekday: 'short' } },
                timeGridWeek: { eventMaxStack: 1 },
                timeGridDay: { eventMaxStack: 2 },
              }}
              slotLabelFormat={{
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              }}
              eventTimeFormat={{
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              }}
            />
          </div>
        </Card>

        {selectedClass && (
          <CalendarClassDetails details={{ ...selectedClass, canEdit: selectedClass.canEdit && !isClassLocked(selectedClass), date: selectedClass.dateKey, start: selectedClass.startTime, end: selectedClass.endTime }} triggerRef={classTriggerRef} onClose={closeModal} onEdit={editClass} onDelete={deleteClass} onPostpone={postponeClass} busy={busy} showLocks={showClassLocks} />
        )}
      </div>
    </Layout>
  )
}

export default TimetableCalendar
