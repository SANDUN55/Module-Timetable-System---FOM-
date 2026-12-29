import RoleSwitcher from './RoleSwitcher'
import RequestNotifications from './RequestNotifications'
import AppNavbar from './AppNavbar'
import AppSidebar from './AppSidebar'
import HeaderIcon from './HeaderIcon'
import PageContainer from './ui/PageContainer'
import Button from './ui/Button'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import useAuth from '../hooks/useAuth'
import { getRoleId, getRoleName } from '../utils/auth'

function Layout({ children }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout, hasAnyRoleId, hasPermission } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('mts-sidebar-collapsed') === 'true' } catch { return false }
  })
  const [signingOut, setSigningOut] = useState(false)
  const initials = (user?.name || 'U').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const toggleSidebar = () => {
    setCollapsed((current) => {
      const next = !current
      try { localStorage.setItem('mts-sidebar-collapsed', String(next)) } catch { /* Storage is optional. */ }
      return next
    })
  }

  const isAdmin = hasAnyRoleId(1, 2)
  const isDean = hasAnyRoleId(3)
  const isAcademicAdmin = isAdmin || isDean
  const canViewTimetable = hasAnyRoleId(1, 2, 3, 4, 5, 6, 7)
  const isTimetableManager = hasAnyRoleId(5)
  const isChair = hasAnyRoleId(4)
  const isLecturer = hasAnyRoleId(6)
  const isRepresentative = hasAnyRoleId(7)
  const roleName = getRoleName(user)
  const programmeAccess = user?.other_programmes || {}

  const menuSections = [
    {
      label: 'Overview',
      items: [
        { path: '/dashboard', label: 'Dashboard', icon: 'grid' },
        ...(isAcademicAdmin || isChair || isLecturer ? [{ path: '/lecture-hours', label: 'Teaching hours', icon: 'clock' }] : []),
        ...(canViewTimetable ? [{ path: '/timetable', label: 'Calendar', icon: 'calendar' }] : []),
        ...(canViewTimetable && !isLecturer ? [{ path: '/lab-availability', label: 'Lab Availability', icon: 'lab' }] : []),
      ],
    },
    ...(programmeAccess.view ? [{ label: 'Other Degree Programmes', items: [
      { path: '/other-programmes', label: 'Overview', icon: 'grid' },
      { path: '/other-programmes/sessions', label: 'Teaching Sessions', icon: 'classes' },
      ...(programmeAccess.create ? [{ path: '/other-programmes/sessions/create', label: 'Add Teaching Session', icon: 'groupClass' }] : []),
      ...(!isLecturer ? [
        { path: '/other-programmes/programmes', label: 'Degree Programmes', icon: 'book' },
        { path: '/other-programmes/modules', label: 'Programme Modules', icon: 'batchModule' },
        { path: '/other-programmes/batches', label: 'Programme Batches', icon: 'layers' },
      ] : []),
      ...(programmeAccess.approve ? [{ path: '/other-programmes/approvals', label: 'Teaching Approvals', icon: 'check' }] : []),
      ...(programmeAccess.verify ? [{ path: '/other-programmes/verification', label: 'My Verification', icon: 'check' }] : []),
      ...(!isLecturer ? [{ path: '/other-programmes/reports', label: 'Teaching Hours Reports', icon: 'clock' }] : []),
    ] }] : []),
    ...(isAcademicAdmin ? [{
      label: 'Academic setup',
      items: [
        { path: '/batches', label: 'Batches', icon: 'layers' },
        { path: '/phases', label: 'Phases', icon: 'layers' },
        { path: '/strands', label: 'Strands', icon: 'strands' },
        { path: '/modules', label: 'Modules', icon: 'book' },
      ],
    }] : []),
    ...(isAcademicAdmin ? [{
      label: 'Module management',
      items: [
        { path: '/batch-modules', label: 'Batch Module', icon: 'batchModule' },
        ...(isAdmin ? [{ path: '/representatives', label: 'Assign representatives', icon: 'assignRepresentative' },
        { path: '/timetable-managers', label: 'Assign timetable managers', icon: 'manager' }] : []),
      ],
    }] : []),
    ...(!isAcademicAdmin && canViewTimetable ? [{
      label: 'My modules',
      items: [{ path: '/batch-modules', label: 'My batch modules', icon: 'batchModule' }],
    }] : []),
    ...(isAdmin ? [{
      label: 'Timetable management',
      items: [
        { path: '/classes', label: 'Classes', icon: 'classes' },
        { path: '/classes/create?type=group', label: 'Add Group Class', icon: 'groupClass' },
        { path: '/tentative-timetable', label: 'Tentative classes', icon: 'tentative' },
        { path: '/reschedule-requests', label: 'Reschedule requests', icon: 'reschedule' },
        { path: '/published-classes', label: 'Published classes', icon: 'check' },
        { path: '/holidays', label: 'Holidays', icon: 'holiday' },
        { path: '/batch-representatives', label: 'Batch representatives', icon: 'representative' },
      ],
    }] : []),
    ...(isTimetableManager || isLecturer || isChair ? [{
      label: 'My timetable',
      items: [
        { path: '/classes', label: 'My classes', icon: 'classes' },
        ...(isChair ? [{ path: '/tentative-timetable', label: 'Tentative classes', icon: 'tentative' }] : []),
        ...(isTimetableManager ? [{ path: '/classes/create?type=group', label: 'Add Group Class', icon: 'groupClass' }] : []),
        ...(isLecturer || isChair ? [{ path: '/reschedule-requests', label: 'Reschedule requests', icon: 'reschedule' }] : []),
        { path: '/published-classes', label: 'Published classes', icon: 'check' },
      ],
    }] : []),
    ...(isChair ? [{ label: 'Module responsibilities', items: [{ path: '/timetable-managers', label: 'Assign timetable managers', icon: 'manager' }, { path: '/representatives', label: 'Assign representatives', icon: 'assignRepresentative' }] }] : []),
    ...(isRepresentative ? [{ label: 'Class confirmation', items: [{ path: '/my-classes', label: 'My classes', icon: 'check' }] }] : []),
    ...(hasPermission('staff.manage') ? [{ label: 'Directory', items: [{ path: '/staff', label: 'Staff', icon: 'staff' }] }, { label: 'User management', items: [{ path: '/users', label: 'Users', icon: 'users' }] }] : []),
    ...(hasPermission('dean.manage') ? [{ label: 'Faculty leadership', items: [{ path: '/dean', label: 'Dean assignment', icon: 'staff' }] }] : []),
    ...(user?.user_auth === 'm' ? [{ label: 'Account', items: [{ path: '/settings', label: 'Settings', icon: 'settings' }] }] : []),
    ...(hasPermission('notifications.manage') ? [{ label: 'System Admin', items: [{ path: '/notifications', label: 'Notifications', icon: 'mail' }] }] : []),
  ]

  const isActive = (path) => path.startsWith('/other-programmes')
    ? path === '/other-programmes/sessions' ? location.pathname === path || /^\/other-programmes\/sessions\/\d+/.test(location.pathname) : location.pathname === path
    : path.includes('?')
    ? `${location.pathname}${location.search}` === path
    : path === '/classes' && location.pathname === '/classes/create' && new URLSearchParams(location.search).get('type') === 'group'
      ? false
      : path === '/dashboard'
    ? location.pathname === path
    : location.pathname === path || location.pathname.startsWith(`${path}/`)
  const currentPage = menuSections.flatMap((section) => section.items).find((item) => isActive(item.path))?.label || 'Dashboard'

  const handleLogout = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      await logout()
    } finally {
      navigate('/', { replace: true })
    }
  }

  return (
    <div className="app-shell flex min-h-screen flex-col bg-[#f4f5f7] text-slate-800">
      <AppNavbar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} collapsed={collapsed} toggleSidebar={toggleSidebar}>
        <div className="mts-header-actions flex shrink-0 items-center gap-2 sm:gap-4">
          <div className="hidden min-w-0 text-right xl:block">
            <p className="truncate text-sm font-semibold text-slate-800">{currentPage}</p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500">Module Timetable System</p>
          </div>
          <span className="hidden h-9 w-px bg-gray-200 xl:block" />
          <RoleSwitcher />
          {(isAdmin || isChair || isLecturer) && <RequestNotifications lecturer={isLecturer && !isAdmin} key={`${user?.id}:${user?.active_role?.id}`} />}
          <Button as={Link} to="/" className="hidden sm:inline-flex" size="icon" title="Public home" aria-label="Public home"><HeaderIcon name="home" /></Button>
          <div className="mts-header-account flex items-center gap-3" aria-label={`Signed in as ${user?.name || 'University user'}, ${roleName}`}>
          <span aria-hidden="true" className="ui-navbar-avatar hidden sm:inline-flex">{initials}</span>
          <div className="hidden min-w-0 text-right md:block">
            <p className="max-w-40 truncate text-xs font-semibold text-slate-800">{user?.name || 'University user'}</p>
            <p className="mt-0.5 max-w-40 truncate text-[10px] text-slate-500">{roleName}</p>
          </div>
          </div>
          <Button className="mts-header-logout" type="button" onClick={handleLogout} disabled={signingOut} title="Sign out" aria-label={signingOut ? 'Signing out' : 'Sign out'} variant="danger">
            {signingOut ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" /> : <HeaderIcon name="logout" />}<span>{signingOut ? 'Signing out...' : 'Sign out'}</span>
          </Button>
        </div>
      </AppNavbar>

      <div className="relative flex min-h-0 flex-1">
        {mobileOpen && (
          <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="fixed inset-x-0 bottom-0 top-[72px] z-30 bg-slate-950/40 lg:hidden" />
        )}

        <AppSidebar scrollKey={`${user?.id}:${getRoleId(user)}`} collapsed={collapsed} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} menuSections={menuSections} isActive={isActive} />

        <main className="min-w-0 flex-1 overflow-auto"><PageContainer>{children}</PageContainer></main>
      </div>
    </div>
  )
}

export default Layout
