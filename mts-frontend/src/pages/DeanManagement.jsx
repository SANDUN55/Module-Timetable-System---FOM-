import { useEffect, useState } from 'react'
import api from '../api/axios'
import Layout from '../components/Layout'
import Button from '../components/ui/Button'
import Select from '../components/ui/Select'
import { LoadingPanel } from '../components/ui/Skeleton'
import { apiErrorMessage } from '../utils/apiErrors'

export default function DeanManagement() {
  const [dean, setDean] = useState(null)
  const [users, setUsers] = useState([])
  const [selected, setSelected] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([api.get('/dean', { signal: controller.signal }), api.get('/users', { signal: controller.signal })])
      .then(([current, accounts]) => { if (!controller.signal.aborted) { setDean(current.data.data); setUsers(accounts.data.data || []); setReady(true) } })
      .catch((err) => { if (!controller.signal.aborted) { setError(apiErrorMessage(err, 'Could not load Dean assignment.')); setReady(false) } })
    return () => controller.abort()
  }, [reload])
  const save = async (remove = false) => {
    if (busy) return
    setBusy(true); setError(''); setMessage('')
    try {
      if (remove) await api.delete('/dean', { data: { current_user_id: dean.id } })
      else if (dean) await api.put('/dean', { user_id: Number(selected), current_user_id: dean.id })
      else await api.post('/dean', { user_id: Number(selected) })
      setSelected(''); setMessage(remove ? 'Dean assignment removed.' : dean ? 'Dean replaced successfully.' : 'Dean assigned successfully.'); setReload((n) => n + 1)
    } catch (err) { setError(apiErrorMessage(err, 'Could not update Dean assignment.')); setReload((n) => n + 1) }
    finally { setBusy(false) }
  }
  return <Layout><div className="space-y-6"><header><h1 className="text-2xl font-bold">Dean assignment</h1><p className="mt-2 text-sm text-slate-600">Choose the faculty Dean from existing staff accounts. Only one Dean may be assigned, including disabled accounts.</p></header>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{message}</p>}
    {!ready ? <><LoadingPanel label="Loading Dean assignment" />{error && <Button onClick={() => setReload((n) => n + 1)}>Retry</Button>}</> : <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-lg font-semibold">Current Dean</h2><p className="mt-3 font-medium">{dean?.name || 'No Dean assigned'}</p>{dean && <p className="mt-1 text-sm text-slate-500">{dean.username} | {dean.is_active ? 'Account enabled' : 'Account disabled - assignment retained'}</p>}
      <form className="mt-6 space-y-4" onSubmit={(event) => { event.preventDefault(); save() }}><label htmlFor="dean-candidate" className="block text-sm font-semibold">{dean ? 'Replace with staff account' : 'Staff account'}</label><Select id="dean-candidate" value={selected} onValueChange={setSelected} disabled={busy} required><option value="">Choose a staff member</option>{users.filter((u) => u.staff_id && u.is_active && u.id !== dean?.id).map((u) => <option key={u.id} value={u.id}>{u.name} ({u.username}){u.staff?.department?.name ? ' | ' + u.staff.department.name : ''}</option>)}</Select><p className="text-xs leading-5 text-slate-500">Replacement removes the previous assignment and assigns the selected account in a single transaction. Other account roles are retained.</p><div className="flex flex-wrap gap-3"><Button type="submit" variant="primary" disabled={busy || !selected}>{busy ? 'Saving...' : dean ? 'Replace Dean' : 'Assign Dean'}</Button>{dean && <Button type="button" variant="danger" disabled={busy} onClick={() => save(true)}>Remove Dean assignment</Button>}</div></form></section>}
  </div></Layout>
}
