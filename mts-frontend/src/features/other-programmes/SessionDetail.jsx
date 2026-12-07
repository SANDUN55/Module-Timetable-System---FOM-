import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Table from '../../components/ui/Table'
import { LoadingPanel } from '../../components/ui/Skeleton'
import useAuth from '../../hooks/useAuth'
import { useProgrammeRequest } from './data'
import { ActionDialog, Notice, PageHeading, SessionActions, Status } from './ui'
import { dateLabel, hours, label } from './utils'

function StoredValues({ value }) {
  if (!value) return <p>New record</p>
  return <div className="programme-stored-values"><strong>{value.topic || value.module_name || 'Teaching session'}</strong><p>{value.programme_code} · {value.module_name} · {value.batch_code}</p><p>{dateLabel(value.teaching_date)} · {value.start_time} – {value.end_time} · {value.duration_minutes} teaching minutes</p><p>{value.venue || 'No venue'} · Revision {value.revision}</p><ul>{(value.allocations || []).map((a) => <li key={a.staff_id}>{a.lecturer_name || `Staff #${a.staff_id}`}: {a.credited_minutes} minutes · {label(a.verification_status)}</li>)}</ul></div>
}
export default function SessionDetail() {
  const { id } = useParams(), { user } = useAuth(), location = useLocation(), navigate = useNavigate()
  const result = useProgrammeRequest(`/external-teaching-sessions/${id}`)
  const [action, setAction] = useState(null)
  const record = result.data?.data
  if (result.loading) return <LoadingPanel />
  if (result.error) return <><Notice>{result.error}</Notice><Button as={Link} to="/other-programmes/sessions">Back to sessions</Button></>
  return <>
    <PageHeading title={record.topic || record.activity_type?.name || 'Teaching session'} description={`${record.program?.name} · ${record.module?.module_code} · ${record.batch?.batch_code}`}><Button as={Link} to="/other-programmes/sessions">Back to sessions</Button></PageHeading>
    <Notice type="warning">{location.state?.warning}</Notice>
    <Card className="programme-section"><div className="programme-section-heading"><div><Status value={record.status} /><p>Revision {record.revision} · {hours(record.duration_minutes)} teaching hours</p></div><SessionActions showView={false} record={record} onAction={(record, action) => setAction({ record, action })} /></div>
      <dl className="programme-session-facts">{[['Teaching date', dateLabel(record.teaching_date)], ['Time', `${record.start_time} – ${record.end_time}`], ...(record.break_minutes > 0 ? [['Recorded break (historical)', `${record.break_minutes} minutes`]] : []), ['Activity', record.activity_type?.name], ['Module', record.module?.module_name], ['Venue', record.venue || 'Not assigned'], ['Academic year', record.batch?.academic_year], ['Allocation rule', label(record.allocation_rule)]].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      {record.remarks && <div className="programme-session-note"><strong>Remarks</strong><p>{record.remarks}</p></div>}
      {record.rejection_reason && <Notice type="warning">Rejection reason: {record.rejection_reason}</Notice>}
      {record.conflict_reason && <Notice type="warning">Documented overlap: {record.conflict_reason}</Notice>}
    </Card>
    <Card className="programme-section"><div className="programme-section-heading"><div><h2>Lecturer allocations & verification</h2><p>Each lecturer verifies their own credited teaching after the session ends.</p></div></div>
      <Table><thead><tr><th>Lecturer</th><th>Department</th><th>Credited minutes</th><th>Credited hours</th><th>Verification</th><th>Verified at</th></tr></thead><tbody>{record.allocations.map((allocation) => <tr key={allocation.id} data-own={Number(allocation.staff_id) === Number(user.staff?.id)}><td><strong>{allocation.lecturer_name}</strong>{Number(allocation.staff_id) === Number(user.staff?.id) && <span className="programme-own-label">You</span>}</td><td>{allocation.department || 'Unassigned'}</td><td>{allocation.credited_minutes}</td><td>{hours(allocation.credited_minutes)}</td><td><Status value={allocation.verification_status} /></td><td>{allocation.verified_at ? new Date(allocation.verified_at).toLocaleString() : 'Awaiting participation confirmation'}</td></tr>)}</tbody></Table>
    </Card>
    <Card className="programme-section"><div className="programme-section-heading"><div><h2>Record history</h2><p>Previous approved values and responsible users remain available after corrections.</p></div></div>
      <ol className="programme-history">{(result.data.history || []).map((event) => <li key={event.id}><div><strong>{label(event.action)}</strong><Status value={event.new_status} /></div><p>{event.actor?.name} · {new Date(event.created_at).toLocaleString()} · Revision {event.revision}</p>{event.reason && <p className="programme-history-reason">{event.reason}</p>}
        <details><summary>View recorded values</summary><div className="programme-history-values"><div><h3>Before</h3><StoredValues value={event.previous_values} /></div><div><h3>After</h3><StoredValues value={event.updated_values} /></div></div></details>
      </li>)}</ol>
    </Card>
    {action && <ActionDialog {...action} onClose={() => setAction(null)} onDone={() => { const deleted = action.action === 'delete'; setAction(null); if (deleted) navigate('/other-programmes/sessions'); else { navigate(location.pathname, { replace: true, state: {} }); result.reload() } }} />}
  </>
}
