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

        <div className="max-w-[1600px] mx-auto">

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

              <div className="overflow-x-auto">

                <Table className="w-full min-w-[1100px]">

                  <thead>

                    <tr className="bg-gray-50 border-b border-gray-200">

                      <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Date
                      </th>

                      <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Time
                      </th>

                      <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Class
                      </th>

                      <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Module
                      </th>

                      <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Activity
                      </th>

                      <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Venue
                      </th>

                      <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Status
                      </th>

                      <th className="px-5 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Actions
                      </th>

                    </tr>

                  </thead>

                  <tbody className="divide-y divide-gray-100">

                    {pagination.paginated.map((c) => (

                      <tr
                        key={c.id}
                        className="hover:bg-gray-50 transition"
                      >

                        {/* DATE */}

                        <td className="px-5 py-4">

                          <div className="font-medium text-gray-900">
                            {formatDate(c.class_date)}
                          </div>

                        </td>

                        {/* TIME */}

                        <td className="px-5 py-4">

                          <div className="inline-flex items-center gap-2">

                            <svg
                              className="w-4 h-4 text-gray-400"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <circle
                                cx="12"
                                cy="12"
                                r="9"
                              />

                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M12 7v5l3 2"
                              />
                            </svg>

                            <span className="text-sm text-gray-700">
                              {formatTime(c.start_time)}
                              {' - '}
                              {formatTime(c.end_time)}
                            </span>

                          </div>

                        </td>

                        {/* CLASS */}

                        <td className="px-5 py-4">

                          <div className="max-w-[220px]">

                            <p className="font-semibold text-gray-900 truncate">
                              {c.topic || 'Untitled Class'}
                            </p>

                            {c.group_name && (

                              <p className="text-xs text-gray-500 mt-1">
                                Group: {c.group_name}
                              </p>

                            )}

                          </div>

                        </td>

                        {/* MODULE */}

                        <td className="px-5 py-4">

                          <div>

                            <span className="inline-flex px-2.5 py-1 rounded-lg bg-[#7A0019]/10 text-[#7A0019] text-xs font-bold">

                              {withPhase(getModule(c), c.batch_module?.module || c.module)}

                            </span>

                            {getModuleName(c) && (

                              <p className="text-xs text-gray-500 mt-1 max-w-[180px] truncate">
                                {getModuleName(c)}
                              </p>

                            )}

                          </div>

                        </td>

                        {/* ACTIVITY */}

                        <td className="px-5 py-4">

                          <span className="text-sm text-gray-700">
                            {getActivity(c)}
                          </span>

                        </td>

                        {/* VENUE */}

                        <td className="px-5 py-4">

                          <div className="flex items-center gap-2">

                            <svg
                              className="w-4 h-4 text-gray-400 shrink-0"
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

                            <span className="text-sm text-gray-700 max-w-[160px] truncate">
                              {c.venue || 'Not assigned'}
                            </span>

                          </div>

                        </td>

                        {/* STATUS */}

                        <td className="px-5 py-4">

                          <span className="inline-flex w-max shrink-0 items-center whitespace-nowrap px-2.5 py-1 rounded-full bg-green-50 text-green-700 text-xs font-semibold">

                            <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-green-500 mr-2" />

                            Published

                          </span>

                        </td>

                        {/* ACTIONS */}

                        <td className="px-5 py-4">

                          <div className="flex items-center justify-end gap-2">
                            <ClassLockBadge classItem={c} />

                            {/* EDIT */}

                            {canEditClass(user, c) && (
                              <Button as={Link}
                                to={`/classes/${c.id}/edit`}
                                state={{ backgroundLocation: location }}
                                title="Edit class"
                                aria-label="Edit class"
                                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-[#7A0019] hover:border-[#7A0019] hover:bg-[#7A0019]/5 transition"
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
                                  d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"
                                />
                              </svg>

                              </Button>
                            )}

                            {/* RESCHEDULE */}

                            {canManageClass(c) && (
                              <Button as={Link}
                                to={`/classes/${c.id}/schedule`}
                                state={{ backgroundLocation: location }}
                                title="Reschedule class"
                                aria-label="Reschedule class"
                                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50 transition"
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
                                  d="M8 7V3m8 4V3m-9 4h10a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V9a2 2 0 012-2z"
                                />

                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth="2"
                                  d="M16 16l2 2 4-4"
                                />
                              </svg>

                              </Button>
                            )}

                            {canEditClass(user, c) && (
                              <Button
                                type="button"
                                title="Postpone class"
                                aria-label="Postpone class"
                                onClick={() => handlePostpone(c)}
                                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-amber-700 hover:border-amber-300 hover:bg-amber-50 transition"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>
                              </Button>
                            )}

                            {/* DELETE */}

                            {canEditClass(user, c) && <Button
                              type="button"
                              title="Delete class"
                              onClick={() => { setDeleteError(''); setDeleteClass(c) }}
                              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-red-600 hover:border-red-300 hover:bg-red-50 transition"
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
                                  d="M6 7h12M10 11v6m4-6v6M9 7V4h6v3m-8 0l1 13h8l1-13"
                                />
                              </svg>

                            </Button>}

                          </div>

                        </td>

                      </tr>

                    ))}

                  </tbody>

                </Table>

              
            <Pagination {...pagination.controls} /></div>

            )}

          </Card>

        </div>

      </div>

      {deleteClass && <DeleteClassDialog classItem={deleteClass} onCancel={() => setDeleteClass(null)} onConfirm={handleDelete} busy={deleting} error={deleteError} />}

    </Layout>
  )
}

export default PublishedClasses

