import './Classes.css'
import ActionIcon from '../components/ui/ActionIcon'
import { withPhase } from '../utils/moduleLabel.js'
import useClassStartClock from '../hooks/useClassStartClock'
import FilterPanel from '../components/ui/FilterPanel'
import Table from '../components/ui/Table'
import Pagination from '../components/ui/Pagination'
import usePagination from '../hooks/usePagination'
import EmptyState from '../components/ui/EmptyState'
import FilterBar from '../components/ui/FilterBar'
import useClassFilters from '../hooks/useClassFilters'
import { PageSkeleton } from '../components/ui/Skeleton'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import AnimatedNumber from '../components/ui/AnimatedNumber'
import { useFeedbackState, confirmPostponement } from '../utils/feedback'

import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import api from '../api/axios'
import Layout from '../components/Layout'
import useAuth from '../hooks/useAuth'
import { canEditClass } from '../utils/classPermissions'
import { isClassLocked } from '../utils/classSchedule'
import ClassLockBadge from '../components/ClassLockBadge'
import DeleteClassDialog from '../components/DeleteClassDialog'
import { timetableClassDate } from '../utils/publicClassSchedule'

function PublishedClasses() {
  const location = useLocation()
  const { user, hasRole } = useAuth()
  const isAdmin = hasRole('System Admin', 'Super Admin')
  const [classes, setClasses] = useState([])
  useClassStartClock(classes)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const { dropdownFilters, matchesDropdowns, resetDropdowns } = useClassFilters(classes, statusFilter, setStatusFilter)
  const filteredClasses = classes.filter((item) => matchesDropdowns(item) && [item.topic, item.venue, item.batch_module?.module?.name, item.batch_module?.module?.code, item.batch_module?.module?.phase?.name, ...(item.staff || []).map((person) => [person.first_name, person.last_name].join(' '))].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const [loading, setLoading] = useState(true)
  const [, setError] = useFeedbackState('error')
  const [deleteClass, setDeleteClass] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)

  // --------------------------------------------------
  // LOAD PUBLISHED CLASSES
  // --------------------------------------------------
  const loadClasses = async () => {
    try {
      setLoading(true)
      setError('')

      const res = await api.get('/classes')

      const data = res.data?.data || []

      // ONLY PUBLISHED CLASSES
      const publishedClasses = data.filter(
        (item) =>
          String(item.status || '').toLowerCase() === 'published'
      )

      setClasses(publishedClasses)
    } catch (err) {
      console.error('Failed to load published classes:', err)

      setError(
        err.response?.data?.message ||
        'Failed to load published classes'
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

  // --------------------------------------------------
  // FORMAT DATE
  // --------------------------------------------------
  const formatDate = (date) => {
    if (!date) return '-'

    const value = timetableClassDate(date)

    const parts = value.split('-')

    if (parts.length !== 3) {
      return date
    }

    const year = Number(parts[0])
    const month = Number(parts[1])
    const day = Number(parts[2])

    const dateObject = new Date(
      year,
      month - 1,
      day
    )

    return dateObject.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  }

  // --------------------------------------------------
  // FORMAT TIME
  // --------------------------------------------------
  const formatTime = (time) => {
    if (!time) return '-'

    return String(time).substring(0, 5)
  }

  // --------------------------------------------------
  // DELETE CLASS
  // --------------------------------------------------
  const handleDelete = async () => {
    if (!deleteClass || deleting) return

    try {
      setDeleting(true)
      setDeleteError('')

      await api.delete(`/classes/${deleteClass.id}`)

      setClasses((previous) =>
        previous.filter(
          (item) => item.id !== deleteClass.id
        )
      )

      setDeleteClass(null)
    } catch (err) {
      console.error('Delete error:', err)

      setDeleteError(
        err.response?.data?.message ||
        'Failed to delete class'
      )
    } finally {
      setDeleting(false)
    }
  }

  const handlePostpone = async (classItem) => {
    if (!await confirmPostponement(classItem.topic)) return

    try {
      await api.post(`/classes/${classItem.id}/postpone`)
      setClasses((previous) => previous.filter((item) => item.id !== classItem.id))
      window.dispatchEvent(new Event('classes-updated'))
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to postpone class')
    }
  }

  const canManageClass = (item) => isAdmin && !isClassLocked(item)

  // --------------------------------------------------
  // GET MODULE
  // --------------------------------------------------
  const getModule = (item) => {
    return (
      item.batch_module?.module?.code ||
      item.module?.code ||
      item.module_code ||
      '-'
    )
  }

  const getModuleName = (item) => {
    return (
      item.batch_module?.module?.name ||
      item.module?.name ||
      ''
    )
  }

  // --------------------------------------------------
  // GET ACTIVITY
  // --------------------------------------------------
  const getActivity = (item) => {
    return (
      item.activity_type?.name ||
      item.activity_type?.title ||
      item.activity_type?.code ||
      '-'
    )
  }

  // --------------------------------------------------
  // LOADING
  // --------------------------------------------------
  const pagination = usePagination(filteredClasses, JSON.stringify([search, ...dropdownFilters.map((filter) => filter.value)]))
  if (loading) { return <Layout><PageSkeleton /></Layout> }

  return (
    <Layout>

      <div className="min-h-screen bg-gray-50 p-4 sm:p-6">

        <div className="max-w-[1600px] mx-auto published-page">

          {/* ========================================= */}
          {/* HEADER */}
          {/* ========================================= */}

          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 mb-8">

            <div>

              <div className="flex items-center gap-3">

                <div className="w-11 h-11 rounded-xl bg-[#7A0019] flex items-center justify-center">

                  <svg
                    className="w-6 h-6 text-white"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>

                </div>

                <div>

                  <h1 tabIndex={-1} data-published-classes-title className="text-2xl sm:text-3xl font-bold text-gray-900">
                    Published Classes
                  </h1>

                  <p className="text-sm text-gray-500 mt-1">
                    Manage scheduled and published timetable classes
                  </p>

                </div>

              </div>

            </div>

            <Button
              onClick={loadClasses}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 shadow-sm transition"
            >

              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 4v5h5M20 20v-5h-5M5.64 9A7 7 0 0117.9 6.1L20 9m-16 6l2.1 2.9A7 7 0 0018.36 15"
                />
              </svg>

              Refresh

            </Button>

          </div>

          {/* ========================================= */}
          {/* ERROR */}
          {/* ========================================= */}

          

          {/* ========================================= */}
          {/* SUMMARY CARDS */}
          {/* ========================================= */}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">

            <Card artwork className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">

              <div className="flex items-center justify-between">

                <div>

                  <p className="text-sm text-gray-500">
                    Published Classes
                  </p>

                  <AnimatedNumber className="text-3xl font-bold text-gray-900 mt-1" value={classes.length} />

                </div>

                <div className="w-11 h-11 rounded-xl bg-green-50 flex items-center justify-center">

                  <svg
                    className="w-6 h-6 text-green-600"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>

                </div>

              </div>

            </Card>

            <Card artwork className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">

              <div className="flex items-center justify-between">

                <div>

                  <p className="text-sm text-gray-500">
                    Scheduled
                  </p>

                  <AnimatedNumber className="text-3xl font-bold text-gray-900 mt-1" value={classes.filter(
                      (item) => item.class_date
                    ).length} />

                </div>

                <div className="w-11 h-11 rounded-xl bg-blue-50 flex items-center justify-center">

                  <svg
                    className="w-6 h-6 text-blue-600"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M8 7V3m8 4V3m-9 4h10a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V9a2 2 0 012-2z"
                    />
                  </svg>

                </div>

              </div>

            </Card>

            <Card artwork className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">

              <div className="flex items-center justify-between">

                <div>

                  <p className="text-sm text-gray-500">
                    With Venue
                  </p>

                  <AnimatedNumber className="text-3xl font-bold text-gray-900 mt-1" value={classes.filter(
                      (item) => item.venue
                    ).length} />

                </div>

                <div className="w-11 h-11 rounded-xl bg-purple-50 flex items-center justify-center">

                  <svg
                    className="w-6 h-6 text-purple-600"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M17.657 16.657L13.414 21l-4.243-4.343a8 8 0 1111.314 0z"
                    />
                    <circle
                      cx="12"
                      cy="11"
                      r="3"
                    />
                  </svg>

                </div>

              </div>

            </Card>

          </div>

          {/* ========================================= */}
          {/* TABLE */}
          {/* ========================================= */}

          <FilterPanel><FilterBar pageSize={pagination.controls.pageSize} onPageSizeChange={pagination.controls.onPageSizeChange} search={search} onSearchChange={setSearch} filters={dropdownFilters} onReset={() => { setSearch(''); resetDropdowns() }} placeholder="Search topic, module, lecturer..." /></FilterPanel>
          <Card className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">

            {/* TABLE HEADER */}

            <div className="px-5 py-4 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">

              <div>

                <h2 className="font-semibold text-gray-900">
                  Published timetable
                </h2>

                <p className="text-xs text-gray-500 mt-1">
                  Edit, reschedule or remove published classes
                </p>

              </div>

              <span className="inline-flex shrink-0 items-center w-fit whitespace-nowrap px-3 py-1 rounded-full bg-green-50 text-green-700 text-xs font-semibold">

                <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-green-500 mr-2" />

                Published

              </span>

            </div>

            {/* EMPTY */}

            {filteredClasses.length === 0 ? (

              <div className="py-16 text-center">

                <EmptyState description={<>There are currently no published classes.</>}>No published classes</EmptyState>

              </div>

            ) : (

              <div className="classes-results-view">
                <Table responsive={false} aria-label="Published classes" className="classes-fit-table w-full text-left text-sm">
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
                      const module = classItem.batch_module?.module || classItem.module
                      const moduleLabel = withPhase(getModule(classItem), module)
                      const moduleName = getModuleName(classItem)
                      const batchNumber = classItem.batch_module?.batch?.batch_number ?? '-'
                      const lecturers = classItem.staff || []
                      const lecturerNames = lecturers.map((person) => [person.title, person.first_name, person.last_name].filter(Boolean).join(' ')).join(', ') || 'Not assigned'
                      const actions = (
                        <div className="classes-action-buttons">
                          <ClassLockBadge classItem={classItem} />
                          {canEditClass(user, classItem) && <ActionIcon action="edit" as={Link} to={`/classes/${classItem.id}/edit`} state={{ backgroundLocation: location }} title="Edit class" />}
                          {canManageClass(classItem) && <ActionIcon action="schedule" as={Link} to={`/classes/${classItem.id}/schedule`} state={{ backgroundLocation: location }} title="Reschedule class" />}
                          {canEditClass(user, classItem) && <>
                            <ActionIcon action="postpone" type="button" onClick={() => handlePostpone(classItem)} title="Postpone class" />
                            <ActionIcon action="delete" type="button" onClick={() => { setDeleteError(''); setDeleteClass(classItem) }} title="Delete class" />
                          </>}
                        </div>
                      )
                      return (
                        <tr key={classItem.id} className="hover:bg-slate-50">
                          <td>
                            <p className="font-semibold text-slate-800">{formatDate(classItem.class_date)}</p>
                            <p className="mt-1 text-xs tabular-nums text-slate-500">{formatTime(classItem.start_time)} – {formatTime(classItem.end_time)}</p>
                          </td>
                          <td className="max-w-[240px] px-4 py-4">
                            <p className="classes-topic-title font-semibold text-slate-900" title={classItem.topic || 'Untitled class'}>{classItem.topic || 'Untitled class'}</p>
                            {classItem.group_name && <p className="mt-1 text-xs text-slate-500">{classItem.group_name}</p>}
                            <div className="classes-phone-details">
                              <p><strong>{moduleLabel}</strong>{moduleName && <> · {moduleName}</>}</p>
                              <p>Batch {batchNumber}</p>
                              <p><span>Activity</span>{getActivity(classItem)}</p>
                              <p><span>Lecturers</span>{lecturerNames}</p>
                              <p><span>Venue</span>{classItem.venue || 'Not assigned'}</p>
                              <div className="classes-phone-actions">{actions}</div>
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <p className="font-semibold text-slate-800">{moduleLabel}</p>
                            <p className="mt-1 max-w-[180px] truncate text-xs text-slate-600">{moduleName || 'Module name unavailable'}</p>
                            <p className="mt-1 text-xs text-slate-400">Batch {batchNumber}</p>
                          </td>
                          <td className="px-4 py-4 text-slate-700">{getActivity(classItem)}</td>
                          <td>{lecturerNames}</td>
                          <td className="px-5 py-4 text-gray-600">{classItem.venue || '-'}</td>
                          <td><span className="inline-flex rounded-full bg-green-50 font-semibold text-green-700">Published</span></td>
                          <td>{actions}</td>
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

      {deleteClass && <DeleteClassDialog classItem={deleteClass} onCancel={() => setDeleteClass(null)} onConfirm={handleDelete} busy={deleting} error={deleteError} />}

    </Layout>
  )
}

export default PublishedClasses

