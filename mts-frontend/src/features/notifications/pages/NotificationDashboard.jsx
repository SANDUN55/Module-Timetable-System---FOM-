import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import Layout from '../../../components/Layout'
import Card from '../../../components/ui/Card'
import Button from '../../../components/ui/Button'
import { NavGlyph } from '../../../components/AppSidebar'
import useAuth from '../../../hooks/useAuth'
import NotificationSettings, { EmailConfiguration } from './NotificationSettings'
import EmailTemplates from './EmailTemplates'
import NotificationLogs from './NotificationLogs'
import NotificationToggle from '../components/NotificationToggle'
import { ResourceState } from '../components/NotificationResource'
import useNotifications from '../hooks/useNotifications'
import { notificationApi, notificationTime, errorMessage } from '../services/notificationApi'
import '../notifications.css'

const tabs = [['overview', 'Overview'], ['rules', 'Notification Rules'], ['recipients', 'Recipient Management'],
  ['users', 'User Preferences'], ['templates', 'Email Templates'], ['logs', 'Notification Logs'], ['configuration', 'Email Configuration']]

export default function NotificationDashboard() {
  const { user } = useAuth()
  const allowed = user?.permissions?.includes('notifications.manage')
  const [params, setParams] = useSearchParams()
  const tab = tabs.some(([key]) => key === params.get('tab')) ? params.get('tab') : 'overview'
  const resource = useNotifications(allowed ? '/notification-settings' : null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!allowed) return <Navigate to="/dashboard" replace />
  const data = resource.data?.data
  const switchTab = (next, extra = {}) => setParams({ tab: next, ...extra })
  const toggleGlobal = async (value) => {
    setBusy(true); setError('')
    try { await notificationApi.global(value); resource.reload() }
    catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }
  return <Layout><section className="notification-admin" aria-labelledby="notification-title">
    <header className="notification-page-heading"><div><span className="notification-eyebrow">SYSTEM ADMIN</span><h1 id="notification-title">Notifications</h1><p>Manage automated email, recipients, templates and delivery history.</p></div>
      <Button size="compact" disabled={resource.loading} onClick={resource.reload}><NavGlyph name="clock" />Refresh</Button></header>
    <ResourceState resource={resource}>{data && <>
      <Card className="notification-global"><div className="notification-global-icon"><NavGlyph name="mail" /></div><div><strong>{data.global_enabled ? 'Automated emails enabled' : 'Automated emails paused'}</strong><p>{data.global_enabled ? 'Eligible workflow changes are queued for individual delivery.' : 'Workflow events are recorded, while automated email delivery is paused.'}</p></div>
        <NotificationToggle label="Enable automated email notifications" checked={data.global_enabled} disabled={busy || resource.loading} onChange={toggleGlobal} /></Card>
      {error && <p className="notification-error" role="alert">{error}</p>}
      <nav className="notification-tabs" aria-label="Notification administration">{tabs.map(([key, title]) => <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => switchTab(key)}>{title}</button>)}</nav>
      {tab === 'overview' && <>
        <div className="notification-statistics">{[['Pending', (Number(data.statistics.pending) || 0) + (Number(data.statistics.sending) || 0), 'pending'], ['Sent', data.statistics.sent || 0, 'sent'], ['Failed', data.statistics.failed || 0, 'failed'], ['Skipped', data.statistics.skipped || 0, 'skipped']].map(([title, value, status]) => <button key={title} type="button" className="notification-stat" data-status={status} onClick={() => switchTab('logs', { status })}><span>{title}</span><strong>{Number(value).toLocaleString()}</strong><small>View deliveries <span aria-hidden="true">↗</span></small></button>)}</div>
        <div className="notification-overview-grid"><Card className="notification-panel"><div className="notification-panel-heading"><div><h2>Email control centre</h2><p>Keep timetable communication relevant and consistent.</p></div></div>
          <div className="notification-overview-links">{[['rules', 'Notification rules', data.events.length + ' supported workflow events'], ['recipients', 'Recipient management', 'Actual module and class relationships'], ['users', 'User preferences', 'Account-level and category controls'], ['templates', 'Email templates', 'Safe placeholders and professional previews']].map(([key, title, description]) => <button key={key} type="button" onClick={() => switchTab(key)}><div><strong>{title}</strong><p>{description}</p></div><span aria-hidden="true">→</span></button>)}</div></Card>
          <Card className="notification-panel"><div className="notification-panel-heading"><div><h2>Delivery activity</h2><p>Queued delivery keeps timetable actions responsive.</p></div></div><div className="notification-panel-body"><dl className="notification-details"><div><dt>Unprocessed events</dt><dd>{data.pending_events}</dd></div><div><dt>Last accepted email</dt><dd>{notificationTime(data.last_delivery_at)}</dd></div><div><dt>Enabled events</dt><dd>{data.events.filter((event) => event.is_enabled).length} of {data.events.length}</dd></div></dl><p className="notification-note">Delivery uses the server’s configured mailer. Review Email Configuration and send a test to verify inbox delivery.</p><Button onClick={() => switchTab('configuration')}>Email configuration</Button></div></Card></div>
      </>}
      {['rules', 'recipients', 'users'].includes(tab) && <NotificationSettings key={tab} mode={tab} data={data} onSaved={resource.reload} onHistory={(id) => switchTab('logs', { user_id: String(id) })} />}
      {tab === 'templates' && <EmailTemplates events={data.events} />}
      {tab === 'logs' && <NotificationLogs key={params.get('user_id') + ':' + params.get('status')} events={data.events} initialStatus={params.get('status') || ''} userId={params.get('user_id')} onClearUser={() => switchTab('logs')} />}
      {tab === 'configuration' && <EmailConfiguration onLogs={() => switchTab('logs')} />}
    </>}</ResourceState>
  </section></Layout>
}
