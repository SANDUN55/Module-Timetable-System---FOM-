import { moduleLabel } from '../utils/moduleLabel.js'
import { useEffect, useState } from 'react'
import api from '../api/axios'
import Button from './ui/Button'
import Select from './ui/Select'
import { apiErrorMessage } from '../utils/apiErrors'
import { confirmAction } from '../utils/feedback'
import { formatClassDate } from '../utils/timetable'
import './ManualTeachingHours.css'

const emptyForm = () => ({ staff_id: '', programme: 'DDES', topic: '', class_date: '', start_time: '', end_time: '', batch_id: '', module_id: '', confirmed: false })

export default function ManualTeachingHours({ onSaved }) {
  const [form, setForm] = useState(emptyForm)
  const [editing, setEditing] = useState(null)
  const [options, setOptions] = useState({ lecturers: [], batches: [], modules: [] })
  const [records, setRecords] = useState({ data: [], current_page: 1, last_page: 1, total: 0 })
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [optionsError, setOptionsError] = useState('')
  const [recordsError, setRecordsError] = useState('')
  const [optionsRetry, setOptionsRetry] = useState(0)
  const [message, setMessage] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api.get('/lecturer-hours/options', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) { setOptions(data.data); setOptionsError('') } })
      .catch((err) => { if (!controller.signal.aborted) setOptionsError(apiErrorMessage(err, 'Could not load teaching-hour options.')) })
    return () => controller.abort()
  }, [revision, optionsRetry])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    api.get('/manual-teaching-hours', { params: { page }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) { setRecords(data); setRecordsError('') } })
      .catch((err) => { if (!controller.signal.aborted) setRecordsError(apiErrorMessage(err, 'Could not load manual teaching hours.')) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [page, revision])
  const field = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const reset = () => { setForm(emptyForm()); setEditing(null) }
  const save = async (event) => {
    event.preventDefault()
    if (saving) return
    setSaving(true); setError(''); setMessage('')
    const payload = { ...form, batch_id: form.batch_id || null, module_id: form.module_id || null }
    try {
      if (editing) await api.patch(`/manual-teaching-hours/${editing}`, payload)
      else await api.post('/manual-teaching-hours', payload)
      reset(); setRevision((value) => value + 1); setMessage('Confirmed teaching hours saved.'); onSaved?.()
    } catch (err) { setError(apiErrorMessage(err, 'Could not save teaching hours.')) }
    finally { setSaving(false) }
  }
  const edit = (record) => {
    setEditing(record.id)
    setForm({ staff_id: String(record.staff_id), programme: record.programme, topic: record.topic,
      class_date: record.class_date.slice(0, 10), start_time: record.start_time.slice(0, 5), end_time: record.end_time.slice(0, 5),
      batch_id: record.batch_id ? String(record.batch_id) : '', module_id: record.module_id ? String(record.module_id) : '', confirmed: false })
    setError(''); setMessage('')
    document.getElementById('manual-hours-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const remove = async (record) => {
    if (saving || !await confirmAction(record.topic, { title: 'Remove teaching hours?', action: 'Remove', icon: 'trash' })) return
    setSaving(true); setError(''); setMessage('')
    try {
      await api.delete(`/manual-teaching-hours/${record.id}`)
      if (editing === record.id) reset()
      if (records.data.length === 1 && page > 1) setPage((value) => value - 1)
      else setRevision((value) => value + 1)
      setMessage('Manual teaching record removed.'); onSaved?.()
    } catch (err) { setError(apiErrorMessage(err, 'Could not remove the record.')) }
    finally { setSaving(false) }
  }
  return <section className="manual-hours ui-card" aria-labelledby="manual-hours-title">
    <h2 id="manual-hours-title">Manual teaching hours</h2>
    <p>Record completed DDES and other programme sessions that are outside the timetable. Confirm the session was held before saving.</p>
    {error && <p role="alert" className="manual-hours-error">{error}</p>}
    {optionsError && <div role="alert" className="manual-hours-error">{optionsError} <Button type="button" onClick={() => setOptionsRetry((value) => value + 1)}>Retry selection lists</Button></div>}
    {message && <p role="status" className="manual-hours-success">{message}</p>}
    <form onSubmit={save}>
      <fieldset disabled={saving} className="manual-hours-fields">
        <legend className="sr-only">{editing ? 'Edit manual teaching record' : 'New manual teaching record'}</legend>
        <label>Lecturer<Select required value={form.staff_id} onValueChange={(value) => field('staff_id', value)}><option value="">Select lecturer</option>{options.lecturers.filter((item) => item.selectable !== false || String(item.id) === form.staff_id).map((item) => <option key={item.id} value={item.id}>{item.name}{item.designation ? ` - ${item.designation}` : ''}{item.department ? ` · ${item.department}` : ''}</option>)}</Select></label>
        <label>Degree programme<input required maxLength={100} value={form.programme} onChange={(e) => field('programme', e.target.value)} placeholder="DDES" /></label>
        <label className="manual-hours-topic">Class / topic *<input required pattern=".*\S.*" maxLength={255} value={form.topic} onChange={(e) => field('topic', e.target.value)} /></label>
        <label>Class date<input required type="date" value={form.class_date} onChange={(e) => field('class_date', e.target.value)} /></label>
        <label>Start time<input required type="time" value={form.start_time} onChange={(e) => field('start_time', e.target.value)} /></label>
        <label>End time<input required type="time" value={form.end_time} onChange={(e) => field('end_time', e.target.value)} /></label>
        <label>Batch (optional)<Select value={form.batch_id} onValueChange={(value) => field('batch_id', value)}><option value="">No batch</option>{options.batches.map((item) => <option key={item.id} value={item.id}>{item.batch_number ? `Batch ${item.batch_number}` : item.code}</option>)}</Select></label>
        <label>Module (optional)<Select value={form.module_id} onValueChange={(value) => field('module_id', value)}><option value="">No module</option>{options.modules.map((item) => <option key={item.id} value={item.id}>{moduleLabel(item)}</option>)}</Select></label>
        <label className="manual-hours-confirm"><input required type="checkbox" checked={form.confirmed} onChange={(e) => field('confirmed', e.target.checked)} />I confirm this session was completed and is not already recorded in the timetable.</label>
      </fieldset>
      <div className="manual-hours-actions"><Button type="submit" disabled={saving || !form.confirmed}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add completed session'}</Button>{editing && <Button type="button" disabled={saving} onClick={reset}>Cancel editing</Button>}</div>
    </form>
    {loading ? <p role="status">Loading manual records…</p> : recordsError ? <div role="alert" className="manual-hours-error">{recordsError} <Button type="button" onClick={() => setRevision((value) => value + 1)}>Retry manual records</Button></div> : !records.data.length ? <p>No manual teaching records have been entered.</p> : <>
      <div className="manual-hours-table"><table><thead><tr><th>Lecturer</th><th>Programme / topic</th><th>Date</th><th>Time</th><th>Hours</th><th>Actions</th></tr></thead><tbody>{records.data.map((record) => <tr key={record.id}><td>{[record.staff?.title, record.staff?.first_name, record.staff?.last_name].filter(Boolean).join(' ')}</td><td><strong>{record.programme}</strong><br />{record.topic}</td><td>{formatClassDate(record.class_date.slice(0, 10))}</td><td>{record.start_time.slice(0, 5)}–{record.end_time.slice(0, 5)}</td><td>{(record.minutes / 60).toFixed(2)}</td><td><div className="manual-hours-actions"><Button size="compact" disabled={saving} onClick={() => edit(record)}>Edit</Button><Button size="compact" variant="danger" disabled={saving} onClick={() => remove(record)}>Remove</Button></div></td></tr>)}</tbody></table></div>
      <div className="manual-hours-actions"><span>{records.total} records · Page {records.current_page} of {records.last_page}</span><Button size="compact" disabled={saving || page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><Button size="compact" disabled={saving || page >= records.last_page} onClick={() => setPage((value) => value + 1)}>Next</Button></div>
    </>}
  </section>
}
