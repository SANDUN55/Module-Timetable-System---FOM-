import { withPhase } from '../utils/moduleLabel.js'
import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import Button from './ui/Button'

export default function RequestNotifications({ lecturer = false }) {
  const [data, setData] = useState({ count: 0, unread_count: 0, latest_id: 0, seen_id: 0, requests: [] })
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const root = useRef(null)
  const trigger = useRef(null)
  const panelId = useId()
  const seenThrough = useRef(0)
  const seenResults = useRef(new Set())
  useEffect(() => {
    const controller = new AbortController()
    let running = false
    const refresh = async () => {
      if (running || document.visibilityState === 'hidden') return
      running = true
      try {
        const r = await api.get('/reschedule-request-notifications', { signal: controller.signal, timeout: 8000 })
        if (!controller.signal.aborted) {
          const next = r.data.data
          if (!lecturer && next.latest_id <= seenThrough.current) { next.unread_count = 0; next.seen_id = Math.max(next.seen_id, seenThrough.current) }
          if (lecturer) {
            next.unread_ids = (next.unread_ids || []).filter((id) => !seenResults.current.has(id))
            next.unread_count = next.unread_ids.length
            next.requests = next.requests.map((item) => seenResults.current.has(item.id) ? { ...item, is_unread: false } : item)
          }
          setData(next); setFailed(false)
        }
      } catch { if (!controller.signal.aborted) setFailed(true) }
      finally { running = false; if (!controller.signal.aborted) setLoading(false) }
    }
    refresh()
    const timer = window.setInterval(refresh, 45000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('reschedule-requests-updated', refresh)
    return () => {
      controller.abort(); window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('reschedule-requests-updated', refresh)
    }
  }, [lecturer])
  useEffect(() => {
    const markRead = ({ detail }) => {
      if (detail.lecturer !== lecturer) return
      seenThrough.current = Math.max(seenThrough.current, detail.through)
      detail.ids.forEach((id) => seenResults.current.add(id))
      setData((current) => lecturer ? ({ ...current,
        unread_ids: (current.unread_ids || []).filter((id) => !seenResults.current.has(id)),
        unread_count: (current.unread_ids || []).filter((id) => !seenResults.current.has(id)).length,
        requests: current.requests.map((item) => seenResults.current.has(item.id) ? { ...item, is_unread: false } : item),
      }) : ({ ...current, seen_id: Math.max(current.seen_id, detail.through), unread_count: current.latest_id <= detail.through ? 0 : current.unread_count }))
    }
    window.addEventListener('reschedule-notifications-read', markRead)
    return () => window.removeEventListener('reschedule-notifications-read', markRead)
  }, [lecturer])
  useEffect(() => {
    if (!open || !data.unread_count || (!lecturer && !data.latest_id)) return undefined
    let active = true
    const through = data.latest_id
    const readIds = data.unread_ids || []
    api.post('/reschedule-request-notifications/read', lecturer ? { request_ids: readIds } : { through_id: through }, { silentSuccess: true, timeout: 8000 })
      .then(() => {
        if (!active) return
        seenThrough.current = Math.max(seenThrough.current, through)
        if (lecturer) readIds.forEach((id) => seenResults.current.add(id))
        setData((current) => lecturer ? ({ ...current, unread_count: (current.unread_ids || []).filter((id) => !readIds.includes(id)).length, unread_ids: (current.unread_ids || []).filter((id) => !readIds.includes(id)), requests: current.requests.map((r) => readIds.includes(r.id) ? { ...r, is_unread: false } : r) }) : ({ ...current, seen_id: Math.max(current.seen_id, through),
          unread_count: current.latest_id <= through ? 0 : current.unread_count }))
      }).catch(() => { /* Leave the badge unread if persistence fails. */ })
    return () => { active = false }
  }, [open, data.latest_id, data.unread_count, data.unread_ids, lecturer])
  useEffect(() => {
    if (!open) return undefined
    const dismiss = (e) => { if (!root.current?.contains(e.target)) setOpen(false) }
    const escape = (e) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape) }
  }, [open])
  return <div ref={root} className="relative">
    <Button ref={trigger} size="icon" type="button" title="Notifications" aria-label={`Notifications${data.unread_count ? `, ${data.unread_count} unread` : ''}`} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((v) => !v)}>
      <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
    </Button>
    {data.unread_count > 0 && <span aria-hidden="true" className="pointer-events-none absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#7A0019] px-1 text-[10px] font-bold text-white ring-2 ring-white">{data.unread_count > 99 ? '99+' : data.unread_count}</span>}
    {open && <section id={panelId} aria-label="Review notifications" className="fixed left-4 right-4 top-[76px] z-[100] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-3 sm:w-96">
      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3"><h2 className="text-sm font-semibold text-gray-900">Notifications</h2><span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">{data.count} {lecturer ? 'updates' : 'pending'}</span></div>
      {loading ? <p role="status" className="p-6 text-center text-sm text-gray-500">Loading…</p> : failed ? <p role="status" className="p-6 text-center text-sm text-gray-500">Unable to refresh notifications.</p> : data.requests.length === 0 ? <div className="p-8 text-center"><p className="text-sm font-semibold text-gray-800">You're all caught up</p><p className="mt-1 text-xs text-gray-500">{lecturer ? 'Request updates will appear here.' : 'No requests awaiting review.'}</p></div> : <div className="max-h-80 divide-y divide-gray-100 overflow-y-auto">{data.requests.map((r) => <Link key={r.id} to={`/reschedule-requests?${lecturer ? 'request' : 'review'}=${r.id}`} onClick={() => setOpen(false)} className="flex gap-3 px-4 py-3 transition hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none">
        <span aria-hidden="true" className={`mt-1 h-2 w-2 shrink-0 rounded-full ${(lecturer ? r.is_unread : r.id > data.seen_id) ? 'bg-[#7A0019]' : 'bg-gray-200'}`} />
        <div className="min-w-0"><p className="text-sm font-medium text-gray-900">{lecturer ? `Request ${r.status}` : 'Reschedule request'}</p><p className="mt-0.5 text-xs text-gray-600">{lecturer ? (r.status === 'approved' ? 'Your class change was approved.' : r.status === 'rejected' ? 'Your class change was declined.' : 'Your request has expired.') : `${r.requester?.name || 'Lecturer'} requested a class change.`}</p><p className="mt-1 truncate text-xs text-gray-500">{r.class_record?.topic || withPhase(r.class_record?.batch_module?.module?.name, r.class_record?.batch_module?.module) || `Class #${r.class_id}`}</p><p className="mt-1 text-[11px] text-gray-400">{new Date(lecturer ? r.updated_at : r.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p></div>
      </Link>)}</div>}
      <Link to="/reschedule-requests" onClick={() => setOpen(false)} className="block border-t border-gray-100 px-4 py-3 text-center text-sm font-semibold text-[#7A0019] hover:bg-gray-50">View all requests</Link>
    </section>}
  </div>
}
