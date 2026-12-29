import './Classes.css'
import { withPhase } from '../utils/moduleLabel.js'
import useClassStartClock from '../hooks/useClassStartClock'
import FilterPanel from '../components/ui/FilterPanel'
import Table from '../components/ui/Table'
import Pagination from '../components/ui/Pagination'
import usePagination from '../hooks/usePagination'
import EmptyState from '../components/ui/EmptyState'
import useClassFilters from '../hooks/useClassFilters'
import ActionIcon from '../components/ui/ActionIcon'
import FilterBar from '../components/ui/FilterBar'
import { LoadingPanel } from '../components/ui/Skeleton'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import AnimatedNumber from '../components/ui/AnimatedNumber'
import { useFeedbackState, confirmAction, confirmClassDeletion, confirmPostponement } from '../utils/feedback'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import api from '../api/axios'
import Layout from '../components/Layout'
import useAuth from '../hooks/useAuth'
import { timetableClassDate } from '../utils/publicClassSchedule'
import { canEditClass } from '../utils/classPermissions'
import { isClassLocked } from '../utils/classSchedule'
import ClassLockBadge from '../components/ClassLockBadge'

function TentativeTimetable() {
  const location = useLocation()
  const { user, hasRole } = useAuth()
  const isAdmin = hasRole('System Admin', 'Super Admin')
  const isChair = hasRole('Module Chair')
  const canPublishClasses = isAdmin || isChair
  const [classes, setClasses] = useState([])
  useClassStartClock(classes)
  const [loading, setLoading] = useState(true)
  const [, setError] = useFeedbackState('error')
  const [, setMessage] = useFeedbackState('success')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedIds, setSelectedIds] = useState([])
  const [publishing, setPublishing] = useState(false)
  const { dropdownFilters, matchesDropdowns, resetDropdowns } = useClassFilters(classes, statusFilter, setStatusFilter)

  const loadClasses = async () => {
    try {
      setLoading(true)
      setError('')

      const res = await api.get('/classes')

      const data = res.data?.data || []

      const tentativeClasses = data.filter((item) => {
        const status = String(item.status || '').toLowerCase()

        return (
          status === 'draft' ||
          status === 'tentative' ||
          status === 'scheduled' ||
          status === 'postponed'
        )
      })

      setClasses(tentativeClasses)
    } catch (err) {
      console.error(err)

      setError(
        err.response?.data?.message ||
        'Failed to load tentative timetable'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const refreshClasses = () => loadClasses()
    loadClasses()
    window.addEventListener('classes-updated', refreshClasses)
    return () => window.removeEventListener('classes-updated', refreshClasses)
  }, [])

  const formatTime = (time) => {
    if (!time) return '-'

    return String(time).substring(0, 5)
  }

  const getStatusStyle = (status) => {
    const value = String(status || '').toLowerCase()

    if (value === 'draft') {
      return 'bg-gray-100 text-gray-700'
    }

    if (value === 'tentative') {
      return 'bg-yellow-100 text-yellow-700'
    }

    if (value === 'postponed') {
      return 'bg-amber-100 text-amber-800'
    }

    return 'bg-gray-100 text-gray-700'
  }

  const getStatusText = (status) => {
    const value = String(status || '').toLowerCase()

    if (value === 'draft') {
      return 'Draft'
    }

    if (value === 'tentative') {
      return 'Tentative'
    }

    if (value === 'postponed') {
      return 'Postponed'
    }

    return status || '-'
  }

  const handlePublish = async (id) => {
    if (publishing) return
    if (!await confirmAction('It will appear on the public timetable.', { title: 'Publish class?', action: 'Publish', icon: 'publish' })) return

    setPublishing(true)
    try {
      setError('')
      setMessage('')

      await api.post(`/classes/${id}/publish`)
      window.dispatchEvent(new Event('classes-updated'))

      setMessage(
        'Class published successfully and added to the timetable.'
      )

      await loadClasses()
    } catch (err) {
      console.error(err)

      setError(
        err.response?.data?.message ||
        'Failed to publish class'
      )
    } finally {
      setPublishing(false)
    }
  }

  const handleDelete = async ({ id, topic }) => {
    if (!await confirmClassDeletion(topic)) return

    try {
      setError('')
      setMessage('')
      await api.delete(`/classes/${id}`)
      setMessage('Class deleted successfully.')
      await loadClasses()
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete class.')
    }
  }

  const canPublishAssignment = (item) => isAdmin || (isChair && user?.staff?.id
    && [item.batch_module?.chair_id, item.batch_module?.deputy_chair_id].some((id) => Number(id) === Number(user.staff.id))
    && item.batch_module?.status !== 'completed')
  const canPublishClass = (item) => !isClassLocked(item) && canPublishAssignment(item)

  const handlePostpone = async (id) => {
    if (!await confirmPostponement()) return

    try {
      setError('')
      setMessage('')
      await api.post(`/classes/${id}/postpone`)
      window.dispatchEvent(new Event('classes-updated'))
      setMessage('Class postponed.')
      await loadClasses()
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to postpone class.')
    }
  }

  const formatDate = (value) => {
    if (!value) return 'Date not set'
    const [year, month, day] = timetableClassDate(value).split('-').map(Number)
    if (!year || !month || !day) return 'Date not set'
    return new Date(year, month - 1, day).toLocaleDateString(undefined, {
      weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
    })
  }

  const filteredClasses = classes.filter((item) => {
    const status = String(item.status || 'draft').toLowerCase()
    const module = item.batch_module?.module
    const searchable = [
      item.topic,
      item.group_name,
      item.venue,
      module?.code,
      module?.name,
      module?.phase?.name,
      item.batch_module?.batch?.batch_number,
      item.activity_type?.name,
      ...(item.staff || []).map((staff) => [staff.title, staff.first_name, staff.last_name].filter(Boolean).join(' ')),
    ].filter(Boolean).join(' ').toLowerCase()
    return matchesDropdowns(item) && (statusFilter === 'all' || status === statusFilter) && searchable.includes(search.trim().toLowerCase())
  })
  const draftCount = classes.filter((item) => String(item.status).toLowerCase() === 'draft').length
  const readyCount = classes.filter((item) => ['scheduled', 'tentative'].includes(String(item.status).toLowerCase())).length
  const postponedCount = classes.filter((item) => String(item.status).toLowerCase() === 'postponed').length

  const pagination = usePagination(filteredClasses, JSON.stringify([search, ...dropdownFilters.map((filter) => filter.value)]))
  const publishableClasses = filteredClasses.filter(canPublishClass)
  const selected = publishableClasses.filter((item) => selectedIds.includes(item.id)).map((item) => item.id)
  const allSelected = publishableClasses.length > 0 && selected.length === publishableClasses.length
  const toggleAll = () => setSelectedIds(allSelected ? [] : publishableClasses.map((item) => item.id))
  const publishSelected = async () => {
    if (publishing || !selected.length) return
    if (!await confirmAction('They will appear on the public timetable.', { title: `Publish ${selected.length} selected classes?`, action: 'Publish', icon: 'publish' })) return
    setPublishing(true)
    try {
      const result = await api.post('/classes/bulk-publish', { class_ids: selected }, { timeout: 30000 })
      const ids = new Set(result.data.data.published_ids)
      setSelectedIds([])
      setClasses((current) => current.filter((item) => !ids.has(item.id)))
      window.dispatchEvent(new Event('classes-updated'))
    } catch (err) { setError(err.response?.data?.message || 'Could not publish selected classes.') }
    finally { setPublishing(false) }
  }
  return (
    <Layout>
      <div className="min-h-full bg-gray-50 p-4 sm:p-6">
        <div className="tentative-page mx-auto max-w-[1600px]">
          <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#7A0019]">Timetable management</p>
              <h1 className="mt-1 text-2xl font-bold text-gray-900 sm:text-3xl">Tentative Classes</h1>
            </div>
            <span className="inline-flex w-fit items-center rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 ring-1 ring-gray-200">
              {classes.length} awaiting publication
            </span>
          </header>

          
          

          <section aria-label="Tentative class summary" className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Card artwork className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="text-sm text-gray-500">Draft</p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-gray-900" value={draftCount} />
            </Card>
            <Card artwork className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="text-sm text-gray-500">Ready / scheduled</p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-blue-700" value={readyCount} />
            </Card>
            <Card artwork className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="text-sm text-gray-500">Postponed</p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-amber-700" value={postponedCount} />
            </Card>
          </section>

          <FilterPanel><FilterBar pageSize={pagination.controls.pageSize} onPageSizeChange={pagination.controls.onPageSizeChange} search={search} onSearchChange={setSearch} placeholder="Search topic, module, lecturer..." filters={dropdownFilters} onReset={() => { setSearch(''); resetDropdowns() }} /></FilterPanel>

          <Card as="section" className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            {canPublishClasses && !loading && publishableClasses.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-gray-50 px-5 py-3">
              <div className="flex flex-wrap items-center gap-4"><label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-gray-700"><input type="checkbox" checked={allSelected} ref={(node) => { if (node) node.indeterminate = selected.length > 0 && !allSelected }} onChange={toggleAll} disabled={publishing} className="h-4 w-4 accent-[#7A0019]" />Select all</label><span aria-live="polite" className="text-xs text-gray-500">{selected.length} selected</span>{selected.length > 0 && <Button size="compact" onClick={() => setSelectedIds([])} disabled={publishing}>Clear</Button>}</div>
              <Button variant="primary" onClick={publishSelected} disabled={publishing || selected.length === 0 || selected.length > 500}>{publishing ? 'Publishing…' : `Publish selected${selected.length ? ` (${selected.length})` : ''}`}</Button>
            </div>}
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 className="font-semibold text-gray-900">Classes awaiting publication</h2>
              </div>
              <Button as={Link} to="/published-classes">Published classes</Button>
            </div>
            {loading ? <LoadingPanel /> : filteredClasses.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <EmptyState description={<>{classes.length ? 'Try another search or status.' : 'New class drafts will appear here.'}</>}>{classes.length ? 'No classes match these filters' : 'No draft or tentative classes'}</EmptyState>
              </div>
            ) : (
              <div className="classes-results-view">
                <Table responsive={false} aria-label="Tentative classes" className="classes-fit-table w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Schedule</th>
                      <th className="px-4 py-3">Class</th>
                      <th className="px-4 py-3">Module / Batch</th>
                      <th className="px-4 py-3">Activity</th>
                      <th className="px-4 py-3">Lecturers</th>
                      <th className="px-4 py-3">Venue</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagination.paginated.map((classItem) => {
                      const status = String(classItem.status || 'draft').toLowerCase()
                      const module = classItem.batch_module?.module
                      const batchNumber = classItem.batch_module?.batch?.batch_number ?? '-'
                      const lecturers = classItem.staff || []
                      const lecturerNames = lecturers.map((person) => [person.title, person.first_name, person.last_name].filter(Boolean).join(' ')).join(', ') || 'Not assigned'
                      const actions = (
                        <div className="tentative-actions flex items-center gap-1">
                          <ClassLockBadge classItem={classItem} />
                          {canEditClass(user, classItem) && (status === 'draft'
                            ? <Button size="compact" as={Link} to={`/classes/${classItem.id}/edit`} state={{ backgroundLocation: location }} title="Edit class">Edit</Button>
                            : <ActionIcon action="edit" as={Link} to={`/classes/${classItem.id}/edit`} state={{ backgroundLocation: location }} title="Edit class" />)}
                          {canEditClass(user, classItem) && (status === 'draft'
                            ? <Button size="compact" variant="danger" type="button" onClick={() => handleDelete(classItem)} title="Delete draft class">Delete</Button>
                            : <ActionIcon action="delete" type="button" onClick={() => handleDelete(classItem)} title="Delete class" />)}
                          {canEditClass(user, classItem) && !['draft', 'conducted', 'cancelled', 'postponed'].includes(status) && <ActionIcon action="postpone" type="button" onClick={() => handlePostpone(classItem.id)} title="Postpone class" />}
                          {(canPublishClass(classItem) || (status === 'draft' && canPublishAssignment(classItem))) && status !== 'published' && <Button size="compact" type="button" onClick={() => handlePublish(classItem.id)} disabled={publishing || !canPublishClass(classItem)} title={canPublishClass(classItem) ? 'Publish class' : 'Update the draft date and time before publishing'} className="rounded-lg bg-[#7A0019] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#620015]">Publish</Button>}
                        </div>
                      )
                      return (
                        <tr key={classItem.id} className={selected.includes(classItem.id) ? 'bg-[#7A0019]/5' : 'hover:bg-gray-50/80'}>
                          <td>
                            {canPublishClasses && <input type="checkbox" aria-label={`Select ${classItem.topic || 'class'} for batch ${batchNumber}`} checked={selected.includes(classItem.id)} disabled={publishing || !canPublishClass(classItem)} onChange={() => setSelectedIds((current) => current.includes(classItem.id) ? current.filter((id) => id !== classItem.id) : [...current, classItem.id])} className="h-4 w-4 accent-[#7A0019]" />}
                            <p className="font-semibold text-slate-800">{formatDate(classItem.class_date)}</p>
                            <p className="mt-1 text-xs tabular-nums text-slate-500">{formatTime(classItem.start_time)} – {formatTime(classItem.end_time)}</p>
                          </td>
                          <td className="max-w-[240px] px-4 py-4">
                            <p className="classes-topic-title font-semibold text-slate-900" title={classItem.topic || 'Untitled class'}>{classItem.topic || 'Untitled class'}</p>
                            {classItem.group_name && <p className="mt-1 text-xs text-slate-500">{classItem.group_name}</p>}
                            <div className="classes-phone-details">
                              <p><strong>{withPhase(module?.code || 'No module', module)}</strong>{module?.name && <> · {module.name}</>}</p>
                              <p>Batch {classItem.batch_module?.batch?.batch_number ?? '—'}</p>
                              <p><span>Activity</span>{classItem.activity_type?.name || 'Not assigned'}</p>
                              <p><span>Lecturers</span>{lecturerNames}</p>
                              <p><span>Venue</span>{classItem.venue || 'Not assigned'}</p>
                              <div className="classes-phone-actions">{actions}</div>
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <p className="font-semibold text-slate-800">{withPhase(module?.code || '-', module)}</p>
                            <p className="mt-1 max-w-[180px] truncate text-xs text-slate-600">{module?.name || 'Module name unavailable'}</p>
                            <p className="mt-1 text-xs text-slate-400">Batch {classItem.batch_module?.batch?.batch_number ?? '-'}</p>
                          </td>
                          <td className="px-4 py-4 text-slate-700">{classItem.activity_type?.name || '-'}</td>
                          <td>{lecturerNames}</td>
                          <td className="px-5 py-4 text-gray-600">{classItem.venue || '-'}</td>
                          <td className="px-5 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${getStatusStyle(status)}`}>{getStatusText(status)}</span>{status === 'draft' && isClassLocked(classItem) && <p className="mt-1 text-xs text-amber-700">Start time passed</p>}</td>
                          <td className="[&>div]:justify-end">{actions}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </Table>
              
                <Pagination {...pagination.controls} />
              </div>
            )}
          </Card>
        </div>
      </div>
    </Layout>
  )
}

export default TentativeTimetable
