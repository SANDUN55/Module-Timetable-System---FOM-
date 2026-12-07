import { useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import { LoadingPanel } from '../../components/ui/Skeleton'
import { useProgrammeRequest, useProgrammes } from './data'
import { ActionDialog, Choice, Field, LecturerFilter, Notice, PageHeading, Pager, SessionActions, Status } from './ui'
import { dateLabel, hours, label, statuses } from './utils'

export default function Sessions({ queue = '' }) {
  const { options } = useProgrammes()
  const [filters, setFilters] = useState({ search: '', degree_program_id: '', program_module_id: '', program_batch_id: '', lecturer_id: '', status: '', from: '', to: '' })
  const [page, setPage] = useState(1), [action, setAction] = useState(null)
  const list = useProgrammeRequest('/external-teaching-sessions', { ...filters, page, queue })
  const update = (key, value) => { setFilters((current) => ({ ...current, [key]: value, ...(key === 'degree_program_id' ? { program_module_id: '', program_batch_id: '' } : {}) })); setPage(1) }
  const title = queue === 'approval' ? 'Teaching approvals' : queue === 'verification' ? 'My teaching verification' : 'Teaching sessions'
  if (queue && !options.capabilities[queue === 'approval' ? 'approve' : 'verify']) return <Notice>This role is not authorized to access this queue.</Notice>
  return <>
    <PageHeading title={title} description={queue === 'verification' ? 'Confirm your own participation and credited minutes after each session has finished.' : queue === 'approval' ? 'Review lecturer verification and approve programme teaching records.' : 'Manage programme teaching from first draft to verified, approved hours.'}>
      <Button onClick={list.reload}>Refresh</Button>{!queue && options.capabilities.create && <Button as={Link} to="/other-programmes/sessions/create" variant="primary">+ Add teaching session</Button>}
    </PageHeading>
    <Card className="programme-section"><div className="programme-filters programme-session-filters">
      <Field label="Search"><input type="search" placeholder="Search topic or module…" value={filters.search} onChange={(event) => update('search', event.target.value)} /></Field>
      <Choice label="Programme" value={filters.degree_program_id} onChange={(value) => update('degree_program_id', value)} options={options.programmes.filter((p) => !p.is_mbbs)} />
      <Choice label="Module" value={filters.program_module_id} onChange={(value) => update('program_module_id', value)} options={options.modules.filter((m) => !filters.degree_program_id || Number(m.degree_program_id) === Number(filters.degree_program_id)).map((m) => ({ id: m.id, name: `${m.module_code} — ${m.module_name}` }))} />
      <Choice label="Batch" value={filters.program_batch_id} onChange={(value) => update('program_batch_id', value)} options={options.batches.filter((b) => !filters.degree_program_id || Number(b.degree_program_id) === Number(filters.degree_program_id)).map((b) => ({ id: b.id, name: b.batch_code }))} />
      <LecturerFilter value={filters.lecturer_id} onChange={(value) => update('lecturer_id', value)} initial={options.lecturers} />
      <Choice label="Status" value={filters.status} onChange={(value) => update('status', value)} options={statuses.map((status) => ({ value: status, label: label(status) }))} />
      <Field label="From"><input type="date" value={filters.from} onChange={(event) => update('from', event.target.value)} /></Field>
      <Field label="To"><input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => update('to', event.target.value)} /></Field>
    </div></Card>
    <Notice>{list.error}</Notice>
    <Card className="programme-section"><div className="programme-section-heading"><div><h2>{queue ? 'Records awaiting action' : 'Programme teaching records'}</h2><p>{list.data?.meta?.total ?? 0} matching records</p></div></div>
      {list.loading ? <LoadingPanel /> : <Table><thead><tr><th>Session</th><th>Programme / module</th><th>Schedule</th><th>Lecturers / credit</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {(list.data?.data || []).map((record) => <tr key={record.id}>
          <td><Link className="programme-text-link" to={`/other-programmes/sessions/${record.id}`}>{record.topic || record.activity_type?.name || 'Teaching session'}</Link><p className="programme-muted">{record.duration_minutes} teaching minutes · {hours(record.duration_minutes)} h</p></td>
          <td><strong>{record.program?.code}</strong><p>{record.module?.module_code} · {record.batch?.batch_code}</p></td>
          <td>{dateLabel(record.teaching_date)}<p className="programme-muted">{record.start_time} – {record.end_time}</p></td>
          <td><ul className="programme-allocation-list">{record.allocations.map((a) => <li key={a.id}><span>{a.lecturer_name}</span><span>{hours(a.credited_minutes)} h <span className="programme-muted">{a.verification_status === 'verified' ? '✓' : 'Pending'}</span></span></li>)}</ul></td>
          <td><Status value={record.status} /></td><td><SessionActions record={record} onAction={(record, action) => setAction({ record, action })} /></td>
        </tr>)}
        {!list.data?.data?.length && <tr><td colSpan={6}><div className="programme-empty-note">No teaching records match this view.</div></td></tr>}
      </tbody></Table>}
      <Pager pagination={list.data?.meta} onPage={setPage} page={page} />
    </Card>
    {action && <ActionDialog {...action} onClose={() => setAction(null)} onDone={() => { setAction(null); list.reload() }} />}
  </>
}
