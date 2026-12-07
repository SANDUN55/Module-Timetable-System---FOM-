import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

// Each page owns its layout, so keep navigation position across page remounts.
const scrollPositions = new Map()

export function NavGlyph({ name }) {
  const icons = {
    lab: <><path d="M9 3h6M10 3v7L4 19a1.3 1.3 0 0 0 1 2h14a1.3 1.3 0 0 0 1-2l-6-9V3M7 16h10" /><path d="M10 18h.01M14 13h.01" /></>,
    strands: <><path d="M6 4v16M6 8h9M6 16h9" /><circle cx="17" cy="8" r="2" /><circle cx="17" cy="16" r="2" /></>,
    batchModule: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="13" width="8" height="8" rx="1.5" /><path d="M11 7h6v6M7 11v6h6" /></>,
    assignRepresentative: <><circle cx="8" cy="7" r="3" /><path d="M2 20v-2a6 6 0 0 1 12 0v2M16 7h6M19 4v6M16 16l2 2 4-4" /></>,
    manager: <><rect x="3" y="6" width="18" height="15" rx="2" /><path d="M8 6V3h8v3M3 12h18M10 12v3h4v-3" /></>,
    classes: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4M7 8h10M7 12h6" /></>,
    groupClass: <><circle cx="8" cy="7" r="3" /><path d="M2 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6M18 15h4M20 13v4" /></>,
    tentative: <><path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h5" /></>,
    reschedule: <><path d="M20 8a8 8 0 0 0-14-3L3 8M3 3v5h5M4 16a8 8 0 0 0 14 3l3-3M16 16h5v5M12 8v4l3 2" /></>,
    holiday: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" /></>,
    representative: <><rect x="4" y="3" width="16" height="18" rx="2" /><circle cx="12" cy="9" r="3" /><path d="M8 17a4 4 0 0 1 8 0" /></>,
    home: <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /><path d="M9 21v-8h6v8" /></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z" /><path d="M4 16h16M8 7h8" /></>,
    layers: <><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    check: <><path d="M20 6 9 17l-5-5" /><circle cx="12" cy="12" r="9" /></>,
    staff: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    settings: <><path d="M9.5 3h5l.6 2.6 2 .9 2.3-.8 2.5 4.3-1.8 1.8v2.4l1.8 1.8-2.5 4.3-2.3-.8-2 .9-.6 2.6h-5l-.6-2.6-2-.9-2.3.8L2.1 16l1.8-1.8v-2.4L2.1 10l2.5-4.3 2.3.8 2-.9z" transform="translate(0 -1) scale(1 .96)" /><circle cx="12" cy="12" r="3" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 6 9 7 9-7" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    collapse: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16m6-11-3 3 3 3" /></>,
    expand: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16m4-11 3 3-3 3" /></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-6" /></>,
  }

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] shrink-0">
      {icons[name] || icons.grid}
    </svg>
  )
}

export default function AppSidebar({ id = "app-sidebar", scrollKey, collapsed, mobileOpen, setMobileOpen, menuSections, isActive }) {
  const [openGroups, setOpenGroups] = useState({})
  const navigationRef = useRef(null)

  useLayoutEffect(() => {
    if (!scrollKey) return
    const navigation = navigationRef.current
    navigation.scrollTop = scrollPositions.get(scrollKey) || 0
    return () => { scrollPositions.set(scrollKey, navigation.scrollTop) }
  }, [scrollKey])

  const toggleGroup = (label) => {
    setOpenGroups((current) => ({ ...current, [label]: current[label] === false }))
  }

  return (
        <aside id={id} data-collapsed={collapsed} className={`ui-sidebar fixed bottom-0 left-0 top-[72px] z-40 flex w-[286px] flex-col border-r border-slate-300 bg-[#e2e8f0] text-slate-800 lg:sticky lg:top-[72px] lg:h-[calc(100vh-72px)] lg:w-[258px] lg:shrink-0 lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className="flex items-center justify-between border-b border-slate-300 px-5 py-4 lg:hidden">
            <p className="text-sm font-semibold text-slate-800">Navigation</p>
            <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="rounded-md p-2 text-slate-600 hover:bg-slate-300/70">
              <NavGlyph name="close" />
            </button>
          </div>

          <nav ref={navigationRef} aria-label="Main navigation" className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-y-contain px-3 py-5">
            {menuSections.map((section, sectionIndex) => {
              const expanded = !section.collapsible || (collapsed && !mobileOpen) || openGroups[section.label] !== false
              const groupId = `${id}-group-${sectionIndex}`

              return (
              <section key={section.label}>
                {section.collapsible ? (
                  <h2 className="pb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-600">
                    <button
                      type="button"
                      className="ui-sidebar-section-toggle flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition hover:bg-slate-300/70 hover:text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#73172b]"
                      aria-expanded={expanded}
                      aria-controls={groupId}
                      onClick={() => toggleGroup(section.label)}
                    >
                      <span>{section.label}</span>
                      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className={`ui-sidebar-group-chevron h-4 w-4 shrink-0 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}>
                        <path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                  </h2>
                ) : (
                  <h2 className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-600">{section.label}</h2>
                )}
                <div id={groupId} hidden={!expanded} className="space-y-1">
                  {section.description && <p className="ui-sidebar-group-message px-3 py-2 text-xs leading-relaxed text-slate-600">{section.description}</p>}
                  {section.items.map((item) => (
                    <Link
                      key={item.path}
                      to={item.path}
                      title={item.label}
                      aria-label={item.label}
                      onClick={() => setMobileOpen(false)}
                      aria-current={isActive(item.path) ? 'page' : undefined}
                      className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition ${isActive(item.path) ? 'bg-[#e8cbd3] text-[#651426] ring-1 ring-inset ring-[#cda0ad] shadow-sm' : 'text-slate-700 hover:bg-slate-300/70 hover:text-slate-900'}`}
                    >
                      <NavGlyph name={item.icon} />
                      <span className="ui-sidebar-label min-w-0 flex-1 truncate font-medium">{item.label}</span>
                      {isActive(item.path) && <span className="h-1.5 w-1.5 rounded-full bg-[#a77a20]" />}
                    </Link>
                  ))}
                </div>
              </section>
              )
            })}
          </nav>

        </aside>
  )
}
