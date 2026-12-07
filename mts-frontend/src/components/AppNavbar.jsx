import './Header.css'
import Button from './ui/Button'
import HeaderIcon from './HeaderIcon'

export default function AppNavbar({ headerRef, sidebarId = 'app-sidebar', mobileOpen, setMobileOpen, collapsed, toggleSidebar, children }) {
  return <header ref={headerRef} className="ui-navbar mts-header sticky top-0 z-50 flex h-[72px] shrink-0 items-center justify-between gap-3 border-b border-gray-200 px-3 sm:px-6">
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <Button size="icon" type="button" onClick={() => setMobileOpen((current) => !current)} aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'} aria-controls={sidebarId} aria-expanded={mobileOpen} className="lg:hidden"><HeaderIcon name="menu" /></Button>
      <Button size="icon" type="button" onClick={toggleSidebar} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-controls={sidebarId} aria-expanded={!collapsed} className="hidden lg:inline-flex"><HeaderIcon name={collapsed ? 'expand' : 'collapse'} /></Button>
      <img src="/logo.png" alt="Faculty of Medicine, University of Kelaniya" className="h-10 w-10 shrink-0 rounded-full object-contain" />
      <div className="min-w-0"><p className="truncate text-sm font-bold leading-tight text-slate-900 sm:text-[15px]">Faculty of Medicine</p><p className="mt-1 truncate text-[11px] text-slate-500 sm:text-xs">University of Kelaniya</p></div>
    </div>
    {children}
  </header>
}
