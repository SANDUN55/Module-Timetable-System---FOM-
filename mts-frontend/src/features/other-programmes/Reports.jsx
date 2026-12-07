import { useState } from 'react'
import api from '../../api/axios'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import { LoadingPanel } from '../../components/ui/Skeleton'
import { apiErrorMessage } from '../../utils/apiErrors'
import { useProgrammeRequest, useProgrammes } from './data'
import { Choice, Field, Notice, PageHeading, Pager } from './ui'
import { hours, label, params, statuses } from './utils'

export default function Reports() {
  const { options } = useProgrammes()
  const [filters, setFilters] = useState({ lecturer_id: '', department_id: '', degree_program_id: '', from: '', to: '', month: '', academic_year: '', activity_type_id: '', approval_status: '' })
  const [page, setPage] = useState(1), [exporting, setExporting] = useState(''), [exportError, setExportError] = useState('')
  const report = useProgrammeRequest('/teaching-hours/combined', { ...filters, page })
  const data = report.data?.data
  const update = (key, value) => { setFilters((current) => ({ ...current, [key]: value, ...(['from', 'to'].includes(key) ? { month: '' } : key === 'month' ? { from: '', to: '' } : {}) })); setPage(1) }
  const download = async (format) => {
    if (exporting) return
    setExporting(format); setExportError('')
    try {
      const response = await api.get('/teaching-hours/export', { params: params({ ...filters, format }), responseType: 'blob', timeout: 120000 })
      const url = URL.createObjectURL(response.data), anchor = document.createElement('a')
      anchor.href = url; anchor.download = `combined-teaching-hours.${format}`; document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (failure) {
      let message = apiErrorMessage(failure, 'Could not export this report.')
      if (failure.response?.data instanceof Blob) { try { const body = JSON.parse(await failure.response.data.text()); message = Object.values(body.errors || {}).flat().join(' ') || body.message || message } catch { /* The request error is sufficient. */ } }
      setExportError(message)
    } finally { setExporting('') }
  }
  const maxMonth = Math.max(1, ...(data?.months || []).map((month) => month.held_minutes))
  return <>
    <PageHeading title="Combined teaching hours" description="MBBS teaching and approved programme allocations, calculated from the same source for dashboards and exports."><Button disabled={Boolean(exporting) || report.loading} onClick={() => download('xlsx')}>{exporting === 'xlsx' ? 'Preparing…' : 'Export Excel'}</Button><Button variant="primary" disabled={Boolean(exporting) || report.loading} onClick={() => download('pdf')}>{exporting === 'pdf' ? 'Preparing…' : 'Export PDF'}</Button></PageHeading>
    <Card className="programme-section"><div className="programme-filters programme-report-filters">
      <Choice label="Lecturer" value={filters.lecturer_id} onChange={(value) => update('lecturer_id', value)} options={(data?.lecturer_options || []).map((p) => ({ id: p.id, name: p.name }))} />
      <Choice label="Department" value={filters.department_id} onChange={(value) => update('department_id', value)} options={data?.department_options || data?.departments || options.departments} />
      <Choice label="Degree programme" value={filters.degree_program_id} onChange={(value) => update('degree_program_id', value)} options={options.programmes} />
      <Field label="From"><input type="date" value={filters.from} onChange={(event) => update('from', event.target.value)} /></Field>
      <Field label="To"><input type="date" min={filters.from || undefined} value={filters.to} onChange={(event) => update('to', event.target.value)} /></Field>
      <Field label="Month"><input type="month" value={filters.month} onChange={(event) => update('month', event.target.value)} /></Field>
      <Field label="Academic year"><input value={filters.academic_year} placeholder="e.g. 2026/2027" onChange={(event) => update('academic_year', event.target.value)} /></Field>
      <Choice label="Activity type" value={filters.activity_type_id} onChange={(value) => update('activity_type_id', value)} options={options.activity_types} />
      <Choice label="Approval status" value={filters.approval_status} onChange={(value) => update('approval_status', value)} options={statuses.map((status) => ({ value: status, label: label(status) }))} empty="Approved / eligible only" />
    </div></Card>
    <Notice>{report.error || exportError}</Notice>
    {filters.approval_status && filters.approval_status !== 'approved' && <Notice type="info">Unapproved and cancelled programme records contribute zero official teaching hours. Workflow counts are shown separately.</Notice>}
    {report.loading ? <LoadingPanel /> : data && <>
      <section className="programme-report-stats" aria-label="Official teaching hours"><Card className="programme-stat"><p>MBBS hours</p><strong>{hours(data.summary.mbbs_minutes)}</strong><span>Existing MBBS completion rules</span></Card><Card className="programme-stat"><p>Other programme hours</p><strong>{hours(data.summary.external_minutes)}</strong><span>Approved lecturer allocations</span></Card><Card className="programme-stat programme-stat-total"><p>Total teaching hours</p><strong>{hours(data.summary.held_minutes)}</strong><span>{data.from} to {data.to}</span></Card></section>
      <Card className="programme-section"><div className="programme-section-heading"><div><h2>Lecturer teaching hours</h2><p>Two-decimal display · totals are calculated in whole minutes.</p></div><span className="programme-muted">{data.total_lecturers} lecturers</span></div>
        <Table><thead><tr><th>Lecturer</th><th>Department</th>{data.programme_columns.map((code) => <th key={code}>{code} hours</th>)}<th>Total hours</th></tr></thead><tbody>{data.lecturers.map((person) => <tr key={person.id}><td><strong>{person.name}</strong></td><td>{person.department}</td>{data.programme_columns.map((code) => <td key={code}>{hours(person.programme_minutes[code] || 0)}</td>)}<td><strong>{hours(person.total_minutes)}</strong></td></tr>)}{!data.lecturers.length && <tr><td colSpan={3 + data.programme_columns.length}>No matching lecturers or teaching allocations.</td></tr>}</tbody><tfoot><tr><th colSpan={2}>Overall total</th>{data.programme_columns.map((code) => <td key={code}>{hours(data.programme_totals[code] || 0)}</td>)}<td><strong>{hours(data.summary.held_minutes)}</strong></td></tr></tfoot></Table>
        <Pager pagination={data.pagination} onPage={setPage} page={page} />
      </Card>
      <div className="programme-overview-grid"><Card className="programme-section"><div className="programme-section-heading"><div><h2>Monthly teaching hours</h2><p>Official teaching credits across programmes.</p></div></div><div className="programme-monthly-chart">{data.months.map((month) => <div key={month.month}><span>{month.month}</span><div className="programme-chart-track"><div style={{ width: `${month.held_minutes / maxMonth * 100}%` }} /></div><strong>{hours(month.held_minutes)} h</strong></div>)}</div></Card>
        <Card className="programme-section"><div className="programme-section-heading"><div><h2>Programme workflow</h2><p>Record counts for the selected period and programme.</p></div></div><dl className="programme-status-counts">{statuses.map((status) => <div key={status}><dt>{label(status)}</dt><dd>{data.status_counts[status] || 0}</dd></div>)}</dl></Card>
      </div>
    </>}
  </>
}
