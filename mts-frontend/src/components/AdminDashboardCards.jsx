import { Link } from 'react-router-dom'
import Card from './ui/Card'
import Button from './ui/Button'
import { NavGlyph } from './AppSidebar'
import { dashboardClassLabel } from '../utils/dashboard'
import { formatClassDate } from '../utils/timetable'

export function AdminQuickActions({ actions }) {
  return <Card as="section" className="dashboard-panel admin-actions-panel" aria-labelledby="admin-actions-title">
    <header className="dashboard-panel-heading"><div><h2 id="admin-actions-title"><NavGlyph name="grid" />Quick actions</h2><p>Everything you need to manage your workspace.</p></div><span className="admin-shortcut-count">{actions.length} shortcuts</span></header>
    <div className="admin-action-grid">{actions.map((action, index) => <Link key={action.path} to={action.path} className="admin-action-card" data-tone={index}>
      <div className="admin-action-card-top"><span className="admin-action-icon"><NavGlyph name={action.icon} /></span><span className="admin-action-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M7 7h10v10" /></svg></span></div>
      <h3>{action.label}</h3><p>{action.description}</p>
    </Link>)}</div>
  </Card>
}

export function AdminDraftClasses({ items, unavailable }) {
  return <Card className="dashboard-panel dashboard-attention admin-draft-panel">
    <header className="dashboard-panel-heading"><div><h2><NavGlyph name="clock" />Draft classes</h2><p>Pick up where timetable preparation left off.</p></div><span className="admin-panel-icon"><NavGlyph name="book" /></span></header>
    {unavailable ? <p className="dashboard-panel-message">Drafts are unavailable. Refresh to load this summary.</p> : <>
      <div className="admin-draft-summary"><div><strong>{items.length}</strong><span>{items.length === 1 ? 'class to review' : 'classes to review'}</span></div><span className="admin-draft-state" data-clear={!items.length}>{items.length ? 'Needs review' : 'All caught up'}</span></div>
      {items.length ? <ul className="admin-draft-list">{items.slice(0, 3).map((item) => {
        const label = dashboardClassLabel(item)
        return <li key={item.id}><Link to={`/classes/${item.id}/edit`} aria-label={`Edit ${label.title}`}><span className="admin-draft-icon"><NavGlyph name="book" /></span><div><strong>{label.title}</strong><span>{label.batch} · {formatClassDate(item.class_date)}</span></div><span className="admin-draft-arrow" aria-hidden="true">↗︎</span></Link></li>
      })}</ul> : <p className="dashboard-panel-message">There are no draft classes waiting for review.</p>}
    </>}
    <Button as={Link} to="/tentative-timetable" size="compact">Review drafts<span aria-hidden="true">↗︎</span></Button>
  </Card>
}
