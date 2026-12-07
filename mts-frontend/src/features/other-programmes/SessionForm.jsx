import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import api from '../../api/axios'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import { LoadingPanel } from '../../components/ui/Skeleton'
import { apiErrorMessage } from '../../utils/apiErrors'
import { useProgrammeRequest, useProgrammes } from './data'
import { Choice, Field, LecturerPicker, Notice, PageHeading } from './ui'
import { hours, sessionMinutes, staffName } from './utils'

const empty = { degree_program_id: '', program_module_id: '', program_batch_id: '', activity_type_id: '', teaching_date: '', start_time: '', end_time: '', topic: '', venue: '', allocations: [], acknowledge_conflicts: false, conflict_reason: '' }
export default function SessionForm() {
  const { id } = useParams()
  const existing = useProgrammeRequest(id ? `/external-teaching-sessions/${id}` : null)
  if (id && existing.loading) return <LoadingPanel />
  if (existing.error) return <Notice>{existing.error}</Notice>
  if (id && existing.data && !existing.data.data.actions.edit) return <Notice>This record cannot be edited in its current status. Use the authorized correction workflow.</Notice>
  return <TeachingSessionForm key={id || 'create'} record={existing.data?.data} />
}
function TeachingSessionForm({ record }) {
  const { id } = useParams(), navigate = useNavigate(), { options } = useProgrammes()
  const [form, setForm] = useState(() => record ? { ...empty, ...record, allocations: record.allocations.map((a) => ({ staff_id: a.staff_id, credited_minutes: a.credited_minutes, person: a.staff })), acknowledge_conflicts: Boolean(record.conflict_reason), conflict_reason: record.conflict_reason || '' } : { ...empty, allocations: [] })
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [conflicts, setConflicts] = useState(false)
  const pending = useRef(false)
  const update = (key, value) => { setForm((current) => ({ ...current, [key]: value })); setError('') }
  const duration = sessionMinutes(form.start_time, form.end_time)
  const save = async (submit) => {
    if (pending.current) return
    if (!(form.topic || '').trim()) { setError('Enter a topic for the teaching session.'); return }
    if (duration == null) { setError('Enter valid start and end times within the same day.'); return }
    if (!form.allocations.length) { setError('Add at least one lecturer. Each lecturer receives the full session duration.'); return }
    pending.current = true; setBusy(true); setError('')
    try {
      const payload = { ...form, topic: form.topic.trim(), break_minutes: 0, allocations: form.allocations.map((a) => ({ staff_id: a.staff_id })) }
      const response = id ? await api.put(`/external-teaching-sessions/${id}`, payload) : await api.post('/external-teaching-sessions', payload)
      const record = response.data.data
      if (submit) {
        try { await api.post(`/external-teaching-sessions/${record.id}/submit`, { revision: record.revision }) }
        catch (failure) { navigate(`/other-programmes/sessions/${record.id}`, { state: { warning: `Draft saved. Submission needs attention: ${apiErrorMessage(failure)}` } }); return }
      }
      navigate(`/other-programmes/sessions/${record.id}`)
    } catch (failure) { setError(apiErrorMessage(failure, 'Could not save teaching session.')); setConflicts(Boolean(failure.response?.data?.errors?.conflicts)) }
    finally { pending.current = false; setBusy(false) }
  }
  if (!options.capabilities.create) return <Notice>This role cannot create programme teaching sessions.</Notice>
  return <>
    <PageHeading title={id ? 'Edit teaching session' : 'Add teaching session'} description="Record the session and select lecturers. Each lecturer receives the full session duration."><Button as={Link} to={id ? `/other-programmes/sessions/${id}` : '/other-programmes/sessions'}>Back to sessions</Button></PageHeading>
    <form className="programme-session-form" onSubmit={(event) => { event.preventDefault(); save(event.nativeEvent.submitter?.value === 'submit') }}>
      <Card className="programme-form-section"><div className="programme-form-title"><span>01</span><div><h2>Programme information</h2><p>Choose the programme, module and teaching cohort.</p></div></div><div className="programme-form-grid">
        <Choice label="Degree programme *" value={form.degree_program_id} onChange={(value) => { setForm((current) => ({ ...current, degree_program_id: value, program_module_id: '', program_batch_id: '' })); setError('') }} required disabled={busy || Boolean(id)} empty="Select programme" options={options.programmes.filter((p) => p.is_active && !p.is_mbbs && (options.capabilities.catalog_manage || options.capabilities.manager_program_ids.includes(Number(p.id))))} />
        <Choice label="Module *" value={form.program_module_id} onChange={(value) => update('program_module_id', value)} required disabled={busy || !form.degree_program_id} empty="Select programme module" options={options.modules.filter((m) => m.is_active && Number(m.degree_program_id) === Number(form.degree_program_id)).map((m) => ({ id: m.id, name: `${m.module_code} — ${m.module_name}` }))} />
        <Choice label="Batch *" value={form.program_batch_id} onChange={(value) => update('program_batch_id', value)} required disabled={busy || !form.degree_program_id} empty="Select programme batch" options={options.batches.filter((b) => b.is_active && Number(b.degree_program_id) === Number(form.degree_program_id)).map((b) => ({ id: b.id, name: `${b.batch_code} · ${b.academic_year}` }))} />
      </div></Card>
      <Card className="programme-form-section"><div className="programme-form-title"><span>02</span><div><h2>Teaching session</h2><p>Sessions must start and finish on the same calendar day.</p></div></div><div className="programme-form-grid">
        <Field label="Teaching date *"><input type="date" required value={form.teaching_date} onChange={(event) => update('teaching_date', event.target.value)} disabled={busy} /></Field>
        <Choice label="Activity type *" value={form.activity_type_id} onChange={(value) => update('activity_type_id', value)} options={options.activity_types} empty="Select activity type" required disabled={busy} />
        <Field label="Start time *"><input type="time" required value={form.start_time} onChange={(event) => update('start_time', event.target.value)} disabled={busy} /></Field>
        <Field label="End time *"><input type="time" required value={form.end_time} onChange={(event) => update('end_time', event.target.value)} disabled={busy} /></Field>
        <div className="programme-duration"><span>Full teaching duration</span><strong>{duration == null ? '—' : `${hours(duration)} h`}</strong><span>{duration == null ? 'Enter valid start and end times' : `${duration} minutes per lecturer`}</span></div>
        <Field label="Session topic / title *"><input required pattern=".*\S.*" maxLength={255} value={form.topic || ''} onChange={(event) => update('topic', event.target.value)} disabled={busy} /></Field>
        <Field label="Venue"><input maxLength={255} value={form.venue || ''} onChange={(event) => update('venue', event.target.value)} disabled={busy} /></Field>
      </div></Card>
      <Card className="programme-form-section"><div className="programme-form-title"><span>03</span><div><h2>Lecturers</h2><p>Each selected lecturer automatically receives the full session duration.</p></div></div>
        <LecturerPicker selectedIds={form.allocations.map((a) => Number(a.staff_id))} disabled={busy || form.allocations.length >= 30} onPick={(person) => setForm((current) => current.allocations.some((a) => Number(a.staff_id) === Number(person.id)) ? current : { ...current, allocations: [...current.allocations, { staff_id: person.id, person }] })} />
        <div className="programme-allocated-lecturers">{form.allocations.map((allocation) => <div key={allocation.staff_id}><div><strong>{staffName(allocation.person)}</strong><p>{allocation.person?.staff_code || ''} {allocation.person?.department?.name || ''}</p></div><Button type="button" size="compact" disabled={busy} aria-label={`Remove ${staffName(allocation.person)}`} onClick={() => setForm((current) => ({ ...current, allocations: current.allocations.filter((a) => a.staff_id !== allocation.staff_id) }))}>Remove</Button></div>)}</div>
        {!form.allocations.length && <p className="programme-empty-note">Add existing lecturers. Their credited time is calculated automatically.</p>}
      </Card>
      {(conflicts || form.conflict_reason) && <Card className="programme-form-section"><Notice type="warning">An overlap was found. Confirm why this record should still be saved. The reason becomes part of its audit history.</Notice><label className="programme-check"><input type="checkbox" checked={form.acknowledge_conflicts} onChange={(event) => update('acknowledge_conflicts', event.target.checked)} />I have reviewed the overlapping schedule</label><Field label="Overlap explanation *"><textarea required value={form.conflict_reason} maxLength={2000} onChange={(event) => update('conflict_reason', event.target.value)} /></Field></Card>}
      <Notice>{error}</Notice>
      <div className="programme-form-footer"><p>Drafts and unapproved records do not count towards official hours.</p><div><Button as={Link} to="/other-programmes/sessions">Cancel</Button><Button type="submit" value="draft" disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</Button><Button type="submit" value="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save & submit'}</Button></div></div>
    </form>
  </>
}
