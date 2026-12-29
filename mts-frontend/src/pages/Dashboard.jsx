import { withPhase } from '../utils/moduleLabel.js'
﻿import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import { PageSkeleton } from '../components/ui/Skeleton'
import Layout from '../components/Layout'
import FacultyTeachingHours from '../components/FacultyTeachingHours'
import LecturerHoursOverview from '../components/LecturerHoursOverview'
import LecturerWeekChart from '../components/LecturerWeekChart'
import HomeTodayCard from '../components/HomeTodayCard'
import { AdminDraftClasses, AdminQuickActions } from '../components/AdminDashboardCards'
import { BannerArtwork } from '../components/HomeBannerArtwork'
import { NavGlyph } from '../components/AppSidebar'
import useAuth from '../hooks/useAuth'
import { getRoleId, getRoleName } from '../utils/auth'
import { dashboardClassLabel, dashboardProfile, dashboardRequests, dashboardSummary } from '../utils/dashboard'
import { classCountdown } from '../utils/publicClassSchedule'
import { classTime, formatClassDate, lecturerNames } from '../utils/timetable'
import { departmentColor, departmentStyle } from '../utils/departmentColors'
import './Dashboard.css'
import './LecturerDashboard.css'
import './StudentDashboard.css'
import './AdminDashboard.css'
import './TimetableManagerDashboard.css'

const emptyData = { classes: null, modules: null, batches: null, timezone: 'Asia/Colombo', clockOffset: 0 }

function PanelHeading({ icon, title, description, to, link = 'View all' }) {
  return <div className="dashboard-panel-heading"><div><h2><NavGlyph name={icon} />{title}</h2><p>{description}</p></div>{to && <Link to={to}>{link}<span aria-hidden="true">↗︎</span></Link>}</div>
}

function LecturerNextClass({ item, unavailable, now, to }) {
  const label = item && dashboardClassLabel(item)
  const live = item && item.status !== 'draft' && classCountdown(item.timing, now, item.status).state === 'live'
  return <Card className="dashboard-panel lecturer-next-panel">
    <div className="lecturer-next-cover">
      <div className="lecturer-next-heading"><span><NavGlyph name="clock" />UP NEXT</span>{item && <span className="lecturer-next-state" data-status={item.status} data-live={live}>{item.status === 'draft' ? 'Draft' : live ? 'In progress' : 'Upcoming'}</span>}</div>
      <span className="lecturer-next-cover-icon" aria-hidden="true"><NavGlyph name="book" /></span>
    </div>
    {unavailable ? <div className="lecturer-next-copy"><h2>Schedule unavailable</h2><p>Use Try again to reload your next class.</p></div> : label ? <div className="lecturer-next-copy"><h2>{label.title}</h2><p className="lecturer-next-date">{formatClassDate(item.class_date)} · {label.time}</p><span className="lecturer-next-batch">{label.batch}</span><p>{label.module}</p><div className="lecturer-next-venue"><NavGlyph name="calendar" />{item.venue || 'Venue to be announced'}</div></div> : <div className="lecturer-next-copy"><h2>Your schedule is clear</h2><p>Your next assigned class will appear here.</p></div>}
    <Link className="lecturer-next-link" to={to}>{label ? 'Open module timetable' : 'View my classes'}<span aria-hidden="true">↗︎</span></Link>
  </Card>
}

