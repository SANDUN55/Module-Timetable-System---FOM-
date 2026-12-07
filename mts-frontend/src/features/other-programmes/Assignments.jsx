import { useRef, useState } from 'react'
import api from '../../api/axios'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Table from '../../components/ui/Table'
import { apiErrorMessage } from '../../utils/apiErrors'
import { useProgrammeRequest, useProgrammes } from './data'
import { Choice, Field, Notice, Pager, ProgrammeModal } from './ui'
import { label } from './utils'
import { getRoleId } from '../../utils/auth'

export default function Assignments() {
  const { options } = useProgrammes()
  const [page, setPage] = useState(1), [open, setOpen] = useState(false), [search, setSearch] = useState('')
  const [form, setForm] = useState({ degree_program_id: '', user_id: '', role_id: '', role_type: 'manager', is_active: true })
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const pending = useRef(false)
  const list = useProgrammeRequest('/program-assignments', { page })
  const users = useProgrammeRequest(open ? '/program-assignments/options' : null, { search })
  const availableUsers = [...(users.data?.data || [])]
  if (form.user && !availableUsers.some((user) => Number(user.id) === Number(form.user.id))) availableUsers.unshift({ ...form.user, roles: form.role ? [{ ...form.role, canonical_id: getRoleId({ role: form.role }) }] : [] })
  const roles = availableUsers.find((user) => Number(user.id) === Number(form.user_id))?.roles || []
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const save = async (event) => {
    event.preventDefault(); if (pending.current) return
    pending.current = true; setBusy(true); setError('')
    try { await api.post('/program-assignments', form); setOpen(false); list.reload() }
    catch (failure) { setError(apiErrorMessage(failure, 'Could not save programme responsibility.')) }
    finally { pending.current = false; setBusy(false) }
  }
  return <Card className="programme-section"><div className="programme-section-heading"><div><h2>Programme responsibilities</h2><p>Assignments grant access only while the user is acting in the assigned MTS role.</p></div><Button onClick={() => { setError(''); setSearch(''); setForm({ degree_program_id: '', user_id: '', role_id: '', role_type: 'manager', is_active: true }); setOpen(true) }}>Assign responsibility</Button></div>
    <Notice>{list.error}</Notice>
    <Table><thead><tr><th>Programme</th><th>User</th><th>Responsibility</th><th>MTS role</th><th>Status</th><th>Actions</th></tr></thead><tbody>{(list.data?.data || []).map((item) => <tr key={item.id}><td>{item.program?.code}</td><td>{item.user?.name}</td><td>{label(item.role_type)}</td><td>{item.role?.name}</td><td>{item.is_active ? 'Active' : 'Inactive'}</td><td><Button size="compact" onClick={() => { setForm({ ...item }); setError(''); setSearch(item.user?.username || ''); setOpen(true) }}>Edit</Button></td></tr>)}{!list.data?.data?.length && <tr><td colSpan={6}>{list.loading ? 'Loading responsibilities…' : 'No programme responsibilities assigned.'}</td></tr>}</tbody></Table>
    <Pager pagination={list.data} onPage={setPage} page={page} />
    {open && <ProgrammeModal title="Programme responsibility" busy={busy} onClose={() => setOpen(false)}><form onSubmit={save} className="programme-modal-form"><Notice>{error}</Notice>
      <Choice label="Programme *" disabled={busy || Boolean(form.id)} value={form.degree_program_id} onChange={(value) => update('degree_program_id', value)} options={options.programmes.filter((p) => !p.is_mbbs)} empty="Select programme" required />
      <Field label="Find an existing user"><input type="search" disabled={busy || Boolean(form.id)} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or username…" /></Field>
      <Notice>{users.error}</Notice>
      <Choice label="User *" disabled={busy || Boolean(form.id)} value={form.user_id} onChange={(value) => { update('user_id', value); update('role_id', '') }} options={availableUsers.filter((user) => user.roles.length).map((user) => ({ id: user.id, name: `${user.name} (${user.username})` }))} empty={users.loading ? 'Loading users…' : 'Select existing user'} required />
      <Choice label="Responsibility *" disabled={busy || Boolean(form.id)} value={form.role_type} onChange={(value) => { update('role_type', value); update('role_id', '') }} options={[{ value: 'manager', label: 'Programme timetable manager' }, { value: 'coordinator', label: 'Programme coordinator' }]} empty="Select responsibility" required />
      <Choice label="Use with MTS role *" value={form.role_id} onChange={(value) => update('role_id', value)} options={roles.filter((role) => (form.role_type === 'manager' ? [2, 5] : [2, 4]).includes(role.canonical_id))} empty="Select assigned account role" required />
      <label className="programme-check"><input type="checkbox" checked={form.is_active} onChange={(event) => update('is_active', event.target.checked)} />Active responsibility</label>
      <footer><Button type="button" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save responsibility'}</Button></footer>
    </form></ProgrammeModal>}
  </Card>
}
