import { useState } from 'react'
import Button from '../../../components/ui/Button'
import Table from '../../../components/ui/Table'
import NotificationToggle from './NotificationToggle'
import RecipientSelector from './RecipientSelector'
import { notificationApi, errorMessage } from '../services/notificationApi'

function RuleRow({ event, mode, categories, onSaved }) {
  const [enabled, setEnabled] = useState(event.is_enabled)
  const [rules, setRules] = useState(event.recipient_rules)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const changed = enabled !== event.is_enabled || JSON.stringify(rules) !== JSON.stringify(event.recipient_rules)
  const save = async () => {
    setBusy(true); setError('')
    try { await notificationApi.event(event.event_key, { is_enabled: enabled, recipient_rules: rules }); onSaved() }
    catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }
  return <tr data-event={event.event_key}><td><strong>{event.label}</strong><p className="notification-small">{event.purpose}</p>{error && <p className="notification-error" role="alert">{error}</p>}</td>
    <td>{mode === 'recipients' ? <RecipientSelector supported={event.supported} categories={categories} value={rules} onChange={setRules} disabled={busy} />
      : <><div className="notification-toggle-label"><NotificationToggle label={event.label} checked={enabled} onChange={setEnabled} disabled={busy} /><span>{enabled ? 'Enabled' : 'Disabled'}</span></div>
        <p className="notification-small">{event.defaults.map((key) => categories[key]).join(', ')}</p></>}</td>
    <td><div className="notification-actions"><Button size="compact" disabled={busy || !changed} variant="primary" onClick={save}>{busy ? 'Saving…' : 'Save'}</Button>
      <Button size="compact" disabled={busy || !changed} onClick={() => { setEnabled(event.is_enabled); setRules(event.recipient_rules); setError('') }}>Reset</Button></div></td>
  </tr>
}
export default function NotificationRuleTable({ events, mode, categories, onSaved }) {
  return <div className="notification-table-scroll"><Table><thead><tr><th>Notification event</th><th>{mode === 'recipients' ? 'Recipient categories' : 'Automation'}</th><th>Actions</th></tr></thead>
    <tbody>{events.map((event) => <RuleRow key={event.event_key} {...{ event, mode, categories, onSaved }} />)}</tbody></Table></div>
}
