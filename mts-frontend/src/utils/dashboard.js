import { withPhase } from './moduleLabel.js'
import { classTime, dateKey } from './timetable.js'
import { classTiming, timetableClassDate, timetableDate } from './publicClassSchedule.js'

const action = (path, label, description, icon) => ({ path, label, description, icon })
const publicActions = [
  action('/', 'Explore timetables', 'Browse every published batch timetable.', 'home'),
  action('/#available-modules-title', 'Explore modules', 'Find a module and its published calendar.', 'book'),
  action('/#upcoming-title', "Today's classes", 'See today’s schedule in Sri Lanka time.', 'clock'),
]
const profiles = {
  1: { kind: 'admin', headline: 'Your academic overview', description: 'Keep academic setup, assignments and published timetables moving.', primary: action('/classes', 'Manage classes', '', 'calendar') },
  2: { kind: 'admin', headline: 'Your academic overview', description: 'Keep academic setup, assignments and published timetables moving.', primary: action('/classes', 'Manage classes', '', 'calendar') },
  3: { kind: 'dean', headline: 'Faculty teaching oversight', description: 'Review confirmed teaching hours and manage academic assignments.', primary: action('/lecture-hours', 'Teaching hours reports', '', 'clock') },
  4: { kind: 'chair', headline: 'Your module overview', description: 'Explore available modules and keep track of their published timetables.', primary: action('/batch-modules', 'My modules', '', 'layers') },
  5: { kind: 'scheduler', headline: 'Make room for a well-planned week', description: 'Plan classes for your assigned modules and keep your schedule organised.', primary: action('/classes/create', 'Add a class', '', 'book') },
  6: { kind: 'lecturer', headline: 'Your teaching day, organised', description: 'See what you’re teaching, where to be and what’s coming next.', primary: action('/timetable', 'Open my calendar', '', 'calendar') },
  7: { kind: 'representative', headline: 'Your batch, in focus', description: 'Follow your assigned classes and confirm the classes that have finished.', primary: action('/my-classes', 'Confirm completed classes', '', 'check') },
}

export function dashboardProfile(roleId) {
  const profile = profiles[roleId] || { kind: 'public', headline: 'Your timetable overview', description: 'Browse published teaching timetables.', primary: publicActions[0] }
  const actions = profile.kind === 'admin' ? [
    action('/classes/create', 'Create a class', 'Add a class to a batch module.', 'book'),
    action('/batch-modules', 'Module assignments', 'Manage conveners and module assignments.', 'layers'),
    action('/batches', 'Academic batches', 'Review active batches and academic years.', 'users'),
    action('/users', 'User accounts', 'Manage access to the timetable system.', 'staff'),
    action('/staff/create', 'Add staff member', 'Create a staff profile for classes and modules.', 'staff'),
    action('/timetable', 'Timetable calendar', 'Explore class dates, times and venues.', 'calendar'),
  ].filter((item) => roleId === 1 || !['/users', '/staff/create'].includes(item.path)) : profile.kind === 'dean' ? [
    action('/lecture-hours', 'Teaching hours reports', 'Review faculty completed teaching hours.', 'clock'),
    action('/batches', 'Batches', 'Manage academic batches.', 'layers'),
    action('/phases', 'Phases', 'Manage academic phases.', 'layers'),
    action('/strands', 'Strands', 'Manage academic strands.', 'strands'),
    action('/batch-modules', 'Module convenors', 'Manage academic module assignments.', 'batchModule'),
  ] : profile.kind === 'scheduler' ? [
    action('/classes/create', 'Create a class', 'Schedule a class for an assigned module.', 'book'),
    action('/classes', 'My classes', 'Review your planned and published classes.', 'calendar'),
    action('/batch-modules', 'My modules', 'Browse your assigned batch modules.', 'layers'),
    action('/timetable', 'My calendar', 'See your timetable for the week.', 'clock'),
  ] : profile.kind === 'chair' ? [
    action('/batch-modules', 'My modules', 'Review modules you chair and their timetable managers.', 'layers'),
    action('/timetable', 'Module calendar', 'View classes for your assigned modules.', 'calendar'),
  ] : profile.kind === 'lecturer' ? [
    action('/timetable', 'Teaching calendar', 'See your classes in a weekly calendar.', 'calendar'),
    action('/classes', 'My classes', 'Review the classes you teach.', 'book'),
    action('/reschedule-requests', 'Request a change', 'Propose a new time for an assigned class.', 'clock'),
    action('/batch-modules', 'My modules', 'Explore your teaching modules.', 'layers'),
  ] : profile.kind === 'representative' ? [
    action('/my-classes', 'Class confirmations', 'Record whether completed classes were held.', 'check'),
    action('/timetable', 'My batch calendar', 'Follow the timetable for your assigned modules.', 'calendar'),
    action('/batch-modules', 'My modules', 'Browse your representative assignments.', 'layers'),
  ] : publicActions
  return { ...profile, actions }
}