function StudentNextLecture({ item, unavailable, to }) {
  const label = item && dashboardClassLabel(item)
  const lecturers = lecturerNames(item?.staff)
  const end = classTime(item?.end_time)
  const date = item && new Date(`${item.class_date}T12:00:00`)
  return <aside className="dashboard-student-next" aria-labelledby="student-next-lecture-title" aria-live="polite">
    <header className="student-next-heading"><p className="dashboard-student-next-label"><NavGlyph name="clock" />NEXT LECTURE</p>{label && <span className="student-next-status"><i aria-hidden="true" />Upcoming</span>}</header>
    {unavailable ? <><h3 id="student-next-lecture-title">Next lecture unavailable</h3><p className="dashboard-student-next-description">Refresh to reload your batch timetable.</p></>
      : label ? <>
        <div className="student-next-body">
          <time className="dashboard-student-next-date" dateTime={item.class_date} aria-label={formatClassDate(item.class_date, true)} title={formatClassDate(item.class_date, true)}><strong>{date.getDate()}</strong><span>{date.toLocaleDateString('en-GB', { month: 'short' })}</span></time>
          <div className="student-next-copy"><h3 id="student-next-lecture-title" title={label.title}>{label.title}</h3><p className="dashboard-student-next-module" title={`${label.batch} · ${label.module}`}>{label.batch} · {label.module}</p><p className="dashboard-student-next-time" title="Sri Lanka time"><NavGlyph name="clock" />{label.time}{end && ` – ${end}`}<span className="sr-only">Sri Lanka time</span></p></div>
        </div>
        <dl className="dashboard-student-next-details">
          <div><dt><NavGlyph name="book" /><span className="sr-only">Venue</span></dt><dd>{item.venue || 'Venue to be announced'}</dd></div>
          {lecturers.length > 0 && <div><dt><NavGlyph name="staff" /><span className="sr-only">{lecturers.length === 1 ? 'Lecturer' : 'Lecturers'}</span></dt><dd>{lecturers.join(', ')}</dd></div>}
        </dl>
      </> : <><h3 id="student-next-lecture-title">No upcoming lectures</h3><p className="dashboard-student-next-description">Your next published class will appear here.</p></>}
    <Link className="dashboard-student-next-link" to={to}>{label ? 'Open timetable' : 'View batch calendar'}<span aria-hidden="true">↗︎</span></Link>
  </aside>
}

