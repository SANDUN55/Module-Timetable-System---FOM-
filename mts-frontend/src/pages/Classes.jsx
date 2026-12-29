import { withPhase } from '../utils/moduleLabel.js'
import useClassStartClock from '../hooks/useClassStartClock'
import FilterPanel from '../components/ui/FilterPanel'
import Table from '../components/ui/Table'
import Pagination from '../components/ui/Pagination'
import usePagination from '../hooks/usePagination'
import EmptyState from '../components/ui/EmptyState'
import Card from '../components/ui/Card'
import useClassFilters from '../hooks/useClassFilters'
import ActionIcon from '../components/ui/ActionIcon'
import FilterBar from '../components/ui/FilterBar'
import { LoadingPanel } from '../components/ui/Skeleton'
import Button from '../components/ui/Button'
import AnimatedNumber from '../components/ui/AnimatedNumber'
import { useFeedbackState, confirmAction, confirmClassDeletion, confirmPostponement } from '../utils/feedback'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import api from '../api/axios'
import Layout from '../components/Layout'
import useAuth from '../hooks/useAuth'
import { canEditClass } from '../utils/classPermissions'
import { isClassLocked } from '../utils/classSchedule'
import { timetableClassDate } from '../utils/publicClassSchedule'
import ClassLockBadge from '../components/ClassLockBadge'
import './Classes.css'

