import { withPhase } from '../utils/moduleLabel.js'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Layout from '../components/Layout'
import Button from '../components/ui/Button'
import Select from '../components/ui/Select'
import { LoadingPanel } from '../components/ui/Skeleton'
import api from '../api/axios'
import useAuth from '../hooks/useAuth'
import { useFeedbackState } from '../utils/feedback'
import { classTiming, timetableClassDate } from '../utils/publicClassSchedule'

const field = 'mt-1.5 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-normal text-gray-900 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10'
const label = 'block text-sm font-medium text-gray-700'
const tones = { pending: 'bg-amber-50 text-amber-700', approved: 'bg-emerald-50 text-emerald-700', rejected: 'bg-red-50 text-red-700', expired: 'bg-gray-100 text-gray-500' }
const date = (v) => v ? new Date(`${v}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No date'
function Slot({ value, proposed }) {
  return <div className={`min-w-0 rounded-xl p-3 ${proposed ? 'bg-[#7A0019]/5' : 'bg-gray-50'}`}>
    <p className={`mb-1 text-xs font-medium ${proposed ? 'text-[#7A0019]' : 'text-gray-500'}`}>{proposed ? 'Proposed' : 'Original'}</p>
    <p className="text-sm font-semibold text-gray-900">{date(value.class_date)}</p>
    <p className="mt-0.5 text-sm text-gray-600">{value.start_time} – {value.end_time}</p>
    <p className="mt-1 truncate text-xs text-gray-500" title={value.venue}>{value.venue || 'Venue unassigned'}</p>
  </div>
}
export default function RescheduleRequests() {
  const [searchParams, setSearchParams] = useSearchParams()
  const reviewId = Number(searchParams.get('review') || searchParams.get('request')) || null
  const { hasAnyRoleId } = useAuth()
  const isChair = hasAnyRoleId(4)
  const canReview = isChair || hasAnyRoleId(1, 2)
  const [requests, setRequests] = useState([])
  const [classes, setClasses] = useState([])
  const [selected, setSelected] = useState('')
  const selectedClass = classes.find((item) => String(item.id) === selected)
  const [form, setForm] = useState({ class_date: '', start_time: '', end_time: '', venue: '', reason: '' })
  const [notes, setNotes] = useState({})
  const [busy, setBusy] = useState(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [creating, setCreating] = useState(!canReview)
  const [classLoading, setClassLoading] = useState(!canReview)
  const [tab, setTab] = useState(searchParams.has('request') ? 'all' : 'pending')
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState(null)
  const [pageTime, setPageTime] = useState(() => Date.now())
  const [, setError] = useFeedbackState('error')
  useEffect(() => {
    if (reviewId && !loading) document.getElementById(`request-${reviewId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [reviewId, loading])
  useEffect(() => {
    const controller = new AbortController()
    api.get('/reschedule-requests', { signal: controller.signal, timeout: 12000 })
      .then((r) => {
        const items = r.data.data || []
        setRequests(items); setFailed(false)
        const ids = items.filter((item) => ['approved', 'rejected', 'expired'].includes(item.status)).map((item) => item.id)
        const through = Math.max(0, ...items.filter((item) => item.status === 'pending').map((item) => item.id))
        if ((canReview && !through) || (!canReview && !ids.length)) return
        api.post('/reschedule-request-notifications/read', canReview ? { through_id: through } : { request_ids: ids }, { silentSuccess: true, timeout: 8000 })
          .then(() => {
            window.dispatchEvent(new CustomEvent('reschedule-notifications-read', { detail: { lecturer: !canReview, ids, through } }))
          }).catch(() => { /* Reading notifications must not block the request page. */ })
      })
      .catch((err) => { if (!controller.signal.aborted) { setFailed(true); setError(err.response?.data?.message || 'Could not load requests.') } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [retry, setError, canReview])
  useEffect(() => {
    if (canReview) return undefined
    const controller = new AbortController()
    api.get('/classes', { signal: controller.signal, timeout: 12000 })
      .then((r) => setClasses(r.data.data || []))
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Could not load assigned classes.') })
      .finally(() => { if (!controller.signal.aborted) setClassLoading(false) })
    return () => controller.abort()
  }, [canReview, setError])
  const openForm = async () => {
    setPageTime(Date.now())
    setCreating(true)
    if (classes.length) return
    setClassLoading(true)
    try { const r = await api.get('/classes', { timeout: 12000 }); setClasses(r.data.data || []) }
    catch (err) { setError(err.response?.data?.message || 'Could not load classes.'); setCreating(false) }
    finally { setClassLoading(false) }
  }
  const choose = (id) => {
    setSelected(id)
    const c = classes.find((item) => String(item.id) === id)
    if (c) setForm({ class_date: timetableClassDate(c.class_date), start_time: c.start_time?.slice(0, 5) || '', end_time: c.end_time?.slice(0, 5) || '', venue: c.venue || '', reason: '' })
  }
  const submit = async (e) => {
    e.preventDefault(); setBusy('new')
    try {
      const r = await api.post(`/classes/${selected}/reschedule-requests`, form, { timeout: 12000 })
      setRequests((items) => [{ ...r.data.data, class_record: classes.find((c) => String(c.id) === selected) }, ...items])
      setSelected(''); setCreating(false); setTab('pending')
      window.dispatchEvent(new Event('reschedule-requests-updated'))
    } catch (err) { setError(err.response?.data?.message || 'Could not submit request.') }
    finally { setBusy(null) }
  }
  const review = async (r, decision) => {
    setBusy(r.id)
    try {
      await api.post(`/reschedule-requests/${r.id}/review`, { decision, review_note: notes[r.id] || null }, { timeout: 12000 })
      setRequests((items) => items.map((item) => item.id === r.id ? { ...item, status: decision, review_note: notes[r.id] || null } : item))
      setExpanded(null)
      setSearchParams({}, { replace: true })
      window.dispatchEvent(new Event('reschedule-requests-updated'))
      if (decision === 'approved') window.dispatchEvent(new Event('classes-updated'))
    } catch (err) { setError(err.response?.data?.message || 'Could not review request.') }
    finally { setBusy(null) }
  }
  const pending = new Set(requests.filter((r) => r.status === 'pending').map((r) => r.class_id))
  const unavailableReason = (c) => {
    if (pending.has(c.id)) return 'Request pending'
    if (c.batch_module?.status === 'completed') return 'Module completed'
    if (!['draft', 'published', 'scheduled'].includes(c.status)) return c.status
    const start = classTiming(c).start
    if (start === null) return 'Time not set'
    if (start <= pageTime) return 'Class has already started'
    return ''
  }
  const visible = requests.filter((r) => (tab === 'all' || r.status === tab || r.id === reviewId)
    && [r.class_record?.topic, r.class_record?.batch_module?.module?.name, r.class_record?.batch_module?.module?.phase?.name, r.requester?.name].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  return <Layout><div className="min-h-screen bg-gray-50 p-4 sm:p-6"><div className="mx-auto max-w-6xl space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#7A0019] text-white"><svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18m-13 5h5" /></svg></span><div><h1 className="text-2xl font-bold text-gray-900">Reschedule requests</h1><p className="mt-1 text-sm text-gray-500">{isChair ? 'Review requests for the modules you chair.' : canReview ? 'Module chairs normally review requests. Intervene only in emergencies or when no chair is available.' : 'Request a change from your module chair and track the decision.'}</p></div></div>
      {!canReview && <Button variant="primary" disabled={creating || loading || failed} onClick={openForm}>+ New request</Button>}
    </header>
    {creating && <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4"><h2 className="font-semibold text-gray-900">New request</h2><Button size="compact" disabled={busy !== null} onClick={() => setCreating(false)}>Close</Button></div>
      {classLoading ? <div className="p-5"><LoadingPanel compact /></div> : <form onSubmit={submit} className="space-y-4 p-5">
        <label className={label}>Assigned class *<Select required disabled={busy !== null} value={selected} onValueChange={choose} className={field}><option value="">Select a class</option>{classes.map((c) => <option key={c.id} value={c.id}>{withPhase(c.batch_module?.module?.name, c.batch_module?.module)} · {c.topic || 'Class'} · {date(timetableClassDate(c.class_date))} {c.start_time?.slice(0, 5)}{c.status === 'draft' ? ' · Draft' : ''}{unavailableReason(c) ? ` (${unavailableReason(c)})` : ''}</option>)}</Select></label>
        {!classes.length && <p className="text-sm text-gray-500">No classes assigned to your lecturer profile.</p>}
        {selected && unavailableReason(classes.find((c) => String(c.id) === selected)) && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{unavailableReason(classes.find((c) => String(c.id) === selected))}. Select another class to request a change.</p>}
        {selected && <fieldset disabled={busy !== null} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">{[['class_date', 'New date', 'date'], ['start_time', 'Start time', 'time'], ['end_time', 'End time', 'time']].map(([key, title, type]) => <label key={key} className={label}>{title} *<input required type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={field} /></label>)}</div>
          <div className="grid gap-4 sm:grid-cols-2"><div className={label}>Venue<p className="mt-1 font-normal text-slate-700">{selectedClass?.laboratory_id ? form.venue : 'No venue'}</p>{selectedClass?.laboratory_id && <p className="mt-2 text-xs font-normal text-slate-500">The laboratory stays assigned. An administrator can change it in Edit Class. Availability is checked when this request is approved.</p>}</div><label className={label}>Reason *<textarea required rows={2} maxLength={1000} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className={field} /></label></div>
          <div className="flex justify-end border-t border-gray-100 pt-4"><Button variant="primary" type="submit" disabled={busy !== null || Boolean(unavailableReason(classes.find((c) => String(c.id) === selected)))}>{busy === 'new' ? 'Submitting…' : 'Submit request'}</Button></div>
        </fieldset>}
      </form>}
    </section>}
    <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="flex flex-col justify-between gap-3 border-b border-gray-100 p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1" aria-label="Request status">{['pending', 'approved', 'rejected', 'expired', 'all'].map((status) => <button key={status} type="button" aria-pressed={tab === status} onClick={() => setTab(status)} className={`rounded-lg px-3 py-2 text-sm font-medium capitalize transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7A0019] ${tab === status ? 'bg-[#7A0019]/10 text-[#7A0019]' : 'text-gray-500 hover:bg-gray-50'}`}>{status}<span className="ml-2 text-xs opacity-70">{requests.filter((r) => status === 'all' || r.status === status).length}</span></button>)}</div>
        <input aria-label="Search requests" placeholder="Search requests…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#7A0019] sm:w-60" />
      </div>
      {loading ? <div className="p-6"><LoadingPanel /></div> : failed ? <div className="space-y-3 py-12 text-center"><p className="text-sm text-gray-500">Requests could not be loaded.</p><Button onClick={() => { setLoading(true); setRetry((n) => n + 1) }}>Try again</Button></div> : !visible.length ? <div className="px-5 py-14 text-center"><span aria-hidden="true" className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gray-50 text-xl text-gray-400">✓</span><h2 className="text-sm font-semibold text-gray-900">{search ? 'No matching requests' : tab === 'pending' ? 'No pending requests' : 'No requests yet'}</h2><p className="mt-1 text-sm text-gray-500">{search ? 'Try another name or class.' : 'Class change requests will appear here.'}</p></div> : <div className="divide-y divide-gray-100">
        {visible.map((r) => <article id={`request-${r.id}`} key={r.id} className={`scroll-mt-24 p-5 ${reviewId === r.id ? 'bg-amber-50/30' : ''}`}>
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-medium text-gray-500">{withPhase(r.class_record?.batch_module?.module?.name || 'Class request', r.class_record?.batch_module?.module)}{r.class_record?.batch_module?.batch?.batch_number && ` ? Batch ${r.class_record.batch_module.batch.batch_number}`}</p><h2 className="mt-1 text-sm font-semibold text-gray-900">{r.class_record?.topic || `Class #${r.class_id}`}</h2><p className="mt-1 text-xs text-gray-400">{r.requester?.name ? `${r.requester.name} · ` : ''}{new Date(r.created_at).toLocaleDateString('en-GB')}</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize ${tones[r.status] || 'bg-gray-50 text-gray-600'}`}>{r.status}</span></div>
          <div className="mt-4 grid grid-cols-2 gap-3"><Slot value={r.original} /><Slot value={r.proposed} proposed /></div>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm text-gray-600">{r.reason}</p>
          {r.review_note && <p className="mt-2 break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-500">Review: {r.review_note}</p>}
          {canReview && r.status === 'pending' && <div className="mt-4">{expanded !== r.id && reviewId !== r.id ? <div className="flex justify-end"><Button size="compact" onClick={() => setExpanded(r.id)}>{isChair ? 'Review request' : 'Emergency review'}</Button></div> : <div className="space-y-3 border-t border-gray-100 pt-4">
            <label className={label}>Review note<textarea rows={2} maxLength={1000} placeholder="Required when rejecting" value={notes[r.id] || ''} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} className={field} disabled={busy !== null} /></label>
            <div className="flex flex-wrap justify-end gap-2"><Button disabled={busy !== null} onClick={() => { setExpanded(null); setSearchParams({}, { replace: true }) }}>Cancel</Button><Button variant="danger" disabled={busy !== null || !notes[r.id]?.trim()} onClick={() => review(r, 'rejected')}>Reject</Button><Button variant="primary" disabled={busy !== null} onClick={() => review(r, 'approved')}>{busy === r.id ? 'Saving…' : 'Approve change'}</Button></div>
          </div>}</div>}
        </article>)}
      </div>}
    </section>
  </div></div></Layout>
}