function Dashboard() {
  const { user } = useAuth()
  const roleId = getRoleId(user)
  const profile = dashboardProfile(roleId)
  const isModuleChair = roleId === 4
  const isLecturer = profile.kind === 'lecturer'
  const isStudent = profile.kind === 'representative'
  const isAdmin = profile.kind === 'admin'
  const isTimetableManager = profile.kind === 'scheduler'
  const WelcomeHeading = isLecturer || isAdmin ? 'h1' : 'h2'
  const [refresh, setRefresh] = useState(0)
  const [studentScheduleView, setStudentScheduleView] = useState('upcoming')
  const [result, setResult] = useState({ key: null, data: emptyData, failures: [] })
  const [clock, setClock] = useState(Date.now)
  const loadKey = `${user?.id}:${roleId}:${refresh}`
  const loading = result.key !== loadKey
  const data = result.data
  const now = clock + data.clockOffset

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      const requests = dashboardRequests(roleId)
      const responses = await Promise.allSettled(requests.map(([, path]) => api.get(path, { signal: controller.signal })))
      if (controller.signal.aborted) return
      const next = { ...emptyData }
      const failures = []
      responses.forEach((response, index) => {
        const name = requests[index][0]
        if (response.status === 'rejected') { failures.push(name); return }
        const payload = response.value.data?.data
        if (name === 'public') {
          next.classes = Array.isArray(payload?.upcoming_classes) ? payload.upcoming_classes : []
          next.modules = Array.isArray(payload?.batch_modules) ? payload.batch_modules : []
          next.batches = Array.isArray(payload?.batches) ? payload.batches : []
          next.timezone = payload?.timezone || 'Asia/Colombo'
          const serverTime = Date.parse(payload?.server_time)
          next.clockOffset = Number.isFinite(serverTime) ? serverTime - Date.now() : 0
        } else next[name] = Array.isArray(payload) ? payload : []
      })
      setResult({ key: loadKey, data: next, failures })
    }
    load()
    return () => controller.abort()
  }, [roleId, loadKey])

  const summary = dashboardSummary(data, roleId, now)
  const schedule = isStudent ? (studentScheduleView === 'today' ? summary.todayClasses : summary.upcoming).slice(0, 5)
    : summary.todayClasses.length ? summary.todayClasses.slice(0, 5) : summary.upcoming.slice(0, 5)
  const scheduleTitle = isStudent ? 'Your schedule' : summary.todayClasses.length || !summary.upcoming.length ? "Today's schedule" : 'Coming up next'
  const scheduleViews = [{ key: 'upcoming', label: 'Upcoming', count: summary.upcoming.length }, { key: 'today', label: 'Today', count: summary.todayClasses.length }]
  const classListPath = profile.kind === 'public' ? '/#upcoming-title' : profile.kind === 'representative' ? '/my-classes' : '/classes'
  const modulePath = (id) => profile.kind === 'public' ? `/public/calendar?batch_module_id=${id}` : `/batch-modules/${id}/timetable`
  const nextLabel = summary.next && dashboardClassLabel(summary.next)
  const nextAssignmentId = summary.next?.batch_module_id || summary.next?.batch_module?.id || summary.next?.batchModule?.id
  const nextStudentLecture = summary.upcoming[0] || null
  const nextStudentLabel = nextStudentLecture && dashboardClassLabel(nextStudentLecture)
  const nextStudentAssignmentId = nextStudentLecture?.batch_module_id || nextStudentLecture?.batch_module?.id || nextStudentLecture?.batchModule?.id
  const maxDayCount = Math.max(1, ...summary.week.map((day) => day.count))
  const attention = profile.kind === 'representative' ? summary.pendingReports : summary.drafts
  const hasAttentionPanel = ['scheduler', 'representative'].includes(profile.kind)

  if (profile.kind === 'dean') return <Layout><FacultyTeachingHours compact /></Layout>

  return <Layout>
    <div className={`role-dashboard${isLecturer ? ' lecturer-dashboard' : isStudent ? ' student-dashboard' : isAdmin ? ' admin-dashboard' : isTimetableManager ? ' timetable-manager-dashboard' : ''}`}>
      {(isAdmin || isTimetableManager || isStudent || isLecturer || isModuleChair) && <div className="dashboard-page-heading"><div><h1>Welcome back, {isLecturer ? <span className="lecturer-welcome-name">{user?.name || 'University user'}</span> : user?.name || 'University user'}</h1><p>{getRoleName(user)}</p></div>{(isTimetableManager || isStudent || isLecturer) && <Button size="compact" disabled={loading} onClick={() => setRefresh((value) => value + 1)}><NavGlyph name="clock" />{loading ? 'Loading...' : 'Refresh'}</Button>}</div>}
      {!isLecturer && !isAdmin && !isTimetableManager && !isStudent && !isModuleChair && <div className="dashboard-page-heading"><div><p className="dashboard-eyebrow">YOUR WORKSPACE</p><h1>Dashboard</h1><p>{isStudent ? loading ? 'Loading your next lecture…' : data.classes === null ? 'Your next lecture is currently unavailable.' : nextStudentLabel ? <>Next lecture: <strong>{nextStudentLabel.title}</strong></> : 'No upcoming lectures scheduled.' : <>{formatClassDate(summary.today, true)} <span>· Sri Lanka time</span></>}</p></div><Button size="compact" disabled={loading} onClick={() => setRefresh((value) => value + 1)}><NavGlyph name="clock" />{loading ? 'Loading…' : 'Refresh'}</Button></div>}
      {loading ? <PageSkeleton label="Loading your dashboard…" /> : <>
        {result.failures.length > 0 && <div className="dashboard-data-warning" role="status"><span>Some dashboard information could not be loaded. Unavailable totals are shown as —.</span><Button size="compact" onClick={() => setRefresh((value) => value + 1)}>Try again</Button></div>}
        {!isAdmin && !isTimetableManager && !isStudent && !isLecturer && !isModuleChair && <section className="dashboard-welcome" aria-labelledby="dashboard-welcome-title">
          {isLecturer && <BannerArtwork />}
          <div className="dashboard-welcome-copy">{!isLecturer && <span className="dashboard-role-badge">{getRoleName(user)}</span>}<p className="dashboard-greeting">Welcome back, {user?.name || 'University user'}</p><WelcomeHeading id="dashboard-welcome-title">{isLecturer ? <>Your teaching day,<span>organised.</span></> : profile.headline}</WelcomeHeading><p className="dashboard-welcome-description">{profile.description}</p><div className="dashboard-welcome-actions"><Button as={Link} to={profile.primary.path} variant="primary"><NavGlyph name={profile.primary.icon} />{profile.primary.label}<span aria-hidden="true">↗︎</span></Button>{isLecturer && <Button as={Link} to="/classes" className="lecturer-secondary-action"><NavGlyph name="book" />My classes</Button>}{isStudent && <Button as={Link} to="/timetable" className="student-secondary-action"><NavGlyph name="calendar" />My calendar</Button>}{isAdmin && <><Button as={Link} to="/classes/create" className="admin-secondary-action"><NavGlyph name="book" />Add class</Button><Button type="button" className="admin-secondary-action" disabled={loading} onClick={() => setRefresh((value) => value + 1)}><NavGlyph name="clock" />Refresh</Button></>}</div></div>
          {isLecturer ? <HomeTodayCard today={summary.today} timezone={data.timezone} /> : isStudent ? <StudentNextLecture item={nextStudentLecture} unavailable={data.classes === null} to={nextStudentAssignmentId ? modulePath(nextStudentAssignmentId) : '/timetable'} /> : isAdmin ? null : <div className="dashboard-next"><p className="dashboard-next-label"><NavGlyph name="clock" />UP NEXT</p>{data.classes === null ? <><h3>Schedule unavailable</h3><p>Try refreshing your dashboard.</p></> : nextLabel ? <><p className="dashboard-next-time">{formatClassDate(summary.next.class_date)} · {nextLabel.time}</p><h3>{nextLabel.title}</h3><p>{nextLabel.batch} · {nextLabel.module}</p><span className="dashboard-next-venue"><NavGlyph name="calendar" />{summary.next.venue || 'Venue to be announced'}</span></> : <><h3>{profile.kind === 'public' ? 'No more classes today' : 'Your schedule is clear'}</h3><p>{profile.kind === 'public' ? 'Explore published batch and module calendars below.' : 'New classes will appear here when they are scheduled.'}</p></>}</div>}
        </section>}

        {isLecturer && <div className="lecturer-charts-row"><LecturerHoursOverview key={`${user?.id}:${roleId}`} refreshKey={refresh} /><LecturerWeekChart week={summary.week} today={summary.today} unavailable={data.classes === null} /></div>}

        <div className="dashboard-metrics">{summary.metrics.map((metric, index) => <Card key={metric.label} as={Link} to={metric.path} className="dashboard-stat" data-tone={index}><div><span>{metric.label}</span><strong>{metric.value ?? '—'}</strong></div><span className="dashboard-stat-icon"><NavGlyph name={metric.icon} /></span><span className="dashboard-stat-link" aria-hidden="true">↗︎</span></Card>)}</div>

        <div className="dashboard-content-grid">
          <div className="dashboard-main-column">
            {isAdmin ? <AdminQuickActions actions={profile.actions} /> : <Card className="dashboard-panel"><PanelHeading icon="calendar" title={scheduleTitle} description={isStudent ? studentScheduleView === 'today' ? 'Your published classes for today.' : 'Your next published classes, in order.' : profile.kind === 'public' ? 'Published classes across active batches.' : 'Classes within your assigned timetable.'} to={isStudent ? '/timetable' : classListPath} link={isStudent ? 'Open calendar' : 'View all'} />
              {isStudent && <div className="student-schedule-tabs" role="group" aria-label="Class schedule">{scheduleViews.map((view) => <button key={view.key} type="button" aria-pressed={studentScheduleView === view.key} onClick={() => setStudentScheduleView(view.key)}>{view.label}<span>{data.classes === null ? '—' : view.count}</span></button>)}</div>}
              {data.classes === null ? <EmptyState title="Schedule unavailable" description="Refresh to try loading your classes again." /> : schedule.length ? <ul className="dashboard-schedule">{schedule.map((item) => {
                const label = dashboardClassLabel(item)
                const countdown = classCountdown(item.timing, now, item.status)
                const status = item.status === 'draft' ? 'Draft' : countdown.state === 'live' ? 'In progress' : countdown.state === 'finished' ? 'Finished' : item.status === 'scheduled' ? 'Scheduled' : 'Published'
                const assignmentId = item.batch_module_id || item.batch_module?.id || item.batchModule?.id
                return <li key={item.id}><Link to={assignmentId ? modulePath(assignmentId) : classListPath}><div className="dashboard-class-time"><strong>{label.time}</strong><span>{formatClassDate(item.class_date)}</span></div><div className="dashboard-class-copy"><h3>{label.title}</h3><p>{label.batch} · {label.module}</p><span>{item.venue || 'Venue to be announced'}</span></div><span className="dashboard-class-status" data-state={countdown.state} data-status={item.status}>{status}</span><span className="dashboard-row-arrow" aria-hidden="true">↗︎</span></Link></li>
              })}</ul> : <EmptyState title={isStudent && studentScheduleView === 'today' ? 'No classes today' : profile.kind === 'public' ? 'No published classes today' : 'No upcoming classes'} description={isStudent ? studentScheduleView === 'today' ? 'Switch to Upcoming to see what’s next for your batch.' : 'New classes will appear when your module timetable is published.' : 'Explore your module calendars for more timetable details.'} />}
            </Card>}

            {profile.kind !== 'public' && !isLecturer && <Card className="dashboard-panel"><PanelHeading icon="clock" title="The next 7 days" description="A quick look at the classes on your schedule." to="/timetable" link="Open calendar" />{data.classes === null ? <EmptyState title="Summary unavailable" description="Refresh to try loading your timetable." /> : <div className="dashboard-week" aria-label="Number of scheduled classes over the next seven days">{summary.week.map((day) => <div key={day.key} className="dashboard-week-day" data-today={day.key === summary.today}><strong>{day.count}</strong><div className="dashboard-week-track"><span style={{ height: `${day.count ? 12 + (day.count / maxDayCount) * 48 : 4}px` }} /></div><span>{day.label}</span></div>)}</div>}</Card>}

            <Card className="dashboard-panel"><PanelHeading icon="layers" title={profile.kind === 'admin' ? 'Batch modules' : profile.kind === 'public' ? 'Explore modules' : isLecturer ? 'Teaching modules' : 'Your modules'} description={profile.kind === 'public' ? 'Open a published module timetable.' : 'Jump straight to a module calendar.'} to={profile.kind === 'public' ? '/#available-modules-title' : '/batch-modules'} />{data.modules === null ? <EmptyState title="Modules unavailable" description="Refresh to try loading your modules." /> : data.modules.length ? <div className="dashboard-module-list">{data.modules.slice(0, 4).map((item) => <Link key={item.id} to={modulePath(item.id)} data-tone={Number(item.batch?.id || 0) % 4} data-department-color={departmentColor(item) || undefined} style={departmentStyle(departmentColor(item))}><span className="dashboard-module-icon"><NavGlyph name="book" /></span><div><h3>{item.module?.name || 'Module'}</h3><p>{item.batch?.batch_number != null ? `Batch ${item.batch.batch_number}` : item.batch?.code || 'Batch'} · {withPhase(item.module?.code || 'Module', item.module)}</p></div><span aria-hidden="true">↗︎</span></Link>)}</div> : <EmptyState title={profile.kind === 'public' ? 'No modules available' : 'No assigned modules yet'} description="Modules will appear here when they become available to your account." />}</Card>
          </div>

          <div className="dashboard-side-column">
            {isAdmin && <AdminDraftClasses items={summary.drafts} unavailable={data.classes === null} />}
            {isLecturer && <LecturerNextClass item={summary.next} unavailable={data.classes === null} now={now} to={nextAssignmentId ? modulePath(nextAssignmentId) : '/classes'} />}
            {!isAdmin && <Card className="dashboard-panel"><PanelHeading icon="grid" title="Quick actions" description="The tools you need for your role." /><div className="dashboard-actions">{profile.actions.map((action) => <Link key={action.path} to={action.path}><span><NavGlyph name={action.icon} /></span><div><h3>{action.label}</h3><p>{action.description}</p></div><span className="dashboard-row-arrow" aria-hidden="true">↗︎</span></Link>)}</div></Card>}
            {hasAttentionPanel ? <Card className="dashboard-panel dashboard-attention"><PanelHeading icon={profile.kind === 'representative' ? 'check' : 'clock'} title={profile.kind === 'representative' ? 'Class confirmations' : 'Draft classes'} description={profile.kind === 'representative' ? 'Completed classes awaiting your confirmation.' : 'Classes still being prepared for the timetable.'} />{data.classes === null ? <p className="dashboard-panel-message">Refresh to load this summary.</p> : <><div className="dashboard-attention-total"><strong>{attention.length}</strong><span>{profile.kind === 'representative' ? 'awaiting confirmation' : 'draft classes'}</span></div>{attention.length ? <ul className="dashboard-attention-list">{attention.slice(0, 3).map((item) => <li key={item.id}><strong>{dashboardClassLabel(item).title}</strong><span>{formatClassDate(item.class_date)} · {dashboardClassLabel(item).batch}</span></li>)}</ul> : <p className="dashboard-panel-message">{profile.kind === 'representative' ? 'Your class confirmations are up to date.' : 'There are no draft classes in your workspace.'}</p>}<Button as={Link} to={profile.kind === 'representative' ? '/my-classes' : '/classes'} size="compact">{profile.kind === 'representative' ? 'Review confirmations' : 'Review classes'}<span aria-hidden="true">↗︎</span></Button></>}</Card> : profile.kind === 'public' && <Card className="dashboard-panel dashboard-access"><span className="dashboard-module-icon"><NavGlyph name="book" /></span><h2>Published timetable access</h2><p>Your dashboard shows published timetables. Contact your administrator for scheduling or assignment changes.</p><Button as={Link} to="/" size="compact">Browse all timetables</Button></Card>}
            <Link className="dashboard-public-link" to="/"><NavGlyph name="home" /><div><strong>Public timetable</strong><span>Explore all active batches and modules.</span></div><span aria-hidden="true">↗︎</span></Link>
          </div>
        </div>
      </>}
    </div>
  </Layout>
}

export default Dashboard