function Classes() {
  const location = useLocation()
  const { user, hasRole } = useAuth()
  const isTimetableManager = hasRole('Timetable Manager')
  const isAdmin = hasRole('System Admin', 'Super Admin')
  const canCreateClass = isTimetableManager || isAdmin
  const [classes, setClasses] = useState([])
  useClassStartClock(classes)
  const [loading, setLoading] = useState(true)
  const [, setError] = useFeedbackState('error')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const { dropdownFilters, matchesDropdowns, resetDropdowns } = useClassFilters(classes, statusFilter, setStatusFilter)

  const loadClasses = async () => {
    try {
      setLoading(true)
      setError('')

      const res = await api.get('/classes')

      setClasses(res.data?.data || [])
    } catch (err) {
      console.error(err)

      setError(
        err.response?.data?.message ||
        'Failed to load classes'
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

  const formatDate = (value) => {
    if (!value) return 'Date not set'
    const [year, month, day] = timetableClassDate(value).split('-').map(Number)
    if (!year || !month || !day) return 'Date not set'
    return `${year}/${month}/${day}`
  }

  const getStatusLabel = (status) => {
    const value = String(status || 'draft').toLowerCase()
    return value === 'scheduled' ? 'Tentative' : value.charAt(0).toUpperCase() + value.slice(1)
  }

  const getStatusClass = (status) => {
    switch (String(status || '').toLowerCase()) {
      case 'published':
        return 'bg-emerald-50 text-emerald-700 ring-emerald-200'
      case 'scheduled':
      case 'tentative':
        return 'bg-amber-50 text-amber-800 ring-amber-200'
      case 'draft':
        return 'bg-slate-100 text-slate-700 ring-slate-200'
      case 'postponed':
        return 'bg-orange-50 text-orange-800 ring-orange-200'
      case 'cancelled':
        return 'bg-red-50 text-red-700 ring-red-200'
      default:
        return 'bg-sky-50 text-sky-700 ring-sky-200'
    }
  }

  const filteredClasses = classes.filter((classItem) => {
    const status = String(classItem.status || 'draft').toLowerCase()
    const module = classItem.batch_module?.module
    const staffNames = (classItem.staff || []).map((staff) =>
      [staff.title, staff.first_name, staff.last_name].filter(Boolean).join(' ')
    ).join(' ')
    const searchable = [
      classItem.topic,
      classItem.group_name,
      classItem.venue,
      classItem.activity_type?.name,
      module?.code,
      module?.name,
      module?.phase?.name,
      classItem.batch_module?.batch?.batch_number,
      staffNames,
    ].filter(Boolean).join(' ').toLowerCase()

    return matchesDropdowns(classItem) && (statusFilter === 'all' || status === statusFilter) && searchable.includes(search.trim().toLowerCase())
  })

  const publishedCount = classes.filter((classItem) => String(classItem.status).toLowerCase() === 'published').length
  const pendingCount = classes.filter((classItem) => ['draft', 'scheduled'].includes(String(classItem.status).toLowerCase())).length

  const handleDelete = async ({ id, topic }) => {
    if (!await confirmClassDeletion(topic)) return

    try {
      await api.delete(`/classes/${id}`)

      await loadClasses()
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Failed to delete class'
      )
    }
  }

  const handlePostpone = async (id) => {
    if (!await confirmPostponement()) return
    try {
      await api.post(`/classes/${id}/postpone`)
      await loadClasses()
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to postpone class')
    }
  }

  const canManageClass = (item) => isAdmin && !isClassLocked(item)
  const changeClassStatus = async (classItem, action) => {
    const accepted = action === 'cancel'
      ? await confirmAction('Its laboratory reservation will be released.', { title: 'Cancel class?', action: 'Cancel class', cancelLabel: 'Go back', icon: 'close' })
      : await confirmAction('Its laboratory must still be available.', { title: 'Restore as draft?', action: 'Restore', icon: 'restore' })
    if (!accepted) return
    try {
      await api.post(`/classes/${classItem.id}/${action}`)
      await loadClasses()
      window.dispatchEvent(new Event('classes-updated'))
    } catch (error) {
      setError(Object.values(error.response?.data?.errors || {}).flat().join(' ') || error.response?.data?.message || 'Could not change class status.')
    }
  }

  const renderActions = (classItem) => {
    const status = String(classItem.status || 'draft').toLowerCase()
    const canManage = canManageClass(classItem)
    return (
                            <div className="classes-action-buttons">
                              <ClassLockBadge classItem={classItem} />
                              {canEditClass(user, classItem) && (
                                <ActionIcon action="edit" as={Link}
                                  to={`/classes/${classItem.id}/edit`}
                                  state={{ backgroundLocation: location }}
                                  title="Edit class"
                                 />
                              )}
                              {canEditClass(user, classItem) && !['conducted', 'cancelled'].includes(status) && (
                                <ActionIcon action="delete" type="button" onClick={() => handleDelete(classItem)} title="Delete class" />
                              )}
                              {canEditClass(user, classItem) && !['conducted', 'cancelled', 'postponed'].includes(status) && (
                                <ActionIcon action="postpone" type="button" onClick={() => handlePostpone(classItem.id)} title="Postpone class" />
                              )}
                              {canManage && !['conducted', 'cancelled'].includes(status) && <ActionIcon action="cancel" type="button" onClick={() => changeClassStatus(classItem, 'cancel')} title="Cancel class" />}
                              {canManage && ['cancelled', 'postponed'].includes(status) && <ActionIcon action="restore" type="button" onClick={() => changeClassStatus(classItem, 'restore')} title="Restore class" />}
                              {!canManage && !canEditClass(user, classItem) && !isClassLocked(classItem) && <span className="px-2.5 py-1.5 text-xs text-slate-300">—</span>}
                            </div>
    )
  }

  const pagination = usePagination(filteredClasses, JSON.stringify([search, ...dropdownFilters.map((filter) => filter.value)]))
  return (
    <Layout>
      <div className="min-h-full bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1600px]">
          <header className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7A0019]">Teaching schedule</p>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-bold text-slate-900">Classes</h1>
                <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">{classes.length} total</span>
              </div>
            </div>
            {canCreateClass && (
              <Button as={Link}
                to="/classes/create"
                state={{ backgroundLocation: location }}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#7A0019] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#620015] focus:outline-none focus:ring-2 focus:ring-[#7A0019]/30"
              >
                <span aria-hidden="true" className="text-lg leading-none">+</span>
                Create class
              </Button>
            )}
          </header>

          <section aria-label="Class summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card artwork className="px-4 py-4 sm:px-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">All classes</p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-slate-900" value={classes.length} />
            </Card>
            <Card artwork className="px-4 py-4 sm:px-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Draft or tentative</p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-amber-700" value={pendingCount} />
            </Card>
            <Card artwork className="px-4 py-4 sm:px-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Published</p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-emerald-700" value={publishedCount} />
            </Card>
          </section>

          

          <FilterPanel><FilterBar pageSize={pagination.controls.pageSize} onPageSizeChange={pagination.controls.onPageSizeChange} search={search} onSearchChange={setSearch} placeholder="Search topic, module, lecturer..." filters={dropdownFilters} onReset={() => { setSearch(''); resetDropdowns() }} /></FilterPanel>

          <div className="ui-card overflow-hidden"><div className="border-b border-slate-200 px-5 py-4"><h2 className="font-semibold text-slate-900">Class timetable</h2><p className="mt-1 text-xs text-slate-500">Manage class sessions and timetable status.</p></div>
            {loading ? <LoadingPanel /> : filteredClasses.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <EmptyState description={<>{classes.length ? 'Try a different search or status.' : 'Classes assigned to your account will appear here.'}</>}>{classes.length ? 'No classes match these filters' : 'No classes found'}</EmptyState>
              </div>
            ) : (
              <div className="classes-results-view">
                <div className="classes-table-wrap">
                <Table responsive={false} aria-label="Class timetable" className="classes-fit-table w-full text-left text-sm">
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
                      const module = classItem.batch_module?.module
                      const lecturers = classItem.staff || []
                      const status = String(classItem.status || 'draft').toLowerCase()
                      return (
                        <tr key={classItem.id} className="align-top transition hover:bg-slate-50/80">
                          <td className="whitespace-nowrap px-4 py-4">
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
                              <p><span>Lecturers</span>{lecturers.length ? lecturers.map((lecturer) => [lecturer.title, lecturer.first_name, lecturer.last_name].filter(Boolean).join(' ')).join(', ') : 'Not assigned'}</p>
                              <p><span>Venue</span>{classItem.venue || 'Not assigned'}</p>
                              <div className="classes-phone-actions" aria-label="Class actions">{renderActions(classItem)}</div>
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <p className="font-semibold text-slate-800">{withPhase(module?.code || '-', module)}</p>
                            <p className="mt-1 max-w-[180px] truncate text-xs text-slate-600">{module?.name || 'Module name unavailable'}</p>
                            <p className="mt-1 text-xs text-slate-400">Batch {classItem.batch_module?.batch?.batch_number ?? '-'}</p>
                          </td>
                          <td className="px-4 py-4 text-slate-700">{classItem.activity_type?.name || '-'}</td>
                          <td className="max-w-[220px] px-4 py-4">
                            {lecturers.length ? (
                              <ul className="space-y-1.5">
                                {lecturers.map((lecturer) => (
                                  <li key={lecturer.id} className="text-slate-700">
                                    <span className="block truncate">{[lecturer.title, lecturer.first_name, lecturer.last_name].filter(Boolean).join(' ')}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : <span className="text-slate-400">Not assigned</span>}
                          </td>
                          <td className="px-4 py-4 text-slate-600">{classItem.venue || '-'}</td>
                          <td className="px-4 py-4">
                            <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${getStatusClass(status)}`}>
                              {getStatusLabel(status)}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            {renderActions(classItem)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </Table>
                </div>
              
            <Pagination {...pagination.controls} /></div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  )
}

export default Classes
