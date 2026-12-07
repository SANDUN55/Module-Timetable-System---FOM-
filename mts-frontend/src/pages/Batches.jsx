import { paginateItems, pageNumbers } from '../utils/pagination'
import { EditIcon, DeleteIcon, PlusIcon, RefreshIcon, AlertIcon, WarningIcon } from '../components/icons/ManagementIcons'
import Select from '../components/ui/Select'
import FilterPanel from '../components/ui/FilterPanel'
import Table from '../components/ui/Table'
import EmptyState from '../components/ui/EmptyState'
import useListFilters from '../hooks/useListFilters'
import FilterBar from '../components/ui/FilterBar'
import { LoadingPanel } from '../components/ui/Skeleton'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import AnimatedNumber from '../components/ui/AnimatedNumber'
import { useFeedbackState } from '../utils/feedback'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import Layout from '../components/Layout'
import useAuth from '../hooks/useAuth'

/* =========================================================
   Icons
========================================================= */






const GraduationIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M22 10 12 5 2 10l10 5 10-5Z" />
    <path d="M6 12v5c3 2 9 2 12 0v-5" />
    <path d="M22 10v6" />
  </svg>
)

const CheckIcon = ({ size = 19 }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12 2.5 2.5L16 9" />
  </svg>
)

const CalendarIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect width="18" height="18" x="3" y="4" rx="2" />
    <path d="M16 2v4" />
    <path d="M8 2v4" />
    <path d="M3 10h18" />
  </svg>
)





const UpgradeIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 16V8" />
    <path d="m9 11 3-3 3 3" />
  </svg>
)

const LockIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="17"
    height="17"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect width="14" height="11" x="5" y="10" rx="2" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </svg>
)





const InfoIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 16v-4" />
    <path d="M12 8h.01" />
  </svg>
)

/* =========================================================
   Batches
========================================================= */

