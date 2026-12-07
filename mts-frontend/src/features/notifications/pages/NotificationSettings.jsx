import { useState } from 'react'
import Button from '../../../components/ui/Button'
import Card from '../../../components/ui/Card'
import Table from '../../../components/ui/Table'
import useAuth from '../../../hooks/useAuth'
import NotificationRuleTable from '../components/NotificationRuleTable'
import NotificationToggle from '../components/NotificationToggle'
import NotificationDialog from '../components/NotificationDialog'
import { ResourceState, PageControls } from '../components/NotificationResource'
import useNotifications from '../hooks/useNotifications'
import { notificationApi, errorMessage, notificationTime } from '../services/notificationApi'

function UserEditor({ user, events, onClose, onSaved }) {
  const [enabled, setEnabled] = useState(user.preferences['*'] !== false)
  const [preferences, setPreferences] = useState(Object.fromEntries(Object.entries(user.preferences).filter(([key]) => key !== '*')))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setError('')
    try { await notificationApi.user(user.id, { is_enabled: enabled, preferences }); onSaved(); onClose() }
    catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }
  const toggle = (key, value) => setPreferences((current) => ({ ...current, [key]: value }))
  return <NotificationDialog title={'Email preferences · ' + user.name} onClose={onClose} busy={busy}
    footer={<><Button disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" form="notification-user-form" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save preferences'}</Button></>}>
    <form id="notification-user-form" onSubmit={save}>
      <p className="notification-small">{user.email || 'This account has no email address.'}</p>
      {error && <p className="notification-error" role="alert">{error}</p>}
      <div className="notification-preference-row"><div><strong>All automated emails</strong><p>Allow this user to receive eligible MTS notifications.</p></div><NotificationToggle checked={enabled} label="All automated emails for this user" onChange={setEnabled} disabled={busy} /></div>
      <p className="notification-note">Global settings, event rules, and assignment relationships always apply. User settings cannot override a disabled global or event rule.</p>
      <h3>Categories</h3>
      {[['assignments', 'Module responsibilities'], ['classes', 'Class timetable changes'], ['confirmations', 'Class attendance confirmations'], ['other_programmes', 'Other degree programme teaching']].map(([key, label]) =>
        <div className="notification-preference-row" key={key}><span>{label}</span><NotificationToggle checked={preferences[key] !== false} label={label} disabled={busy} onChange={(value) => toggle(key, value)} /></div>)}
      <h3>Individual events</h3>
      {events.map((item) => <div className="notification-preference-row" key={item.event_key}><span>{item.label}</span><NotificationToggle checked={preferences[item.event_key] !== false} label={item.label + ' for this user'} disabled={busy} onChange={(value) => toggle(item.event_key, value)} /></div>)}
    </form>
  </NotificationDialog>
}

function UserPreferences({ events, onHistory }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(null)
  const resource = useNotifications('/notification-settings/users', { search, page, per_page: 20 })
  const users = resource.data?.data || []
  return <Card className="notification-panel">
    <div className="notification-panel-heading"><div><h2>User email preferences</h2><p>Manage delivery for individual accounts without changing their access or roles.</p></div>
      <input aria-label="Search notification users" type="search" placeholder="Search name, username or email" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} /></div>
    <ResourceState resource={resource} empty={!users.length} emptyText="No matching user accounts.">
      <div className="notification-table-scroll"><Table><thead><tr><th>User</th><th>Email</th><th>Emails</th><th>History</th><th>Actions</th></tr></thead><tbody>
        {users.map((user) => <tr key={user.id}><td><strong>{user.name}</strong><p className="notification-small">{user.roles.join(', ')}</p></td><td>{user.email || 'No email address'}</td>
          <td><span className="notification-badge" data-status={user.preferences['*'] === false ? 'skipped' : 'sent'}>{user.preferences['*'] === false ? 'Disabled' : 'Enabled'}</span></td>
          <td>{user.notification_count}</td><td><div className="notification-actions"><Button size="compact" onClick={() => setSelected(user)}>Preferences</Button><Button size="compact" onClick={() => onHistory(user.id)}>History</Button></div></td></tr>)}
      </tbody></Table></div>
    </ResourceState>
    <PageControls data={resource.data} loading={resource.loading} page={page} setPage={setPage} />
    {selected && <UserEditor user={selected} events={events} onClose={() => setSelected(null)} onSaved={resource.reload} />}
  </Card>
}

export function EmailConfiguration({ onLogs }) {
  const { user } = useAuth()
  const resource = useNotifications('/notification-mail-status')
  const [email, setEmail] = useState(user?.email || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const status = resource.data?.data
  const test = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setSubmitted(false)
    try { await notificationApi.test(email); setSubmitted(true); resource.reload() }
    catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }
  return <div className="notification-configuration">
    <Card className="notification-panel"><div className="notification-panel-heading"><div><h2>Email configuration</h2><p>Read-only server configuration status. SMTP credentials stay on the server.</p></div><Button size="compact" onClick={resource.reload} disabled={resource.loading}>Refresh status</Button></div>
      <ResourceState resource={resource}>{status && <div className="notification-panel-body">
        <span className="notification-badge" data-status={status.ready ? 'sent' : 'failed'}>{status.ready ? 'Configuration available' : 'Setup required'}</span>
        <dl className="notification-details">{[['Mailer', status.mailer], ['Delivery mode', status.delivery_mode === 'local_testing' ? 'Local testing — no inbox delivery' : 'External delivery'], ['Sender', status.from_name + ' <' + status.from_address + '>'], ['Queue', status.queue_ready ? 'Database queue ready' : 'Database queue unavailable'], ['Waiting jobs', status.queued_jobs ?? 'Unavailable'], ['Unprocessed events', status.waiting_events], ['Last delivery attempt', notificationTime(status.last_worker_activity)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <div className="notification-note">{status.notes.map((note) => <p key={note}>{note}</p>)}</div>
      </div>}</ResourceState>
    </Card>
    <Card className="notification-panel"><div className="notification-panel-heading"><div><h2>Send a test email</h2><p>Check your queue and mailer with an explicit test. Automation settings stay unchanged.</p></div></div>
      <form className="notification-panel-body notification-test-form" onSubmit={test}>
        <label>Recipient email *<input type="email" required maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} /></label>
        {error && <p className="notification-error" role="alert">{error}</p>}
        {submitted && <p className="notification-success" role="status">Test email queued. Check its delivery status in Notification Logs.</p>}
        <div className="notification-actions"><Button type="submit" variant="primary" disabled={busy}>{busy ? 'Queueing…' : 'Send test email'}</Button><Button type="button" onClick={() => onLogs()}>View logs</Button></div>
      </form>
    </Card>
  </div>
}

export default function NotificationSettings({ mode, data, onSaved, onHistory }) {
  if (mode === 'users') return <UserPreferences events={data.events} onHistory={onHistory} />
  return <Card className="notification-panel">
    <div className="notification-panel-heading"><div><h2>{mode === 'recipients' ? 'Recipient management' : 'Notification rules'}</h2>
      <p>{mode === 'recipients' ? 'Recipients are resolved from the affected class and module assignments. Each person receives an individual email.' : 'Choose which successful MTS actions trigger an automated email.'}</p></div></div>
    {!data.global_enabled && <p className="notification-note notification-inline-note">Automation is paused globally. You can still save rules for when it is enabled.</p>}
    <NotificationRuleTable events={data.events} mode={mode} categories={data.recipient_categories} onSaved={onSaved} />
  </Card>
}
