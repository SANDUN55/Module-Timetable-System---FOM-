import { useState } from 'react'
import Card from '../../../components/ui/Card'
import Table from '../../../components/ui/Table'
import Button from '../../../components/ui/Button'
import Select from '../../../components/ui/Select'
import NotificationDialog from '../components/NotificationDialog'
import { ResourceState, PageControls } from '../components/NotificationResource'
import useNotifications from '../hooks/useNotifications'
import { notificationApi, notificationTime, errorMessage } from '../services/notificationApi'

function LogDetails({ id, onClose, onRetried, label }) {
  const resource = useNotifications('/notification-logs/' + id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const log = resource.data?.data
  const retry = async () => {
    setBusy(true); setError('')
    try { await notificationApi.retry(id); resource.reload(); onRetried() }
    catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }
  return <NotificationDialog title="Delivery details" onClose={onClose} busy={busy}
    footer={<><Button disabled={busy} onClick={onClose}>Close</Button>{log?.status === 'failed' && !log.delivery_uncertain && <Button disabled={busy} variant="primary" onClick={retry}>{busy ? 'Queueing…' : 'Retry email'}</Button>}</>}>
    <ResourceState resource={resource}>{log && <div>
      <span className="notification-badge" data-status={log.status}>{log.status}</span>
      <h3 className="notification-log-title">{label(log.event_key || log.type)}</h3>
      <dl className="notification-details">{[['Recipient', log.recipient?.name || log.payload?.variables?.recipient_name || 'Unregistered recipient'], ['Email', log.recipient_email || 'No email address'], ['Attempts', log.attempt_count], ['Created', notificationTime(log.created_at)], ['Sent', log.sent_at ? notificationTime(log.sent_at) : 'Not sent'], ['Related record', log.related_type ? log.related_type + ' #' + log.related_id : 'Legacy notification']].map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
      {error && <p className="notification-error" role="alert">{error}</p>}
      {log.error_message && <p className={log.status === 'failed' ? 'notification-error' : 'notification-note'}>{log.error_message}</p>}
      {log.delivery_uncertain && <p className="notification-note">The delivery outcome is uncertain. Check the mail provider before sending another message.</p>}
      {Boolean(log.payload?.attempts?.length) && <><h3>Delivery attempts</h3><ul className="notification-attempts">{log.payload.attempts.map((attempt) => <li key={attempt.attempt}><strong>Attempt {attempt.attempt} · {log.delivery_uncertain && attempt.status === 'sending' ? 'Uncertain' : attempt.status}</strong><span>{notificationTime(attempt.finished_at || attempt.started_at)}</span>{attempt.error_message && <p>{attempt.error_message}</p>}</li>)}</ul></>}
      <h3>{log.subject || log.payload?.rendered?.subject || 'Email content has not been rendered yet.'}</h3>
      {log.payload?.rendered?.body && <pre className="notification-log-body">{log.payload.rendered.body}</pre>}
    </div>}</ResourceState>
  </NotificationDialog>
}

export default function NotificationLogs({ events, initialStatus = '', userId, onClearUser }) {
  const [status, setStatus] = useState(initialStatus)
  const [eventKey, setEventKey] = useState('')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(null)
  const resource = useNotifications('/notification-logs', { status, event_key: eventKey, search, page, per_page: 20,
    ...(userId ? { user_id: Number(userId) } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) })
  const label = (key) => key === 'test_email' ? 'Test email' : events.find((event) => event.event_key === key)?.label || key
  const logs = resource.data?.data || []
  const change = (setter) => (value) => { setter(value); setPage(1) }
  return <Card className="notification-panel">
    <div className="notification-panel-heading"><div><h2>Notification logs</h2><p>Track pending, delivered, skipped, and failed messages.</p></div><Button size="compact" disabled={resource.loading} onClick={resource.reload}>Refresh logs</Button></div>
    {userId && <div className="notification-user-filter">Showing history for user #{userId}<Button size="compact" onClick={onClearUser}>Clear user filter</Button></div>}
    <div className="notification-log-filters">
      <label>Status<Select aria-label="Log status" value={status} onValueChange={change(setStatus)} searchable={false}><option value="">All statuses</option>{['pending', 'sending', 'sent', 'failed', 'skipped'].map((value) => <option key={value} value={value}>{value}</option>)}</Select></label>
      <label>Event<Select aria-label="Log event" value={eventKey} onValueChange={change(setEventKey)}><option value="">All events</option>{events.map((event) => <option value={event.event_key} key={event.event_key}>{event.label}</option>)}<option value="test_email">Test email</option></Select></label>
      <label>Email<input type="search" aria-label="Search delivery email" placeholder="Search recipient email" value={search} onChange={(e) => change(setSearch)(e.target.value)} /></label>
      <label>From<input type="date" aria-label="Logs from date" value={from} onChange={(e) => change(setFrom)(e.target.value)} /></label>
      <label>To<input type="date" aria-label="Logs to date" value={to} min={from || undefined} onChange={(e) => change(setTo)(e.target.value)} /></label>
    </div>
    <ResourceState resource={resource} empty={!logs.length} emptyText="No notification deliveries match these filters.">
      <div className="notification-table-scroll"><Table><thead><tr><th>Event</th><th>Recipient</th><th>Status</th><th>Attempts</th><th>Created</th><th>Details</th></tr></thead><tbody>
        {logs.map((log) => <tr key={log.id}><td><strong>{label(log.event_key || log.type)}</strong>{log.subject && <p className="notification-small">{log.subject}</p>}</td>
          <td>{log.recipient_email || 'No email address'}{log.recipient?.name && <p className="notification-small">{log.recipient.name}</p>}</td>
          <td><span className="notification-badge" data-status={log.status}>{log.status}</span></td><td>{log.attempt_count}</td><td className="notification-nowrap">{notificationTime(log.created_at)}</td>
          <td><Button size="compact" onClick={() => setSelected(log.id)}>View details</Button></td></tr>)}
      </tbody></Table></div>
    </ResourceState>
    <PageControls data={resource.data} loading={resource.loading} page={page} setPage={setPage} />
    {selected && <LogDetails id={selected} onClose={() => setSelected(null)} onRetried={resource.reload} label={label} />}
  </Card>
}
