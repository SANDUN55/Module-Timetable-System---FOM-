import { withPhase } from '../utils/moduleLabel.js'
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
import api from '../api/axios'
import Layout from '../components/Layout'
import useAuth from '../hooks/useAuth'

/* =========================================================
   Icons
========================================================= */





const ModulesIcon = () => (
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
    <rect width="7" height="7" x="3" y="3" rx="1" />
    <rect width="7" height="7" x="14" y="3" rx="1" />
    <rect width="7" height="7" x="14" y="14" rx="1" />
    <rect width="7" height="7" x="3" y="14" rx="1" />
  </svg>
)






const PowerIcon = () => (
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
    <path d="M12 2v10" />
    <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
  </svg>
)





/* =========================================================
   Modules
========================================================= */
function Modules() {
  const { hasAnyRoleId } = useAuth()
  const canManage = hasAnyRoleId(1, 2)

  const [modules, setModules] = useState([])
  const [phases, setPhases] = useState([])
  const [strands, setStrands] = useState([])

  const [loading, setLoading] = useState(true)
  const [, setError] = useFeedbackState('error')
  const [, setMessage] = useFeedbackState('success')
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const { listFilters, matchesList, resetListFilters } = useListFilters(modules, 'modules', () => setCurrentPage(1))

  /* =======================================================
     Pagination
  ======================================================= */
  const [itemsPerPage, setItemsPerPage] = useState(10)


  /* =======================================================
     Form modal
  ======================================================= */
  const [formModal, setFormModal] = useState({
    open: false,
    module: null,
  })
  const [form, setForm] = useState({
    code: '',
    name: '',
    phase_id: '',
    strand_id: '',
    is_active: true,
  })
  const [formLoading, setFormLoading] = useState(false)
  const [, setFormError] = useFeedbackState('error')

  /* =======================================================
     Confirmation modal
  ======================================================= */
  const [confirmModal, setConfirmModal] = useState({
    open: false,
    type: '',
    module: null,
    title: '',
    message: '',
  })
  const [actionLoading, setActionLoading] = useState(false)

  /* =======================================================
     Load modules
  ======================================================= */
  const loadModules = () => {
    setLoading(true)
    setError('')

    api
      .get('/modules?all=1')
      .then((res) => {
        setModules(res.data?.data || [])
      })
      .catch((err) => {
        setError(
          err.response?.data?.message ||
            'Failed to load modules'
        )
      })
      .finally(() => {
        setLoading(false)
      })
  }

  /* =======================================================
     Load phases & active strands
  ======================================================= */
  const loadFormData = async () => {
    try {
      const [phaseRes, strandRes] = await Promise.all([
        api.get('/phases'),
        api.get('/strands'),
      ])

      setPhases(phaseRes.data?.data || [])

      const activeStrands = (strandRes.data?.data || []).filter(
        (strand) =>
          strand.is_active === true || strand.is_active === 1
      )
      setStrands(activeStrands)
    } catch {
      // silent – form selects will just be empty
    }
  }

  useEffect(() => {
    loadModules()
    loadFormData()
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
     Form modal
  ======================================================= */
  const openCreateModal = () => {
    if (!canManage) return
    setFormError('')
    setForm({
      code: '',
      name: '',
      phase_id: '',
      strand_id: '',
      is_active: true,
    })
    setFormModal({
      open: true,
      module: null,
    })
  }

  const openEditModal = (module) => {
    if (!canManage) return
    setFormError('')
    setForm({
      code: module.code || '',
      name: module.name || '',
      phase_id: module.phase_id || '',
      strand_id: module.strand_id || '',
      is_active:
        module.is_active === true || module.is_active === 1,
    })
    setFormModal({
      open: true,
      module,
    })
  }

  const closeFormModal = () => {
    if (formLoading) return
    setFormModal({
      open: false,
      module: null,
    })
    setFormError('')
  }

  const handleFormChange = (e) => {
    const { name, value, type, checked } = e.target
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }))
  }

  const handleFormSubmit = async (e) => {
    e.preventDefault()
    if (!canManage) return

    setFormError('')

    if (!form.code.trim()) {
      setFormError('Please enter a module code.')
      return
    }

    if (!form.name.trim()) {
      setFormError('Please enter a module name.')
      return
    }

    setFormLoading(true)

    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        phase_id: form.phase_id ? Number(form.phase_id) : null,
        strand_id: form.strand_id ? Number(form.strand_id) : null,
        is_active: Boolean(form.is_active),
      }

      if (formModal.module) {
        const res = await api.put(
          `/modules/${formModal.module.id}`,
          payload
        )
        showMessage(
          res.data?.message || 'Module updated successfully.'
        )
      } else {
        const res = await api.post('/modules', payload)
        showMessage(
          res.data?.message || 'Module created successfully.'
        )
      }

      closeFormModal()
      loadModules()
    } catch (err) {
      const validationErrors = err.response?.data?.errors
      let validationMessage = ''
      if (validationErrors) {
        const firstKey = Object.keys(validationErrors)[0]
        if (firstKey) {
          validationMessage =
            validationErrors[firstKey]?.[0] || ''
        }
      }

      setFormError(
        err.response?.data?.message ||
          validationMessage ||
          'Failed to save module.'
      )
    } finally {
      setFormLoading(false)
    }
  }

  /* =======================================================
     Confirmation modal
  ======================================================= */
  const openConfirmation = (type, module) => {
    if (!canManage) return

    const isActive =
      module.is_active === true || module.is_active === 1

    if (type === 'delete') {
      setConfirmModal({
        open: true,
        type: 'delete',
        module,
        title: 'Delete Module',
        message:
          'Are you sure you want to delete this module? This action cannot be undone.',
      })
    }

    if (type === 'toggle') {
      setConfirmModal({
        open: true,
        type: 'toggle',
        module,
        title: isActive ? 'Disable Module' : 'Enable Module',
        message: isActive
          ? `Are you sure you want to disable "${withPhase(module.name, module)}"?`
          : `Are you sure you want to enable "${withPhase(module.name, module)}"?`,
      })
    }
  }

  const closeConfirmation = () => {
    if (actionLoading) return
    setConfirmModal({
      open: false,
      type: '',
      module: null,
      title: '',
      message: '',
    })
  }

  const executeAction = async () => {
    const { type, module } = confirmModal
    if (!module || !type || !canManage) return

    setActionLoading(true)
    setError('')

    try {
      if (type === 'delete') {
        await api.delete(`/modules/${module.id}`)
        showMessage('Module deleted successfully')
      }

      if (type === 'toggle') {
        const isActive =
          module.is_active === true || module.is_active === 1

        if (isActive) {
          await api.patch(`/modules/${module.id}/disable`)
          showMessage('Module disabled successfully')
        } else {
          await api.patch(`/modules/${module.id}/enable`)
          showMessage('Module enabled successfully')
        }
      }

      setConfirmModal({
        open: false,
        type: '',
        module: null,
        title: '',
        message: '',
      })
      loadModules()
    } catch (err) {
      setError(
        err.response?.data?.message ||
          `${type} operation failed`
      )
      setConfirmModal({
        open: false,
        type: '',
        module: null,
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
  const filteredModules = modules.filter((module) => {
    if (!matchesList(module)) return false
    const value = search.toLowerCase().trim()
    if (!value) return true

    return (
      String(module.code ?? '')
        .toLowerCase()
        .includes(value) ||
      String(module.name ?? '')
        .toLowerCase()
        .includes(value) ||
      String(module.phase?.name ?? '')
        .toLowerCase()
        .includes(value) ||
      String(module.strand?.name ?? '')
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
  const { totalItems, totalPages, safeCurrentPage, firstItem, lastItem, paginated: paginatedModules } = paginateItems(filteredModules, currentPage, itemsPerPage)


  const goToPage = (page) => {
    if (page < 1 || page > totalPages) return
    setCurrentPage(page)
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    })
  }



  /* =======================================================
     Statistics
  ======================================================= */
  const totalModules = modules.length
  const activeModules = modules.filter(
    (m) => m.is_active === true || m.is_active === 1
  ).length
  const inactiveModules = totalModules - activeModules

  /* =======================================================
     Confirmation button styling
  ======================================================= */
  const getConfirmButtonClass = () => {
    if (confirmModal.type === 'delete') {
      return 'bg-red-600 hover:bg-red-700 focus:ring-red-500'
    }
    if (
      confirmModal.type === 'toggle' &&
      confirmModal.module &&
      (confirmModal.module.is_active === true ||
        confirmModal.module.is_active === 1)
    ) {
      return 'bg-orange-500 hover:bg-orange-600 focus:ring-orange-500'
    }
    return 'bg-green-600 hover:bg-green-700 focus:ring-green-500'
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
                  <ModulesIcon />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-slate-800 sm:text-2xl lg:text-3xl">
                    Modules
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                    Manage modules and their academic details
                  </p>
                </div>
              </div>

              <div className="flex w-full gap-2 sm:w-auto">
                <Button
                  onClick={loadModules}
                  disabled={loading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none sm:px-4"
                >
                  <RefreshIcon spinning={loading} />
                  <span>Refresh</span>
                </Button>

                {canManage && (
                  <Button
                    type="button"
                    onClick={openCreateModal}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#7A0019] px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#620015] sm:flex-none sm:px-4"
                  >
                    <PlusIcon />
                    <span>Create Module</span>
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
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
            <Card artwork className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-5">
              <p className="text-xs font-medium text-slate-500 sm:text-sm">
                Total Modules
              </p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-slate-800 sm:mt-2 sm:text-3xl" value={totalModules} />
            </Card>

            <Card artwork className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-5">
              <p className="text-xs font-medium text-slate-500 sm:text-sm">
                Active
              </p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-green-600 sm:mt-2 sm:text-3xl" value={activeModules} />
            </Card>

            <Card artwork className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-5">
              <p className="text-xs font-medium text-slate-500 sm:text-sm">
                Disabled
              </p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-slate-500 sm:mt-2 sm:text-3xl" value={inactiveModules} />
            </Card>
          </div>

          {/* =================================================
              MAIN CARD
          ================================================= */}
          <><FilterPanel><FilterBar pageSize={itemsPerPage} rowOptions={[10, 20, 50, 100, 0]} onPageSizeChange={(size) => { setItemsPerPage(size); setCurrentPage(1) }} search={search} onSearchChange={setSearch} placeholder="Search modules..." filters={listFilters} onReset={() => { setSearch(''); resetListFilters() }} /></FilterPanel><Card className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:rounded-2xl">
            {/* Toolbar */}
            <div className="border-b border-slate-200 p-4 sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-800 sm:text-lg">
                    Academic Modules
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                    {totalItems} matching module
                    {totalItems !== 1 ? 's' : ''}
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
            {!loading && filteredModules.length === 0 && (
              <div className="flex min-h-[320px] flex-col items-center justify-center px-5 text-center">
                <EmptyState description={<>{search
                    ? 'Try changing your search keywords.'
                    : 'Create your first module to get started.'}</>}>{search
                    ? 'No matching modules'
                    : 'No modules found'}</EmptyState>
                {!search && canManage && (
                  <Button
                    type="button"
                    onClick={openCreateModal}
                    className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#7A0019] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#620015]"
                  >
                    <PlusIcon />
                    Create Module
                  </Button>
                )}
              </div>
            )}

            {/* =================================================
                MOBILE CARDS
            ================================================= */}
            {!loading && paginatedModules.length > 0 && (
              <div className="block md:hidden">
                <div className="divide-y divide-slate-100">
                  {paginatedModules.map((module) => {
                    const isActive =
                      module.is_active === true ||
                      module.is_active === 1

                    return (
                      <div
                        key={module.id}
                        className="p-4 transition hover:bg-slate-50"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-base font-bold text-slate-800">
                              {module.code || '-'}
                            </p>
                            <p className="mt-1 text-xs text-slate-400">
                              {module.name || '-'}
                            </p>
                          </div>

                          {isActive ? (
                            <span className="shrink-0 rounded-full bg-green-50 px-2.5 py-1 text-[11px] font-semibold text-green-700">
                              Active
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                              Disabled
                            </span>
                          )}
                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-3">
                          <div className="rounded-lg bg-slate-50 p-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                              Phase
                            </p>
                            <p className="mt-1 text-sm font-medium text-slate-700">
                              {module.phase?.name || '-'}
                            </p>
                          </div>
                          <div className="rounded-lg bg-slate-50 p-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                              Strand
                            </p>
                            <p className="mt-1 text-sm font-medium text-slate-700">
                              {module.strand?.name || '-'}
                            </p>
                          </div>
                        </div>

                        {canManage && (
                          <div className="mt-4 flex flex-wrap gap-2">
                            <Button
                              type="button"
                              onClick={() => openEditModal(module)}
                              className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                            >
                              <EditIcon />
                              Edit
                            </Button>

                            <Button
                              type="button"
                              onClick={() =>
                                openConfirmation('toggle', module)
                              }
                              className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition ${
                                isActive
                                  ? 'border border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100'
                                  : 'border border-green-200 bg-green-50 text-green-700 hover:bg-green-100'
                              }`}
                            >
                              <PowerIcon />
                              {isActive ? 'Disable' : 'Enable'}
                            </Button>

                            <Button
                              type="button"
                              onClick={() =>
                                openConfirmation('delete', module)
                              }
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100"
                              title="Delete"
                            >
                              <DeleteIcon />
                            </Button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* =================================================
                DESKTOP TABLE
            ================================================= */}
            {!loading && paginatedModules.length > 0 && (
              <div className="hidden overflow-x-auto md:block">
                <Table className="w-full min-w-[850px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Code
                      </th>
                      <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Module Name
                      </th>
                      <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Phase
                      </th>
                      <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Strand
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
                    {paginatedModules.map((module) => {
                      const isActive =
                        module.is_active === true ||
                        module.is_active === 1

                      return (
                        <tr
                          key={module.id}
                          className="transition hover:bg-slate-50"
                        >
                          <td className="px-5 py-4">
                            <span className="inline-flex rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-800">
                              {module.code || '-'}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <p className="text-sm font-semibold text-slate-800">
                              {module.name || '-'}
                            </p>
                          </td>
                          <td className="px-5 py-4">
                            <span className="text-sm text-slate-600">
                              {module.phase?.name || '-'}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <span className="text-sm text-slate-600">
                              {module.strand?.name || '-'}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            {isActive ? (
                              <span className="inline-flex items-center gap-2 rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                                <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                                Disabled
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-4">
                            {canManage ? (
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  type="button"
                                  onClick={() =>
                                    openEditModal(module)
                                  }
                                  title="Edit module"
                                  className="flex h-9 w-9 items-center justify-center rounded-lg text-blue-600 transition hover:bg-blue-50"
                                >
                                  <EditIcon />
                                </Button>

                                <Button
                                  type="button"
                                  onClick={() =>
                                    openConfirmation(
                                      'toggle',
                                      module
                                    )
                                  }
                                  title={
                                    isActive
                                      ? 'Disable module'
                                      : 'Enable module'
                                  }
                                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                                    isActive
                                      ? 'text-orange-600 hover:bg-orange-50'
                                      : 'text-green-600 hover:bg-green-50'
                                  }`}
                                >
                                  <PowerIcon />
                                </Button>

                                <Button
                                  type="button"
                                  onClick={() =>
                                    openConfirmation(
                                      'delete',
                                      module
                                    )
                                  }
                                  title="Delete module"
                                  className="flex h-9 w-9 items-center justify-center rounded-lg text-red-600 transition hover:bg-red-50"
                                >
                                  <DeleteIcon />
                                </Button>
                              </div>
                            ) : (
                              <div className="flex justify-end text-xs font-medium text-slate-400">
                                View only
                              </div>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </Table>
              </div>
            )}

            {/* =================================================
                PAGINATION FOOTER
            ================================================= */}
            {!loading && filteredModules.length > 0 && (
              <div className="border-t border-slate-200 bg-slate-50">
                <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-slate-500 sm:text-sm">
                      Showing{' '}
                      <span className="font-semibold text-slate-700">
                        {firstItem}
                      </span>{' '}
                      to{' '}
                      <span className="font-semibold text-slate-700">
                        {lastItem}
                      </span>{' '}
                      of{' '}
                      <span className="font-semibold text-slate-700">
                        {totalItems}
                      </span>{' '}
                      modules
                    </p>
                  </div>

                  {itemsPerPage !== 0 && totalPages > 1 && (
                    <div className="flex flex-wrap items-center justify-center gap-1 sm:justify-end">
                      <Button
                        type="button"
                        onClick={() =>
                          goToPage(safeCurrentPage - 1)
                        }
                        disabled={safeCurrentPage === 1}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Previous
                      </Button>

                      {pageNumbers(totalPages, safeCurrentPage).map((page, index) => {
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
                            onClick={() => goToPage(page)}
                            className={`min-w-[36px] rounded-lg px-3 py-2 text-xs font-semibold transition ${
                              safeCurrentPage === page
                                ? 'bg-[#7A0019] text-white'
                                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {page}
                          </Button>
                        )
                      })}

                      <Button
                        type="button"
                        onClick={() =>
                          goToPage(safeCurrentPage + 1)
                        }
                        disabled={safeCurrentPage === totalPages}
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
            CREATE / EDIT MODAL
        ===================================================== */}
        {formModal.open && (
          <div
            className="fixed inset-0 z-[9998] flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget && !formLoading) {
                closeFormModal()
              }
            }}
          >
            <Card className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
                <div>
                  <h2 className="text-lg font-bold text-slate-800 sm:text-xl">
                    {formModal.module
                      ? 'Edit Module'
                      : 'Create Module'}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                    {formModal.module
                      ? 'Update the module information'
                      : 'Add a new academic module'}
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={closeFormModal}
                  disabled={formLoading}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-2xl leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  ×
                </Button>
              </div>

              {/* Error */}
              

              {/* Form */}
              <form onSubmit={handleFormSubmit}>
                <div className="space-y-5 p-5 sm:p-6">
                  {/* Code */}
                  <div>
                    <label
                      htmlFor="module_code"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Module Code
                      <span className="ml-1 text-red-500">*</span>
                    </label>
                    <input
                      id="module_code"
                      type="text"
                      name="code"
                      value={form.code}
                      onChange={handleFormChange}
                      required
                      disabled={formLoading}
                      placeholder="Enter module code"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm uppercase text-slate-700 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />
                  </div>

                  {/* Name */}
                  <div>
                    <label
                      htmlFor="module_name"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Module Name
                      <span className="ml-1 text-red-500">*</span>
                    </label>
                    <input
                      id="module_name"
                      type="text"
                      name="name"
                      value={form.name}
                      onChange={handleFormChange}
                      required
                      disabled={formLoading}
                      placeholder="Enter module name"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />
                  </div>

                  {/* Phase */}
                  <div>
                    <label
                      htmlFor="module_phase"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Phase
                    </label>
                    <Select
                      id="module_phase"
                      name="phase_id"
                      value={form.phase_id}
                      onChange={handleFormChange}
                      disabled={formLoading}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    >
                      <option value="">Select phase</option>
                      {phases.map((phase) => (
                        <option key={phase.id} value={phase.id}>
                          {phase.name}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {/* Strand */}
                  <div>
                    <label
                      htmlFor="module_strand"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Strand
                    </label>
                    <Select
                      id="module_strand"
                      name="strand_id"
                      value={form.strand_id}
                      onChange={handleFormChange}
                      disabled={formLoading}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    >
                      <option value="">Select strand</option>
                      {strands.map((strand) => (
                        <option key={strand.id} value={strand.id}>
                          {strand.name}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {/* Active */}
                  <div>
                    <label className="flex cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        name="is_active"
                        checked={form.is_active}
                        onChange={handleFormChange}
                        disabled={formLoading}
                        className="h-4 w-4 rounded border-slate-300 text-[#7A0019] focus:ring-[#7A0019]"
                      />
                      <span className="text-sm font-medium text-slate-700">
                        Active Module
                      </span>
                    </label>
                  </div>
                </div>

                {/* Footer */}
                <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 p-4 sm:flex-row sm:justify-end sm:p-5">
                  <Button
                    type="button"
                    onClick={closeFormModal}
                    disabled={formLoading}
                    className="w-full rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={formLoading}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#7A0019] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#620015] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {formLoading ? (
                      <>
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                        Saving...
                      </>
                    ) : formModal.module ? (
                      'Update Module'
                    ) : (
                      'Create Module'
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
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-start gap-4 p-5 sm:p-6">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                    confirmModal.type === 'delete'
                      ? 'bg-red-50 text-red-600'
                      : confirmModal.module &&
                          (confirmModal.module.is_active ===
                            true ||
                            confirmModal.module.is_active === 1)
                        ? 'bg-orange-50 text-orange-600'
                        : 'bg-green-50 text-green-600'
                  }`}
                >
                  {confirmModal.type === 'delete' ? (
                    <DeleteIcon />
                  ) : (
                    <PowerIcon />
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

              {/* Warning boxes */}
              {confirmModal.type === 'delete' && (
                <div className="mx-5 mb-5 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 sm:mx-6">
                  <div className="mt-0.5 shrink-0">
                    <AlertIcon />
                  </div>
                  <p className="leading-5">
                    Deleting this module may affect related
                    academic records. Please confirm that you want
                    to continue.
                  </p>
                </div>
              )}

              {confirmModal.type === 'toggle' &&
                confirmModal.module &&
                (confirmModal.module.is_active === true ||
                  confirmModal.module.is_active === 1) && (
                  <div className="mx-5 mb-5 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-800 sm:mx-6">
                    <div className="mt-0.5 shrink-0">
                      <WarningIcon />
                    </div>
                    <p className="leading-5">
                      Disabled modules remain stored but should
                      not be selected for new academic records.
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
                        ? 'Delete Module'
                        : confirmModal.module &&
                            (confirmModal.module.is_active ===
                              true ||
                              confirmModal.module.is_active ===
                                1)
                          ? 'Disable Module'
                          : 'Enable Module'}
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

export default Modules