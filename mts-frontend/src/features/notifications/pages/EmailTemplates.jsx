import { useRef, useState } from 'react'
import Card from '../../../components/ui/Card'
import Button from '../../../components/ui/Button'
import Select from '../../../components/ui/Select'
import { confirmAction } from '../../../utils/feedback'
import EmailPreview from '../components/EmailPreview'
import { ResourceState } from '../components/NotificationResource'
import useNotifications from '../hooks/useNotifications'
import { notificationApi, errorMessage } from '../services/notificationApi'

function TemplateEditor({ record, variables, onDirty }) {
  const [saved, setSaved] = useState({ subject: record.subject, heading: record.heading, body: record.body })
  const [fields, setFields] = useState(saved)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const target = useRef(null)
  const inputs = useRef({})
  const dirty = JSON.stringify(fields) !== JSON.stringify(saved)
  const change = (next) => { setFields(next); onDirty(JSON.stringify(next) !== JSON.stringify(saved)) }
  const action = async (kind) => {
    if (kind === 'restore' && !await confirmAction('This replaces the saved subject, heading and body.', { title: 'Restore default template?', action: 'Restore', icon: 'restore' })) return
    setBusy(kind); setError('')
    try {
      if (kind === 'preview') { const r = await notificationApi.preview(record.event_key, fields); setPreview(r.data.data) }
      if (kind === 'save') { await notificationApi.template(record.event_key, fields); setSaved(fields); onDirty(false) }
      if (kind === 'restore') { const r = await notificationApi.restore(record.event_key); const next = { subject: r.data.data.subject, heading: r.data.data.heading, body: r.data.data.body }; setFields(next); setSaved(next); setPreview(null); onDirty(false) }
    } catch (e) { setError(errorMessage(e)) }
    finally { setBusy('') }
  }
  const insert = (variable) => {
    const name = target.current || 'body'
    const input = inputs.current[name]
    const start = input?.selectionStart ?? fields[name].length
    const end = input?.selectionEnd ?? start
    const token = '{{' + variable + '}}'
    change({ ...fields, [name]: fields[name].slice(0, start) + token + fields[name].slice(end) })
    requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(start + token.length, start + token.length) })
  }
  return <div className="notification-template-grid">
    <Card className="notification-panel"><div className="notification-panel-heading"><div><h2>Template editor</h2><p>{dirty ? 'You have unsaved changes.' : 'Edit plain text and insert supported placeholders.'}</p></div></div>
      <form className="notification-panel-body" onSubmit={(event) => { event.preventDefault(); action('save') }}>
        {error && <p className="notification-error" role="alert">{error}</p>}
        {['subject', 'heading', 'body'].map((name) => <label className="notification-editor-field" key={name}>{name === 'subject' ? 'Email subject' : name === 'heading' ? 'Email heading' : 'Email body'}
          {name === 'body' ? <textarea ref={(node) => { inputs.current[name] = node }} rows={13} required maxLength={20000} value={fields[name]} disabled={Boolean(busy)} onFocus={() => { target.current = name }} onChange={(e) => change({ ...fields, [name]: e.target.value })} />
            : <input ref={(node) => { inputs.current[name] = node }} required maxLength={255} value={fields[name]} disabled={Boolean(busy)} onFocus={() => { target.current = name }} onChange={(e) => change({ ...fields, [name]: e.target.value })} />}
        </label>)}
        <p className="notification-small">Text and dynamic values are escaped safely. HTML and Blade instructions are displayed as text.</p>
        <div className="notification-placeholder-list" aria-label="Supported placeholders">{variables.map((variable) => <button type="button" key={variable} disabled={Boolean(busy)} onClick={() => insert(variable)}>{'{{' + variable + '}}'}</button>)}</div>
        <div className="notification-template-actions"><Button variant="primary" type="submit" disabled={Boolean(busy) || !dirty}>{busy === 'save' ? 'Saving…' : 'Save template'}</Button>
          <Button type="button" disabled={Boolean(busy)} onClick={() => action('preview')}>{busy === 'preview' ? 'Preparing…' : 'Preview email'}</Button>
          <Button type="button" disabled={Boolean(busy) || !dirty} onClick={() => { setFields(saved); onDirty(false); setError('') }}>Reset changes</Button>
          <Button type="button" disabled={Boolean(busy)} onClick={() => action('restore')}>Restore default</Button></div>
      </form>
    </Card>
    <EmailPreview preview={preview} loading={busy === 'preview'} />
  </div>
}

function SelectedTemplate({ eventKey, variables, onDirty }) {
  const resource = useNotifications('/notification-templates/' + eventKey)
  return <ResourceState resource={resource}>{resource.data?.data && <TemplateEditor record={resource.data.data} variables={variables} onDirty={onDirty} />}</ResourceState>
}

export default function EmailTemplates({ events }) {
  const resource = useNotifications('/notification-templates')
  const [selection, setSelection] = useState('')
  const [dirty, setDirty] = useState(false)
  const key = selection || resource.data?.data?.[0]?.event_key || ''
  const choose = async (value) => {
    if (dirty && !await confirmAction('Switching events will discard your template edits.', { title: 'Discard changes?', action: 'Discard', icon: 'trash' })) return
    setDirty(false); setSelection(value)
  }
  return <section>
    <Card className="notification-panel notification-template-selector"><div><h2>Email templates</h2><p>One consistent academic design, with editable content for every event.</p></div>
      <label>Notification event<Select aria-label="Template event" value={key} disabled={resource.loading} onValueChange={choose}>{events.map((event) => <option value={event.event_key} key={event.event_key}>{event.label}</option>)}</Select></label></Card>
    <ResourceState resource={resource} empty={!key} emptyText="No templates are registered. Run the notification seeder.">
      {key && <SelectedTemplate key={key} eventKey={key} variables={resource.data?.variables || []} onDirty={setDirty} />}
    </ResourceState>
  </section>
}
