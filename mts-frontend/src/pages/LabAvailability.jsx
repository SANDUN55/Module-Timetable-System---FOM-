import HolidayCalendarHeader from '../components/HolidayCalendarHeader'
import CalendarNowIndicator from '../components/CalendarNowIndicator'
import './TimetableCalendar.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import FullCalendar from '@fullcalendar/react'
import timeGridPlugin from '@fullcalendar/timegrid'
import Layout from '../components/Layout'
import Select from '../components/ui/Select'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import { labLabel } from '../utils/laboratories'
import api from '../api/axios'
import { dateKey, formatClassDate } from '../utils/timetable'
import './LabAvailability.css'

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const minute = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const time = (value) => value?.slice(0, 5)

export default function LabAvailability() {
  const [master, setMaster] = useState({ retry: -1, labs: [], error: '' })
  const [holidays, setHolidays] = useState(new Map())
  useEffect(() => {
    const controller = new AbortController()
    api.get('/public/holidays', { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return
      const names = new Map()
      ;(data.data || []).forEach((holiday) => {
        const key = dateKey(holiday.holiday_date)
        names.set(key, [...(names.get(key) || []), holiday.title])
      })
      setHolidays(names)
    }).catch(() => {})
    return () => controller.abort()
  }, [])
  const [labId, setLabId] = useState('')
  const [date, setDate] = useState(today)
  const [view, setView] = useState('day')
  const [result, setResult] = useState({ key: '', data: null, error: '' })
  const [retry, setRetry] = useState(0)
  const masterLoading = master.retry !== retry
  const labs = masterLoading ? [] : master.labs
  const masterError = masterLoading ? '' : master.error
  const calendar = useRef(null)
  const key = `${labId}|${date}|${view}|${retry}`
  const data = result.key === key ? result.data : null
  const error = result.key === key ? result.error : ''
  const loading = Boolean(labId && date && result.key !== key)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/laboratories', { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setMaster({ retry, labs: data.data || [], error: '' })
    }).catch((error) => {
      if (!controller.signal.aborted) setMaster({ retry, labs: [], error: error.response?.data?.message || 'Could not load laboratories. Please retry.' })
    })
    return () => controller.abort()
  }, [retry])

  useEffect(() => {
    if (!labId || !date) return
    const controller = new AbortController()
    api.get(`/laboratories/${labId}/availability`, { signal: controller.signal, params: { date, view } })
      .then(({ data }) => { if (!controller.signal.aborted) setResult({ key, data: data.data, error: '' }) })
      .catch((error) => { if (!controller.signal.aborted) setResult({ key, data: null, error: error.response?.data?.message || 'Could not load availability. Please retry.' }) })
    return () => controller.abort()
  }, [labId, date, view, key])

  useEffect(() => {
    if (data) calendar.current?.getApi().changeView(view === 'week' ? 'timeGridWeek' : 'timeGridDay', date)
  }, [data, view, date])

  const events = useMemo(() => (data?.days || []).flatMap((day) => [
    ...day.periods.filter((period) => period.available).map((period, index) => ({
      id: `free-${day.date}-${index}`, title: 'Available', start: `${day.date}T${period.start_time}`,
      end: `${day.date}T${period.end_time}`, classNames: ['lab-event-free'],
    })),
    ...day.bookings.map((booking) => ({ id: booking.id, title: booking.label,
      start: `${day.date}T${booking.start_time}`, end: `${day.date}T${booking.end_time}`,
      classNames: ['lab-event-booked'], extendedProps: { booking },
    })),
  ]), [data])
  const bookings = (data?.days || []).reduce((sum, day) => sum + day.bookings.length, 0)
  const freeMinutes = (data?.days || []).flatMap((day) => day.periods).filter((period) => period.available)
    .reduce((sum, period) => sum + minute(period.end_time) - minute(period.start_time), 0)
  const moveDate = (direction) => {
    const next = new Date(`${date || today()}T12:00:00`)
    next.setDate(next.getDate() + direction * (view === 'week' ? 7 : 1))
    setDate(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`)
  }

  return <Layout><div className="lab-availability space-y-5">
    <div className="lab-heading"><div><p className="lab-eyebrow">Spaces & scheduling</p><h1>Lab Availability</h1>
      <p>Find a free laboratory and plan your next session.</p></div>
      <div className="lab-legend"><span><i className="lab-key-free" />Available</span><span><i className="lab-key-booked" />Booked</span></div>
    </div>
    <Card className="lab-controls">
      <div><label htmlFor="availability-laboratory">Laboratory</label><Select id="availability-laboratory" value={labId} disabled={masterLoading}
        onChange={(event) => setLabId(event.target.value)}>
        <option value="">{masterLoading ? 'Loading laboratories…' : 'Select a laboratory'}</option>
        {labs.map((lab) => <option key={lab.id} value={lab.id}>{labLabel(lab)}{lab.is_active ? '' : ' (inactive)'}</option>)}
      </Select></div>
      <div><label htmlFor="availability-date">Date</label><input id="availability-date" type="date" value={date} required onChange={(event) => setDate(event.target.value)} /></div>
      <div className="lab-view-toggle" role="group" aria-label="Availability view">
        {['day', 'week'].map((option) => <button key={option} type="button" aria-pressed={view === option} onClick={() => setView(option)}>{option === 'day' ? 'Daily' : 'Weekly'}</button>)}
      </div>
    </Card>
    {masterError && <Card className="p-5"><p role="alert">{masterError}</p><Button onClick={() => setRetry((n) => n + 1)}>Retry</Button></Card>}
    {!masterLoading && !masterError && labs.length === 0 && <Card className="lab-empty"><h2>No laboratories found</h2><p>Laboratories will appear here when they are available in the laboratory directory.</p></Card>}
    {!labId && !masterError && <Card className="lab-empty"><span aria-hidden="true">◷</span><h2>Choose a laboratory to begin</h2><p>Select a laboratory and date to see booked sessions and available time slots.</p></Card>}
    {labId && !date && <p role="status">Choose a date to check availability.</p>}
    {loading && <Card className="lab-empty" role="status"><div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#7A0019] border-r-transparent" /><p>Loading laboratory availability…</p></Card>}
    {error && <Card className="p-5"><p role="alert">{error}</p><Button onClick={() => setRetry((n) => n + 1)}>Retry availability</Button></Card>}
    {data && <>
      <div className="lab-summary">
        <Card><span>Selected laboratory</span><strong>{data.laboratory.name}</strong><small>{data.laboratory.capacity} seats · {data.timezone}</small></Card>
        <Card><span>Available time</span><strong>{Math.floor(freeMinutes / 60)}h {freeMinutes % 60}m</strong><small>{view === 'week' ? 'Across the selected week' : 'During operating hours'}</small></Card>
        <Card><span>Reservations</span><strong>{bookings}</strong><small>{time(data.opens_at)}–{time(data.closes_at)} operating hours</small></Card>
      </div>
      {!data.laboratory.is_active && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This laboratory is inactive. Existing reservations are shown for reference; new bookings are unavailable.</p>}
      <Card className="lab-calendar-card">
        <div className="lab-calendar-toolbar"><h2>{view === 'week' ? `${formatClassDate(data.starts_on)} – ${formatClassDate(data.ends_on)}` : formatClassDate(date, true)}</h2>
          <div><Button type="button" onClick={() => moveDate(-1)} aria-label={view === 'week' ? 'Previous week' : 'Previous day'}>←</Button>
            <Button type="button" onClick={() => setDate(today())}>Today</Button>
            <Button type="button" onClick={() => moveDate(1)} aria-label={view === 'week' ? 'Next week' : 'Next day'}>→</Button>
            <Button type="button" onClick={() => setRetry((n) => n + 1)} aria-label="Refresh availability">Refresh</Button></div></div>
        <div className={`lab-calendar-scroll ${view === 'week' ? 'lab-week' : ''}`}>
          <FullCalendar ref={calendar} plugins={[timeGridPlugin]} initialView={view === 'week' ? 'timeGridWeek' : 'timeGridDay'}
            initialDate={date} firstDay={1} headerToolbar={false} allDaySlot={false} events={events}
            slotMinTime={minStart(data)} slotMaxTime={maxEnd(data)} scrollTime={data.opens_at} height="auto"
            slotDuration="00:30:00" slotLabelInterval="01:00" nowIndicator nowIndicatorContent={CalendarNowIndicator} editable={false}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            dayHeaderContent={(info) => <HolidayCalendarHeader info={info} holidays={holidays} />}
            dayHeaderFormat={{ weekday: 'short', day: 'numeric', month: 'short' }} />
        </div>
      </Card>
      <Card className="lab-session-list"><h2>Time slots</h2><p className="text-sm text-slate-500">Free intervals account for every reservation, including existing laboratory bookings.</p>
        <div className="lab-day-list">{data.days.map((day) => <section key={day.date}><h3>{formatClassDate(day.date)}</h3>
          {!day.bookings.length && <p className="text-sm text-slate-500">No bookings for this date.</p>}
          {day.bookings.map((booking) => <div className="lab-slot lab-slot-booked" key={booking.id}><time>{time(booking.start_time)}–{time(booking.end_time)}</time>
            <div><strong>{booking.label}</strong>{booking.class && <small>{[booking.class.module, booking.class.batch, booking.class.status].filter(Boolean).join(' · ')}</small>}</div><span>Booked</span></div>)}
          {day.periods.filter((period) => period.available).map((period) => <div className="lab-slot lab-slot-free" key={period.start_time}><time>{time(period.start_time)}–{time(period.end_time)}</time><strong>Available</strong></div>)}
        </section>)}</div>
      </Card>
    </>}
  </div></Layout>
}

// Include reservations outside regular hours so historical bookings stay visible.
function minStart(data) { return data.days.flatMap((day) => day.bookings).reduce((start, booking) => booking.start_time < start ? booking.start_time : start, data.opens_at) }
function maxEnd(data) { return data.days.flatMap((day) => day.bookings).reduce((end, booking) => booking.end_time > end ? booking.end_time : end, data.closes_at) }