export function dashboardRequests(roleId) {
  return dashboardProfile(roleId).kind === 'public'
    ? [['public', '/public/home']]
    : [['classes', '/classes'], ['modules', '/batch-modules'], ['batches', '/batches']]
}

export function dashboardSummary(data, roleId, now) {
  const profile = dashboardProfile(roleId)
  const timezone = data.timezone || 'Asia/Colombo'
  const today = timetableDate(now, timezone)
  const scheduleStatuses = profile.kind === 'lecturer' ? ['draft', 'scheduled', 'published', 'conducted']
    : profile.kind === 'admin' || profile.kind === 'scheduler'
      ? ['scheduled', 'published', 'conducted'] : ['published', 'conducted']
  const classes = (data.classes || []).map((item) => ({ ...item, class_date: timetableClassDate(item.class_date, timezone) }))
  const scheduled = classes.filter((item) => scheduleStatuses.includes(item.status))
  const timed = scheduled.map((item) => ({ ...item, timing: classTiming(item, timezone) }))
    .sort((a, b) => (a.timing.start ?? Infinity) - (b.timing.start ?? Infinity))
  const todayClasses = timed.filter((item) => dateKey(item.class_date) === today)
  const upcoming = timed.filter((item) => item.status !== 'conducted' && item.timing.start !== null && item.timing.start >= now)
  const drafts = classes.filter((item) => item.status === 'draft')
  const pendingReports = classes.filter((item) => item.can_report_attendance && !item.attendance_report)
  const next = todayClasses.find((item) => item.status !== 'conducted' && item.timing.end !== null && item.timing.end > now) || upcoming[0] || null
  const week = Array.from({ length: 7 }, (_, index) => {
    const timestamp = now + index * 86_400_000
    const key = timetableDate(timestamp, timezone)
    return { key, label: new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: timezone }).format(timestamp), count: timed.filter((item) => dateKey(item.class_date) === key).length }
  })
  const known = (field, value) => data[field] === null ? null : value
  const metrics = profile.kind === 'admin' ? [
    { label: 'Active batches', value: known('batches', (data.batches || []).filter((item) => item.is_active !== false && item.is_active !== 0).length), icon: 'users', path: '/batches' },
    { label: 'Batch modules', value: known('modules', (data.modules || []).length), icon: 'layers', path: '/batch-modules' },
    { label: "Today's classes", value: known('classes', todayClasses.length), icon: 'calendar', path: '/timetable' },
    { label: 'Draft classes', value: known('classes', drafts.length), icon: 'clock', path: '/classes' },
  ] : profile.kind === 'representative' ? [
    { label: 'Assigned modules', value: known('modules', (data.modules || []).length), icon: 'layers', path: '/batch-modules' },
    { label: "Today's classes", value: known('classes', todayClasses.length), icon: 'calendar', path: '/timetable' },
    { label: 'Awaiting confirmation', value: known('classes', pendingReports.length), icon: 'check', path: '/my-classes' },
    { label: 'Confirmed classes', value: known('classes', classes.filter((item) => Boolean(item.attendance_report)).length), icon: 'book', path: '/my-classes' },
  ] : profile.kind === 'public' ? [
    { label: 'Active batches', value: known('batches', (data.batches || []).length), icon: 'users', path: '/#active-batches-title' },
    { label: 'Available modules', value: known('modules', (data.modules || []).length), icon: 'layers', path: '/#available-modules-title' },
    { label: "Today's classes", value: known('classes', todayClasses.length), icon: 'calendar', path: '/#upcoming-title' },
    { label: 'Still to come today', value: known('classes', upcoming.length), icon: 'clock', path: '/#upcoming-title' },
  ] : [
    { label: profile.kind === 'lecturer' ? 'Teaching modules' : 'Assigned modules', value: known('modules', (data.modules || []).length), icon: 'layers', path: '/batch-modules' },
    { label: "Today's classes", value: known('classes', todayClasses.length), icon: 'calendar', path: '/timetable' },
    { label: 'Next 7 days', value: known('classes', week.reduce((total, day) => total + day.count, 0)), icon: 'clock', path: '/timetable' },
    { label: profile.kind === 'lecturer' ? 'Published classes' : 'Draft classes', value: known('classes', profile.kind === 'lecturer' ? classes.filter((item) => ['published', 'conducted'].includes(item.status)).length : drafts.length), icon: 'book', path: '/classes' },
  ]
  return { today, todayClasses, upcoming, drafts, pendingReports, next, week, metrics }
}

export function dashboardClassLabel(item) {
  const assignment = item.batch_module || item.batchModule
  const batch = assignment?.batch
  return {
    title: item.topic || assignment?.module?.name || 'Class',
    module: withPhase(assignment?.module?.name || assignment?.module?.code || 'Module', assignment?.module),
    batch: batch?.batch_number != null ? `Batch ${batch.batch_number}` : batch?.code || 'Batch',
    time: classTime(item.start_time) || 'Time TBA',
  }
}