function Batches() {
  const { hasAnyRoleId } = useAuth()
  const [batches, setBatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [, setError] = useFeedbackState('error')
  const [, setMessage] = useFeedbackState('success')
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const { listFilters, matchesList, resetListFilters } = useListFilters(batches, 'batches', () => setCurrentPage(1))

  /* =======================================================
     Pagination
  ======================================================= */

  const [itemsPerPage, setItemsPerPage] = useState(10)


  /* =======================================================
     Confirmation modal
  ======================================================= */

  const [confirmModal, setConfirmModal] = useState({
    open: false,
    type: '',
    id: null,
    title: '',
    message: '',
  })

  const [actionLoading, setActionLoading] = useState(false)

  /* =======================================================
     Edit modal
  ======================================================= */

  const [editModal, setEditModal] = useState({
    open: false,
    batch: null,
  })

  const [editForm, setEditForm] = useState({
    code: '',
    batch_number: '',
    academic_year: '',
    current_year: 1,
    is_active: true,
  })

  const [editLoading, setEditLoading] = useState(false)
  const [, setEditError] = useFeedbackState('error')

  /* =======================================================
     Load batches
  ======================================================= */

  const loadData = () => {
    setLoading(true)
    setError('')

    api.get('/batches')
      .then((res) => {
        const data = res.data.data || []

        const sortedData = [...data].sort((a, b) => {
          const batchNumberA = Number(a.batch_number || 0)
          const batchNumberB = Number(b.batch_number || 0)

          if (batchNumberB !== batchNumberA) {
            return batchNumberB - batchNumberA
          }

          return Number(b.id || 0) - Number(a.id || 0)
        })

        setBatches(sortedData)
      })
      .catch((err) => {
        setError(
          err.response?.data?.message ||
          'Failed to load batches'
        )
      })
      .finally(() => {
        setLoading(false)
      })
  }

  useEffect(() => {
    loadData()
  }, [])

  /* =======================================================
     Success message
  ======================================================= */

  const showMessage = (text) => {
    setMessage(text)

    setTimeout(() => {
      setMessage('')
    }, 3500)
  }

  /* =======================================================
     EDIT MODAL
  ======================================================= */

  const openEditModal = (batch) => {
    if (batch.is_completed) {
      return
    }

    setEditError('')

    setEditForm({
      code: batch.code || '',
      batch_number: batch.batch_number ?? '',
      academic_year: batch.academic_year || '',
      current_year: batch.current_year || 1,
      is_active: Boolean(batch.is_active),
    })

    setEditModal({
      open: true,
      batch,
    })
  }

  const closeEditModal = () => {
    if (editLoading) {
      return
    }

    setEditModal({
      open: false,
      batch: null,
    })

    setEditError('')
  }

  /* =======================================================
     Edit form change
  ======================================================= */

  const handleEditChange = (e) => {
    const {
      name,
      value,
      type,
      checked,
    } = e.target

    /* Academic year automatic formatting */

    if (name === 'academic_year') {
      const numbersOnly = value
        .replace(/\D/g, '')
        .slice(0, 8)

      let formattedValue = numbersOnly

      if (numbersOnly.length > 4) {
        formattedValue =
          numbersOnly.slice(0, 4) +
          '/' +
          numbersOnly.slice(4)
      }

      setEditForm((prev) => ({
        ...prev,
        academic_year: formattedValue,
      }))

      return
    }

    setEditForm((prev) => ({
      ...prev,
      [name]:
        type === 'checkbox'
          ? checked
          : value,
    }))
  }

  /* =======================================================
     Submit edit
  ======================================================= */

  const handleEditSubmit = async (e) => {
    e.preventDefault()

    setEditError('')

    if (!editForm.batch_number) {
      setEditError(
        'Please enter a batch number.'
      )
      return
    }

    if (!editForm.code.trim()) {
      setEditError(
        'Please enter a batch code.'
      )
      return
    }

    if (!editForm.academic_year.trim()) {
      setEditError(
        'Please enter the academic year.'
      )
      return
    }

    const academicYearPattern =
      /^\d{4}\/\d{4}$/

    if (
      !academicYearPattern.test(
        editForm.academic_year
      )
    ) {
      setEditError(
        'Academic year must be in the format 0000/0000.'
      )
      return
    }

    if (!editModal.batch) {
      return
    }

    setEditLoading(true)

    try {
      const payload = {
        code: editForm.code
          .trim()
          .toUpperCase(),

        batch_number: Number(
          editForm.batch_number
        ),

        academic_year:
          editForm.academic_year.trim(),

        current_year: Number(
          editForm.current_year
        ),

        is_active:
          Boolean(editForm.is_active),
      }

      const res = await api.put(
        `/batches/${editModal.batch.id}`,
        payload
      )

      const updatedBatch =
        res.data.data

      /*
       * Update the batch directly in the
       * current list without going to another page.
       */

      setBatches((prev) => {
        const updated = prev.map(
          (batch) =>
            batch.id === editModal.batch.id
              ? updatedBatch
              : batch
        )

        return updated.sort((a, b) => {
          const numberA = Number(
            a.batch_number || 0
          )

          const numberB = Number(
            b.batch_number || 0
          )

          if (numberB !== numberA) {
            return numberB - numberA
          }

          return (
            Number(b.id || 0) -
            Number(a.id || 0)
          )
        })
      })

      closeEditModal()

      showMessage(
        res.data.message ||
        'Batch updated successfully.'
      )
    } catch (err) {
      const validationErrors =
        err.response?.data?.errors

      let validationMessage = ''

      if (validationErrors) {
        const firstKey =
          Object.keys(validationErrors)[0]

        if (firstKey) {
          validationMessage =
            validationErrors[firstKey]?.[0] || ''
        }
      }

      setEditError(
        err.response?.data?.message ||
        validationMessage ||
        'Failed to update batch.'
      )
    } finally {
      setEditLoading(false)
    }
  }

  /* =======================================================
     Open confirmation modal
  ======================================================= */

  const openConfirmation = (type, id) => {
    if (type === 'upgrade') {
      setConfirmModal({
        open: true,
        type: 'upgrade',
        id,
        title: 'Upgrade Batch',
        message:
          'Are you sure you want to upgrade this batch to the next academic year?',
      })
    }

    if (type === 'complete') {
      setConfirmModal({
        open: true,
        type: 'complete',
        id,
        title: 'Complete Batch',
        message:
          'Once completed, this batch will be locked and cannot be edited, upgraded, or deleted.',
      })
    }

    if (type === 'delete') {
      setConfirmModal({
        open: true,
        type: 'delete',
        id,
        title: 'Delete Batch',
        message:
          'Are you sure you want to delete this batch? This action cannot be undone.',
      })
    }
  }

  /* =======================================================
     Close confirmation modal
  ======================================================= */

  const closeConfirmation = () => {
    if (actionLoading) {
      return
    }

    setConfirmModal({
      open: false,
      type: '',
      id: null,
      title: '',
      message: '',
    })
  }

  /* =======================================================
     Execute confirmed action
  ======================================================= */

  const executeAction = async () => {
    const { type, id } = confirmModal

    if (!id || !type) {
      return
    }

    setActionLoading(true)
    setError('')

    try {
      if (type === 'upgrade') {
        const res = await api.post(
          `/batches/${id}/upgrade`
        )

        showMessage(
          res.data.message ||
          'Batch upgraded successfully'
        )
      }

      if (type === 'complete') {
        const res = await api.post(
          `/batches/${id}/complete`
        )

        showMessage(
          res.data.message ||
          'Batch completed successfully'
        )
      }

      if (type === 'delete') {
        await api.delete(`/batches/${id}`)

        showMessage(
          'Batch deleted successfully'
        )
      }

      setConfirmModal({
        open: false,
        type: '',
        id: null,
        title: '',
        message: '',
      })

      loadData()
    } catch (err) {
      setError(
        err.response?.data?.message ||
        `${type} operation failed`
      )

      setConfirmModal({
        open: false,
        type: '',
        id: null,
        title: '',
        message: '',
      })
    } finally {
      setActionLoading(false)
    }
  }

  /* =======================================================
     Search
  ======================================================= */

  const filteredBatches = batches.filter((b) => {
    if (!matchesList(b)) return false
    const value = search
      .toLowerCase()
      .trim()

    if (!value) {
      return true
    }

    return (
      String(b.batch_number ?? '')
        .toLowerCase()
        .includes(value) ||

      String(b.code ?? '')
        .toLowerCase()
        .includes(value) ||

      String(b.academic_year ?? '')
        .toLowerCase()
        .includes(value) ||

      String(b.current_year ?? '')
        .toLowerCase()
        .includes(value)
    )
  })

  /* =======================================================
     Reset pagination when search changes
  ======================================================= */

  useEffect(() => {
    setCurrentPage(1)
  }, [search])

  /* =======================================================
     Pagination
  ======================================================= */

  const { totalItems, totalPages, safeCurrentPage, firstItem, lastItem, paginated: paginatedBatches } = paginateItems(filteredBatches, currentPage, itemsPerPage)

  /* =======================================================
     Pagination handlers
  ======================================================= */


  const goToPage = (page) => {
    if (page < 1 || page > totalPages) {
      return
    }

    setCurrentPage(page)

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    })
  }

  /* =======================================================
     Generate page numbers
  ======================================================= */



  /* =======================================================
     Statistics
  ======================================================= */

  const totalBatches = batches.length

  const activeBatches = batches.filter(
    (b) =>
      Boolean(b.is_active) &&
      !Boolean(b.is_completed)
  ).length

  const completedBatches = batches.filter(
    (b) => Boolean(b.is_completed)
  ).length

  const inactiveBatches = batches.filter(
    (b) =>
      !Boolean(b.is_active) &&
      !Boolean(b.is_completed)
  ).length

  /* =======================================================
     Confirmation button styling
  ======================================================= */

  const getConfirmButtonClass = () => {
    if (confirmModal.type === 'delete') {
      return 'bg-red-600 hover:bg-red-700 focus:ring-red-500'
    }

    if (confirmModal.type === 'complete') {
      return 'bg-green-600 hover:bg-green-700 focus:ring-green-500'
    }

    return 'bg-[#7A0019] hover:bg-[#620015] focus:ring-[#7A0019]'
  }

  return (
    <Layout>
      <div className="min-h-screen bg-slate-50">

        <div className="mx-auto w-full max-w-[1600px] p-3 sm:p-5 md:p-6 lg:p-8">

          {/* =================================================
              PAGE HEADER
          ================================================= */}

          <div className="mb-6">

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

              <div className="flex items-center gap-3">

                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#7A0019] text-white shadow-sm sm:h-12 sm:w-12">
                  <GraduationIcon />
                </div>

                <div>

                  <h1 className="text-xl font-bold text-slate-800 sm:text-2xl lg:text-3xl">
                    Batches
                  </h1>

                  <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                    Manage academic batches and their progression
                  </p>

                </div>

              </div>

              <div className="flex w-full gap-2 sm:w-auto">

                <Button
                  onClick={loadData}
                  disabled={loading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none sm:px-4"
                >
                  <RefreshIcon spinning={loading} />

                  <span>
                    Refresh
                  </span>
                </Button>

                {hasAnyRoleId(1, 2, 3) && (
                  <Button as={Link}
                    to="/batches/create"
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#7A0019] px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#620015] sm:flex-none sm:px-4"
                  >
                    <PlusIcon />

                    <span>
                      Create Batch
                    </span>
                  </Button>
                )}

              </div>

            </div>

          </div>

          {/* =================================================
              SUCCESS MESSAGE
          ================================================= */}

          

          {/* =================================================
              ERROR MESSAGE
          ================================================= */}

          

          {/* =================================================
              STATISTICS
          ================================================= */}

          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">

            <Card artwork className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-5">

              <p className="text-xs font-medium text-slate-500 sm:text-sm">
                Total Batches
              </p>

              <AnimatedNumber className="mt-1 text-2xl font-bold text-slate-800 sm:mt-2 sm:text-3xl" value={totalBatches} />

            </Card>

            <Card artwork className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-5">

              <p className="text-xs font-medium text-slate-500 sm:text-sm">
                Active
              </p>

              <AnimatedNumber className="mt-1 text-2xl font-bold text-green-600 sm:mt-2 sm:text-3xl" value={activeBatches} />

            </Card>

            <Card artwork className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-5">

              <p className="text-xs font-medium text-slate-500 sm:text-sm">
                Inactive
              </p>

              <AnimatedNumber className="mt-1 text-2xl font-bold text-slate-500 sm:mt-2 sm:text-3xl" value={inactiveBatches} />

            </Card>

            <Card artwork className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-5">

              <p className="text-xs font-medium text-slate-500 sm:text-sm">
                Completed
              </p>

              <AnimatedNumber className="mt-1 text-2xl font-bold text-purple-600 sm:mt-2 sm:text-3xl" value={completedBatches} />

            </Card>

          </div>

          {/* =================================================
              MAIN CARD
          ================================================= */}

          <><FilterPanel><FilterBar pageSize={itemsPerPage} rowOptions={[10, 20, 50, 100, 0]} onPageSizeChange={(size) => { setItemsPerPage(size); setCurrentPage(1) }} search={search} onSearchChange={setSearch} placeholder="Search batches..." filters={listFilters} onReset={() => { setSearch(''); resetListFilters() }} /></FilterPanel><Card className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:rounded-2xl">

            {/* Toolbar */}

            <div className="border-b border-slate-200 p-4 sm:p-5">

              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">

                <div>

                  <h2 className="text-base font-semibold text-slate-800 sm:text-lg">
                    Academic Batches
                  </h2>

                  <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                    {totalItems} matching batch{totalItems !== 1 ? 'es' : ''}
                  </p>

                </div>

                

              </div>

            </div>

            {/* =================================================
                LOADING
            ================================================= */}

            {loading && <LoadingPanel />}

            {/* =================================================
                EMPTY
            ================================================= */}

            {!loading &&
              filteredBatches.length === 0 && (

                <div className="flex min-h-[320px] flex-col items-center justify-center px-5 text-center">

                  <EmptyState description={<>{search
                      ? 'Try changing your search keywords.'
                      : 'Create your first academic batch to get started.'}</>}>{search
                      ? 'No matching batches'
                      : 'No batches found'}</EmptyState>

                  {!search && (

                    <Button as={Link}
                      to="/batches/create"
                      className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#7A0019] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#620015]"
                    >

                      <PlusIcon />

                      Create Batch

                    </Button>

                  )}

                </div>

              )}

            {/* =================================================
                MOBILE CARDS
            ================================================= */}

            {!loading &&
              paginatedBatches.length > 0 && (

                <div className="block md:hidden">

                  <div className="divide-y divide-slate-100">

                    {paginatedBatches.map((b) => (

                      <div
                        key={b.id}
                        className="p-4 transition hover:bg-slate-50"
                      >

                        <div className="flex items-start justify-between gap-3">

                          <div className="min-w-0">

                            <p className="truncate text-base font-bold text-slate-800">
                              {b.code || '-'}
                            </p>

                            <p className="mt-1 text-xs text-slate-400">
                              Batch #{b.batch_number ?? '-'}
                            </p>

                          </div>

                          {b.is_completed ? (

                            <span className="shrink-0 rounded-full bg-purple-50 px-2.5 py-1 text-[11px] font-semibold text-purple-700">
                              Completed
                            </span>

                          ) : b.is_active ? (

                            <span className="shrink-0 rounded-full bg-green-50 px-2.5 py-1 text-[11px] font-semibold text-green-700">
                              Active
                            </span>

                          ) : (

                            <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                              Inactive
                            </span>

                          )}

                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-3">

                          <div className="rounded-lg bg-slate-50 p-3">

                            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                              Academic Year
                            </p>

                            <p className="mt-1 text-sm font-medium text-slate-700">
                              {b.academic_year || '-'}
                            </p>

                          </div>

                          <div className="rounded-lg bg-slate-50 p-3">

                            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                              Current Year
                            </p>

                            <p className="mt-1 text-sm font-medium text-slate-700">
                              Year {b.current_year ?? '-'}
                            </p>

                          </div>

                        </div>

                        <div className="mt-4 flex flex-wrap gap-2">

                          {!b.is_completed ? (

                            <>

                              <Button
                                type="button"
                                onClick={() =>
                                  openEditModal(b)
                                }
                                className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                              >
                                <EditIcon />
                                Edit
                              </Button>

                              {Number(b.current_year) < 5 && (

                                <Button
                                  type="button"
                                  onClick={() =>
                                    openConfirmation(
                                      'upgrade',
                                      b.id
                                    )
                                  }
                                  className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                                >
                                  <UpgradeIcon />
                                  Upgrade
                                </Button>

                              )}

                              <Button
                                type="button"
                                onClick={() =>
                                  openConfirmation(
                                    'complete',
                                    b.id
                                  )
                                }
                                className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-xs font-semibold text-green-700 transition hover:bg-green-100"
                              >
                                <CheckIcon size={17} />
                                Complete
                              </Button>

                              <Button
                                type="button"
                                onClick={() =>
                                  openConfirmation(
                                    'delete',
                                    b.id
                                  )
                                }
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100"
                                title="Delete"
                              >
                                <DeleteIcon />
                              </Button>

                            </>

                          ) : (

                            <div className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-100 px-3 py-2.5 text-xs font-medium text-slate-500">

                              <LockIcon />

                              This batch is locked

                            </div>

                          )}

                        </div>

                      </div>

                    ))}

                  </div>

                </div>

              )}

            {/* =================================================
                DESKTOP TABLE
            ================================================= */}

            {!loading &&
              paginatedBatches.length > 0 && (

                <div className="hidden overflow-x-auto md:block">

                  <Table className="w-full min-w-[850px]">

                    <thead>

                      <tr className="border-b border-slate-200 bg-slate-50">

                        <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                          No.
                        </th>

                        <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Batch
                        </th>

                        <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Academic Year
                        </th>

                        <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Current Year
                        </th>

                        <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Status
                        </th>

                        <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Actions
                        </th>

                      </tr>

                    </thead>

                    <tbody className="divide-y divide-slate-100">

                      {paginatedBatches.map((b) => (

                        <tr
                          key={b.id}
                          className="transition hover:bg-slate-50"
                        >

                          <td className="px-5 py-4">

                            <span className="text-sm font-medium text-slate-500">
                              {b.batch_number ?? '-'}
                            </span>

                          </td>

                          <td className="px-5 py-4">

                            <p className="text-sm font-semibold text-slate-800">
                              {b.code || '-'}
                            </p>

                          </td>

                          <td className="px-5 py-4">

                            <div className="flex items-center gap-2 text-sm text-slate-600">

                              <span className="text-slate-400">
                                <CalendarIcon />
                              </span>

                              {b.academic_year || '-'}

                            </div>

                          </td>

                          <td className="px-5 py-4">

                            <span className="inline-flex rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700">
                              Year {b.current_year ?? '-'}
                            </span>

                          </td>

                          <td className="px-5 py-4">

                            {b.is_completed ? (

                              <span className="inline-flex items-center gap-2 rounded-full bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700">

                                <span className="h-1.5 w-1.5 rounded-full bg-purple-500" />

                                Completed

                              </span>

                            ) : b.is_active ? (

                              <span className="inline-flex items-center gap-2 rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">

                                <span className="h-1.5 w-1.5 rounded-full bg-green-500" />

                                Active

                              </span>

                            ) : (

                              <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">

                                <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />

                                Inactive

                              </span>

                            )}

                          </td>

                          <td className="px-5 py-4">

                            {!b.is_completed ? (

                              <div className="flex items-center justify-end gap-1">

                                <Button
                                  type="button"
                                  onClick={() =>
                                    openEditModal(b)
                                  }
                                  title="Edit batch"
                                  className="flex h-9 w-9 items-center justify-center rounded-lg text-blue-600 transition hover:bg-blue-50"
                                >
                                  <EditIcon />
                                </Button>

                                {Number(b.current_year) < 5 && (

                                  <Button
                                    type="button"
                                    onClick={() =>
                                      openConfirmation(
                                        'upgrade',
                                        b.id
                                      )
                                    }
                                    title="Upgrade batch"
                                    className="flex h-9 w-9 items-center justify-center rounded-lg text-indigo-600 transition hover:bg-indigo-50"
                                  >
                                    <UpgradeIcon />
                                  </Button>

                                )}

                                <Button
                                  type="button"
                                  onClick={() =>
                                    openConfirmation(
                                      'complete',
                                      b.id
                                    )
                                  }
                                  title="Complete batch"
                                  className="flex h-9 w-9 items-center justify-center rounded-lg text-green-600 transition hover:bg-green-50"
                                >
                                  <CheckIcon size={18} />
                                </Button>

                                <Button
                                  type="button"
                                  onClick={() =>
                                    openConfirmation(
                                      'delete',
                                      b.id
                                    )
                                  }
                                  title="Delete batch"
                                  className="flex h-9 w-9 items-center justify-center rounded-lg text-red-600 transition hover:bg-red-50"
                                >
                                  <DeleteIcon />
                                </Button>

                              </div>

                            ) : (

                              <div className="flex items-center justify-end gap-2 text-slate-400">

                                <LockIcon />

                                <span className="text-xs font-medium">
                                  Locked
                                </span>

                              </div>

                            )}

                          </td>

                        </tr>

                      ))}

                    </tbody>

                  </Table>

                </div>

              )}

            {/* =================================================
                PAGINATION FOOTER
            ================================================= */}

            {!loading &&
              filteredBatches.length > 0 && (

                <div className="border-t border-slate-200 bg-slate-50">

                  <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">

                      <p className="text-xs text-slate-500 sm:text-sm">

                        Showing{' '}

                        <span className="font-semibold text-slate-700">
                          {firstItem}
                        </span>

                        {' '}to{' '}

                        <span className="font-semibold text-slate-700">
                          {lastItem}
                        </span>

                        {' '}of{' '}

                        <span className="font-semibold text-slate-700">
                          {totalItems}
                        </span>

                        {' '}batches

                      </p>

                      <p className="text-xs text-slate-400">
                        Latest batches shown first
                      </p>

                    </div>

                    {itemsPerPage !== 0 &&
                      totalPages > 1 && (

                        <div className="flex flex-wrap items-center justify-center gap-1 sm:justify-end">

                          <Button
                            type="button"
                            onClick={() =>
                              goToPage(
                                safeCurrentPage - 1
                              )
                            }
                            disabled={
                              safeCurrentPage === 1
                            }
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Previous
                          </Button>

                          {pageNumbers(totalPages, safeCurrentPage).map(
                            (page, index) => {

                              if (page === '...') {
                                return (
                                  <span
                                    key={`ellipsis-${index}`}
                                    className="px-2 py-2 text-xs text-slate-400"
                                  >
                                    ...
                                  </span>
                                )
                              }

                              return (
                                <Button
                                  key={page}
                                  type="button"
                                  onClick={() =>
                                    goToPage(page)
                                  }
                                  className={`min-w-[36px] rounded-lg px-3 py-2 text-xs font-semibold transition ${
                                    safeCurrentPage === page
                                      ? 'bg-[#7A0019] text-white'
                                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  {page}
                                </Button>
                              )
                            }
                          )}

                          <Button
                            type="button"
                            onClick={() =>
                              goToPage(
                                safeCurrentPage + 1
                              )
                            }
                            disabled={
                              safeCurrentPage ===
                              totalPages
                            }
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Next
                          </Button>

                        </div>

                      )}

                  </div>

                </div>

              )}

          </Card></>

        </div>

        {/* =====================================================
            EDIT BATCH MODAL
        ===================================================== */}

        {editModal.open && (

          <div
            className="fixed inset-0 z-[9998] flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-sm"
            onClick={(e) => {
              if (
                e.target === e.currentTarget &&
                !editLoading
              ) {
                closeEditModal()
              }
            }}
          >

            <Card className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">

              {/* Header */}

              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">

                <div>

                  <h2 className="text-lg font-bold text-slate-800 sm:text-xl">
                    Edit Batch
                  </h2>

                  <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                    Update the batch information
                  </p>

                </div>

                <Button
                  type="button"
                  onClick={closeEditModal}
                  disabled={editLoading}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-2xl leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  ×
                </Button>

              </div>

              {/* Error */}

              

              {/* Form */}

              <form onSubmit={handleEditSubmit}>

                <div className="space-y-5 p-5 sm:p-6">

                  {/* Batch Number */}

                  <div>

                    <label
                      htmlFor="edit_batch_number"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Batch Number
                      <span className="ml-1 text-red-500">
                        *
                      </span>
                    </label>

                    <input
                      id="edit_batch_number"
                      type="number"
                      name="batch_number"
                      value={editForm.batch_number}
                      onChange={handleEditChange}
                      min="1"
                      required
                      disabled={editLoading}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />

                  </div>

                  {/* Batch Code */}

                  <div>

                    <label
                      htmlFor="edit_code"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Batch Code
                      <span className="ml-1 text-red-500">
                        *
                      </span>
                    </label>

                    <input
                      id="edit_code"
                      type="text"
                      name="code"
                      value={editForm.code}
                      onChange={handleEditChange}
                      maxLength={10}
                      required
                      disabled={editLoading}
                      placeholder="Enter batch code"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm uppercase text-slate-700 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />

                  </div>

                  {/* Academic Year */}

                  <div>

                    <label
                      htmlFor="edit_academic_year"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Academic Year
                      <span className="ml-1 text-red-500">
                        *
                      </span>
                    </label>

                    <input
                      id="edit_academic_year"
                      type="text"
                      name="academic_year"
                      value={editForm.academic_year}
                      onChange={handleEditChange}
                      maxLength={9}
                      inputMode="numeric"
                      required
                      disabled={editLoading}
                      placeholder="0000/0000"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />

                  </div>

                  {/* Current Year */}

                  <div>

                    <label
                      htmlFor="edit_current_year"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Current Year
                      <span className="ml-1 text-red-500">
                        *
                      </span>
                    </label>

                    <Select
                      id="edit_current_year"
                      name="current_year"
                      value={editForm.current_year}
                      onChange={handleEditChange}
                      required
                      disabled={editLoading}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    >

                      <option value={1}>
                        Year 1
                      </option>

                      <option value={2}>
                        Year 2
                      </option>

                      <option value={3}>
                        Year 3
                      </option>

                      <option value={4}>
                        Year 4
                      </option>

                      <option value={5}>
                        Year 5
                      </option>

                    </Select>

                  </div>

                  {/* Active */}

                  <div>

                    <label className="flex cursor-pointer items-center gap-3">

                      <input
                        type="checkbox"
                        name="is_active"
                        checked={
                          editForm.is_active
                        }
                        onChange={handleEditChange}
                        disabled={editLoading}
                        className="h-4 w-4 rounded border-slate-300 text-[#7A0019] focus:ring-[#7A0019]"
                      />

                      <span className="text-sm font-medium text-slate-700">
                        Active Batch
                      </span>

                    </label>

                  </div>

                </div>

                {/* Footer */}

                <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 p-4 sm:flex-row sm:justify-end sm:p-5">

                  <Button
                    type="button"
                    onClick={closeEditModal}
                    disabled={editLoading}
                    className="w-full rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  >
                    Cancel
                  </Button>

                  <Button
                    type="submit"
                    disabled={editLoading}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#7A0019] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#620015] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >

                    {editLoading ? (

                      <>
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />

                        Updating...
                      </>

                    ) : (

                      'Update Batch'

                    )}

                  </Button>

                </div>

              </form>

            </Card>

          </div>

        )}

        {/* =====================================================
            CONFIRMATION MODAL
        ===================================================== */}

        {confirmModal.open && (

          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-sm"
            onClick={closeConfirmation}
          >

            <Card
              className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
              onClick={(e) =>
                e.stopPropagation()
              }
            >

              {/* Modal Header */}

              <div className="flex items-start gap-4 p-5 sm:p-6">

                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                    confirmModal.type === 'delete'
                      ? 'bg-red-50 text-red-600'
                      : confirmModal.type === 'complete'
                        ? 'bg-green-50 text-green-600'
                        : 'bg-indigo-50 text-indigo-600'
                  }`}
                >

                  {confirmModal.type === 'delete' ? (
                    <DeleteIcon />
                  ) : confirmModal.type === 'complete' ? (
                    <CheckIcon size={22} />
                  ) : (
                    <UpgradeIcon />
                  )}

                </div>

                <div className="min-w-0">

                  <h3 className="text-lg font-semibold text-slate-800">
                    {confirmModal.title}
                  </h3>

                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    {confirmModal.message}
                  </p>

                </div>

              </div>

              {/* Warning */}

              {confirmModal.type === 'complete' && (

                <div className="mx-5 mb-5 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-800 sm:mx-6">

                  <div className="mt-0.5 shrink-0">
                    <WarningIcon />
                  </div>

                  <p className="leading-5">
                    Please make sure all information for this batch is correct before completing it.
                  </p>

                </div>

              )}

              {confirmModal.type === 'delete' && (

                <div className="mx-5 mb-5 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 sm:mx-6">

                  <div className="mt-0.5 shrink-0">
                    <AlertIcon />
                  </div>

                  <p className="leading-5">
                    Deleting this batch may remove its related information. Please confirm that you want to continue.
                  </p>

                </div>

              )}

              {confirmModal.type === 'upgrade' && (

                <div className="mx-5 mb-5 flex gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-sm text-blue-700 sm:mx-6">

                  <div className="mt-0.5 shrink-0">
                    <InfoIcon />
                  </div>

                  <p className="leading-5">
                    The batch will move to the next academic year after this operation.
                  </p>

                </div>

              )}

              {/* Modal Footer */}

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 p-4 sm:flex-row sm:justify-end sm:p-5">

                <Button
                  type="button"
                  onClick={closeConfirmation}
                  disabled={actionLoading}
                  className="w-full rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                >
                  Cancel
                </Button>

                <Button
                  type="button"
                  onClick={executeAction}
                  disabled={actionLoading}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto ${getConfirmButtonClass()}`}
                >

                  {actionLoading ? (

                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />

                      Processing...
                    </>

                  ) : (

                    <>
                      {confirmModal.type === 'delete'
                        ? 'Delete Batch'
                        : confirmModal.type === 'complete'
                          ? 'Complete Batch'
                          : 'Upgrade Batch'}
                    </>

                  )}

                </Button>

              </div>

            </Card>

          </div>

        )}

      </div>
    </Layout>
  )
}

export default Batches