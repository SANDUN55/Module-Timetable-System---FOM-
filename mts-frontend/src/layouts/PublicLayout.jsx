import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import './PublicLayout.css'
import Button from '../components/ui/Button'
import PublicIcon from '../components/ui/TimetableIcon'
import AppSidebar from '../components/AppSidebar'
import AppNavbar from '../components/AppNavbar'
import useAuth from '../hooks/useAuth'
import api from '../api/axios'
import { isPublicNavigationActive, timetableSidebarSections } from '../utils/publicTimetableNavigation'


const portals = [
  { id: 'staff', title: 'Staff', description: 'Lecturers and their classes', icon: 'staff' },
  { id: 'student', title: 'Student', description: 'Batch representatives', icon: 'batch' },
  { id: 'convener', title: 'Convener', description: 'Timetable managers and administration', icon: 'calendar' },
]

export function PublicLayout({ children }) {
  const [copyrightYear] = useState(() => new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Colombo' }).format(Date.now()))
  const { isAuthenticated } = useAuth()
  const { pathname, hash, search } = useLocation()
  const isCalendar = pathname === '/public/calendar'
  const [directory, setDirectory] = useState({ batches: [], batch_modules: [], loading: true, error: '' })
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('mts-sidebar-collapsed') === 'true' } catch { return false }
  })
  const toggleSidebar = () => setCollapsed((current) => {
    const next = !current
    try { localStorage.setItem('mts-sidebar-collapsed', String(next)) } catch { /* Storage is optional. */ }
    return next
  })
  const menuSections = [{ label: 'Overview', items: [
    { path: '/', label: 'Public home', icon: 'home' },
    { path: '/upcoming-lectures', label: 'Upcoming lectures', icon: 'clock' },
    ...(isCalendar ? [{ path: '/public/calendar', label: 'Calendar', icon: 'calendar' }] : []),
  ] }, ...(isCalendar ? timetableSidebarSections(directory) : [{ label: 'Academic timetable', items: [
    { path: '/#active-batches-title', label: 'Active batches', icon: 'layers' },
    { path: '/#available-modules-title', label: 'Batch modules', icon: 'book' },
  ] }]), ...(isAuthenticated ? [{ label: 'My workspace', items: [{ path: '/dashboard', label: 'Dashboard', icon: 'grid' }] }] : [])]
  const [loginOpen, setLoginOpen] = useState(false)
  const dropdownRef = useRef(null)
  const loginRef = useRef(null)
  const shellRef = useRef(null)
  const headerRef = useRef(null)

  useEffect(() => {
    if (!isCalendar) return undefined
    const controller = new AbortController()
    api.get('/public/home', { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return
      setDirectory({
        batches: Array.isArray(data?.data?.batches) ? data.data.batches : [],
        batch_modules: Array.isArray(data?.data?.batch_modules) ? data.data.batch_modules : [],
        loading: false, error: '',
      })
    }).catch((error) => {
      if (!controller.signal.aborted) setDirectory({ batches: [], batch_modules: [], loading: false, error: error.message || 'Unable to load timetables.' })
    })
    return () => controller.abort()
  }, [isCalendar])

  useLayoutEffect(() => {
    const updateHeaderHeight = () => {
      const height = headerRef.current?.getBoundingClientRect().height
      if (height) shellRef.current?.style.setProperty('--public-header-height', `${height}px`)
    }
    updateHeaderHeight()
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(updateHeaderHeight)
      observer.observe(headerRef.current)
      return () => observer.disconnect()
    }
    window.addEventListener('resize', updateHeaderHeight)
    return () => window.removeEventListener('resize', updateHeaderHeight)
  }, [])

  useEffect(() => {
    if (!loginOpen) return undefined
    const dismiss = (event) => {
      if (!dropdownRef.current?.contains(event.target)) setLoginOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setLoginOpen(false)
        loginRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', onKey)
    }
  }, [loginOpen])

  return <div ref={shellRef} data-sidebar-collapsed={collapsed} className={`public-shell public-with-sidebar min-h-screen text-slate-900${isCalendar ? ' public-calendar-shell' : ''}`}>
    <a href="#public-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-white focus:p-3">Skip to content</a>
    <AppNavbar headerRef={headerRef} sidebarId="public-sidebar" mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} collapsed={collapsed} toggleSidebar={toggleSidebar}>
        <div className="flex shrink-0 items-center gap-2">
          {isAuthenticated && <Button as={Link} to="/dashboard" size="compact" className="hidden sm:inline-flex">My workspace</Button>}
          <div ref={dropdownRef} className="relative" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setLoginOpen(false) }}>
            <Button ref={loginRef} variant="primary" type="button" aria-expanded={loginOpen} aria-controls="public-login-options" onClick={() => setLoginOpen((open) => !open)} className="public-login">
              <span className="public-login-symbol"><PublicIcon name="signin" className="h-4 w-4" /></span><span>Login</span>
              <PublicIcon name="chevron" className={`public-login-chevron ${loginOpen ? 'is-open' : ''}`} />
            </Button>
            {loginOpen && <div id="public-login-options" className="public-login-menu" aria-labelledby="public-login-heading">
              <div className="public-login-menu-heading"><span className="public-login-menu-kicker">YOUR MTS WORKSPACE</span><h2 id="public-login-heading">Choose your portal</h2><p>Select how you use the system.</p></div>
              <div className="public-login-portal-list">{portals.map((portal) => <Link key={portal.id} to={`/login?portal=${portal.id}`} onClick={() => setLoginOpen(false)} className="public-login-portal">
                <span className="public-login-portal-icon"><PublicIcon name={portal.icon} /></span>
                <span className="public-login-portal-copy"><strong>{portal.title}</strong><span>{portal.description}</span></span>
                <PublicIcon name="arrow" className="public-login-portal-arrow" />
              </Link>)}</div>
            </div>}
          </div>
        </div>
    </AppNavbar>
    <div className="public-content-shell">
      {mobileOpen && <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="public-sidebar-backdrop lg:hidden" />}
      <AppSidebar id="public-sidebar" collapsed={collapsed} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} menuSections={menuSections} isActive={(path) => isPublicNavigationActive(path, pathname, search, hash)} />
      <div className="public-main-column">
        <main id="public-content" className="mx-auto w-full min-w-0 max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>
        <footer className="public-footer">
          <span>Faculty of Medicine · University of Kelaniya</span>
          <span>© {copyrightYear} Health and Data Science Unit (HDSU). All rights reserved.</span>
        </footer>
      </div>
    </div>
  </div>
}

