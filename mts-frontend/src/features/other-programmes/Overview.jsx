import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import { LoadingPanel } from '../../components/ui/Skeleton'
import { useProgrammeRequest, useProgrammes } from './data'
import { PageHeading, Notice, Status } from './ui'
import { hours, label, dateLabel } from './utils'
import useAuth from '../../hooks/useAuth'

export default function Overview() {
  const { hasAnyRoleId } = useAuth()
  const isLecturer = hasAnyRoleId(6)
  const { options } = useProgrammes()
  const { data, loading, error, reload } = useProgrammeRequest('/other-programmes/overview')
  const summary = data?.data
  return <>
    <PageHeading title="Other degree programmes" description="Record teaching, confirm participation and bring every approved hour together.">
      <Button onClick={reload}>Refresh</Button>{options.capabilities.create && <Button as={Link} to="/other-programmes/sessions/create" variant="primary">+ Add teaching session</Button>}
    </PageHeading>
    <Notice>{error}</Notice>
    {loading ? <LoadingPanel /> : summary && <>
      <section className="programme-overview-stats" aria-label="Programme teaching summary">
        {[
          ['Programmes', summary.total_programmes, 'Across your responsibilities'],
          ['Teaching sessions', summary.total_sessions, 'Recorded teaching sessions'],
          ['Awaiting verification', summary.status_counts.submitted || 0, 'Lecturer participation pending'],
          ['Awaiting approval', summary.status_counts.lecturer_verified || 0, 'Ready for coordinator review'],
          ['Approved hours', hours(summary.approved_minutes), 'Verified and approved credits'],
        ].map(([title, value, note]) => <Card className="programme-stat" key={title}><p>{title}</p><strong>{value}</strong><span>{note}</span></Card>)}
      </section>
      <div className="programme-overview-grid">
        <Card className="programme-section"><div className="programme-section-heading"><div><h2>Teaching workflow</h2><p>Only approved lecturer allocations enter official totals.</p></div></div>
          <ol className="programme-workflow">{['draft', 'submitted', 'lecturer_verified', 'approved'].map((status, index) => <li key={status}><span>{index + 1}</span><div><strong>{label(status)}</strong><p>{['Prepare the session and select lecturers for full-duration credit.', 'Send the record to each assigned lecturer.', 'Every lecturer confirms their own participation.', 'The programme coordinator approves the verified record.'][index]}</p></div></li>)}</ol>
          <div className="programme-quick-links"><Button as={Link} to="/other-programmes/sessions">View teaching sessions</Button><Button as={Link} to={isLecturer ? '/lecture-hours' : '/other-programmes/reports'}>{isLecturer ? 'View teaching hours' : 'View combined reports'}</Button></div>
        </Card>
        <Card className="programme-section"><div className="programme-section-heading"><div><h2>Recent activity</h2><p>An audit trail of changes to your teaching records.</p></div></div>
          {summary.recent_activity.length ? <ul className="programme-activity-list">{summary.recent_activity.map((event) => <li key={event.id}><span className="programme-activity-dot" /><div><Link to={`/other-programmes/sessions/${event.external_teaching_session_id}`}>{label(event.action)} · Session #{event.external_teaching_session_id}</Link><p>{event.actor?.name} · {dateLabel(event.created_at)}</p></div><Status value={event.new_status} /></li>)}</ul> : <p className="programme-empty-note">Teaching activity will appear here once records are created.</p>}
        </Card>
      </div>
    </>}
  </>
}
