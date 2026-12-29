import { moduleLabel, withPhase } from '../utils/moduleLabel.js'
import { getStaffOptions } from '../api/staffOptions'
import BatchModuleRepresentatives from '../components/BatchModuleRepresentatives'
import { paginateItems } from '../utils/pagination'
import { PowerIcon, PlusIcon, RefreshIcon } from '../components/icons/ManagementIcons'
import StaffSelect from '../components/StaffSelect'
import Select from '../components/ui/Select'
import FilterPanel from '../components/ui/FilterPanel'
import Table from '../components/ui/Table'
import EmptyState from '../components/ui/EmptyState'
import ErrorAlert from '../components/ui/ErrorAlert'
import useListFilters from '../hooks/useListFilters'
import FilterBar from '../components/ui/FilterBar'
import { LoadingPanel } from '../components/ui/Skeleton'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import { useFeedbackState } from '../utils/feedback'
import { apiErrorMessage } from '../utils/apiErrors'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../api/axios'
import Layout from '../components/Layout'
import useAuth from '../hooks/useAuth'

const BatchModuleIcon = () => (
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
    <rect width="18" height="14" x="3" y="5" rx="2" />
    <path d="M8 3v4" />
    <path d="M16 3v4" />
    <path d="M3 10h18" />
  </svg>
)






const EditIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
  </svg>
)

const DeleteIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="M19 6l-1 15H6L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </svg>
)



function StaffSearchSelect({ label, id, value, onChange, options, required, disabled, placeholder, retainedStaff }) {
  return <div>
    <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">{label}{required && ' *'}</label>
    <StaffSelect id={id} aria-label={label} staffList={options} retainedStaff={retainedStaff} value={value} onValueChange={onChange}
      required={required} disabled={disabled} placeholder={placeholder} />
  </div>
}
function BatchModules() {
  const navigate = useNavigate()
  const { hasRole, user } = useAuth()

  const isAdmin = hasRole('System Admin', 'Super Admin')
  const isDean = hasRole('Dean')
  const canManageAssignment = isAdmin || isDean
  const isChair = hasRole('Module Chair')
  const isTimetableManager = hasRole('Timetable Manager')

  const canCreateAssignment = canManageAssignment

  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useFeedbackState('success')
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const { listFilters, matchesList, resetListFilters } = useListFilters(items, 'batchModules', () => setCurrentPage(1))
  const [itemsPerPage, setItemsPerPage] = useState(10)

  const [actionLoading, setActionLoading] = useState(false)
  const [confirmError, setConfirmError] = useState('')
  const [confirmModal, setConfirmModal] = useState({
    open: false,
    type: '',
    item: null,
    title: '',
    message: '',
  })
  const [editTarget, setEditTarget] = useState(null)
  const [editOptionsLoading, setEditOptionsLoading] = useState(false)
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState('')
  const [editOptions, setEditOptions] = useState(null)
  const [editForm, setEditForm] = useState({
    batch_id: '',
    module_id: '',
    start_date: '',
    end_date: '',
    chair_id: '',
    deputy_chair_id: '',
    co_chair_id: '',
    status: 'draft',
    representative_ids: [],
  })

  useEffect(() => {
    if (!message) return undefined
    const timeoutId = window.setTimeout(() => setMessage(''), 2500)
    return () => window.clearTimeout(timeoutId)
  }, [message, setMessage])

  const [createOpen, setCreateOpen] = useState(false)
  const [createSaving, setCreateSaving] = useState(false)
  const [createError, setCreateError] = useState('')
  const [createReps, setCreateReps] = useState([])
  const [createRepsLoading, setCreateRepsLoading] = useState(false)
  const [createForm, setCreateForm] = useState({
    batch_id: '',
    module_id: '',
    start_date: '',
    end_date: '',
    chair_id: '',
    deputy_chair_id: '',
    co_chair_id: '',
    representative_ids: [],
  })

  const normalizeStatus = (status) => {
    if (!status) return 'draft'
    return String(status).trim().toLowerCase()
  }

  const loadData = async () => {
    setLoading(true)
    setError('')

    try {
      const response = await api.get('/batch-modules')
      const data = Array.isArray(response.data?.data)
        ? response.data.data
        : Array.isArray(response.data)
          ? response.data
          : []

      setItems(data.map((item) => ({
        ...item,
        status: normalizeStatus(item.status),
        batch: item.batch || null,
        module: item.module || null,
        chair: item.chair || null,
        co_chair: item.co_chair || item.coChair || null,
      })))
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load batch modules. Please retry using Refresh.'))
      setItems([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const formatDate = (value) => {
    if (!value) return '-'
    const [year, month, day] = String(value).slice(0, 10).split('-').map(Number)
    if (!year || !month || !day) return '-'
    return new Date(year, month - 1, day).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }


  const isBatchModuleActive = (item) =>
    item?.is_active === true || item?.is_active === 1 || item?.is_active === '1'

  const closeEditModal = () => {
    if (editSaving) return
    setEditTarget(null)
    setEditError('')
  }

  const openCreateModal = () => {
    if (!canManageAssignment) return
    setCreateError('')
    setCreateForm({
      batch_id: '',
      module_id: '',
      start_date: '',
      end_date: '',
      chair_id: !canManageAssignment && user?.staff?.id ? String(user.staff.id) : '',
      deputy_chair_id: '',
      co_chair_id: '',
      representative_ids: [],
    })
    setCreateReps([])
    setCreateOpen(true)

    if (editOptions) return
    setEditOptionsLoading(true)
    Promise.all([
      api.get('/batches'),
      api.get('/modules?all=1'),
      getStaffOptions('/staff-options?eligibility=staff'),
    ])
      .then(([batchesResponse, modulesResponse, staffResponse]) => {
        setEditOptions({
          batches: batchesResponse.data?.data || batchesResponse.data || [],
          modules: modulesResponse.data?.data || modulesResponse.data || [],
          staff: staffResponse.data?.data || staffResponse.data || [],
        })
      })
      .catch((err) => {
        setCreateError(apiErrorMessage(err, 'Failed to load assignment choices. Please close this dialog and retry.'))
      })
      .finally(() => setEditOptionsLoading(false))
  }

  const closeCreateModal = () => {
    if (createSaving) return
    setCreateOpen(false)
    setCreateError('')
  }

  const handleCreateChange = (event) => {
    const { name, value } = event.target
    setCreateForm((current) => ({
      ...current,
      [name]: value,
      ...(name === 'batch_id' ? { representative_ids: [] } : {}),
    }))

    if (!isDean && name === 'batch_id' && value) {
      setCreateRepsLoading(true)
      api.get('/batch-representatives', {
        params: { batch_id: value, active_only: 1, eligible_only: 1 },
      })
        .then((response) => setCreateReps(response.data?.data || []))
        .catch((err) => {
          setCreateReps([])
          setCreateError(apiErrorMessage(err, 'Failed to load batch representatives. Please select the batch again to retry.'))
        })
        .finally(() => setCreateRepsLoading(false))
    } else if (name === 'batch_id') {
      setCreateReps([])
    }
  }

  const toggleCreateRepresentative = (representativeId) => {
    setCreateForm((current) => ({
      ...current,
      representative_ids: current.representative_ids.includes(representativeId)
        ? current.representative_ids.filter((id) => id !== representativeId)
        : [...current.representative_ids, representativeId],
    }))
  }

  const saveCreate = async (event) => {
    event.preventDefault()
    setCreateSaving(true)
    setCreateError('')

    try {
      const response = await api.post('/batch-modules', {
        batch_id: Number(createForm.batch_id),
        module_id: Number(createForm.module_id),
        start_date: createForm.start_date,
        end_date: createForm.end_date,
        chair_id: createForm.chair_id ? Number(createForm.chair_id) : null,
        deputy_chair_id: Number(createForm.deputy_chair_id) || null,
        co_chair_id: createForm.co_chair_id ? Number(createForm.co_chair_id) : null,
        status: 'draft',
        ...(!isDean ? { representative_ids: createForm.representative_ids } : {}),
      })
      const created = response.data?.data
      if (created) {
        setItems((current) => [{
          ...created,
          status: normalizeStatus(created.status),
          batch: created.batch || editOptions?.batches?.find((batch) => Number(batch.id) === Number(created.batch_id)),
          module: created.module || editOptions?.modules?.find((module) => Number(module.id) === Number(created.module_id)),
          chair: created.chair || editOptions?.staff?.find((staffMember) => Number(staffMember.id) === Number(created.chair_id)),
          co_chair: created.co_chair || created.coChair || editOptions?.staff?.find((staffMember) => Number(staffMember.id) === Number(created.co_chair_id)),
        }, ...current])
      }
      setCreateOpen(false)
      setMessage(response.data?.message || 'Batch module created successfully.')
    } catch (err) {
      setCreateError(apiErrorMessage(err, 'Failed to create batch module. Please try again.'))
    } finally {
      setCreateSaving(false)
    }
  }

  const openEditModal = (item) => {
    if (!isAdmin) return
    setEditTarget(item)
    setEditError('')
    setEditForm({
      batch_id: item.batch_id || '',
      module_id: item.module_id || '',
      start_date: String(item.start_date || '').slice(0, 10),
      end_date: String(item.end_date || '').slice(0, 10),
      chair_id: item.chair_id || '',
      deputy_chair_id: item.deputy_chair_id || '',
      co_chair_id: item.co_chair_id || item.coChair?.id || item.co_chair?.id || '',
      status: item.status || 'draft',
      representative_ids: (item.representatives || []).map((rep) => Number(rep.id)),
    })

    if (editOptions) return

    setEditOptionsLoading(true)
    setEditOptions({
      batches: item.batch ? [item.batch] : [],
      modules: item.module ? [item.module] : [],
      staff: [item.chair, item.coChair || item.co_chair].filter(Boolean),
    })

    Promise.all([
      api.get('/batches'),
      api.get('/modules?all=1'),
      getStaffOptions('/staff-options?eligibility=staff'),
    ])
      .then(([batchesResponse, modulesResponse, staffResponse]) => {
        setEditOptions({
          batches: batchesResponse.data?.data || batchesResponse.data || [],
          modules: modulesResponse.data?.data || modulesResponse.data || [],
          staff: staffResponse.data?.data || staffResponse.data || [],
        })
      })
      .catch((err) => {
        setEditError(apiErrorMessage(err, 'Some edit options could not be loaded. Please close this dialog and retry.'))
        setEditOptions(null)
      })
      .finally(() => setEditOptionsLoading(false))
  }

  const handleEditChange = (event) => {
    const { name, value } = event.target
    setEditForm((current) => ({ ...current, [name]: value, ...(name === 'batch_id' ? { representative_ids: [] } : {}) }))
  }

  const saveEdit = async (event) => {
    event.preventDefault()
    if (!editTarget) return

    setEditSaving(true)
    setEditError('')

    try {
      const response = await api.put(`/batch-modules/${editTarget.id}`, {
        batch_id: Number(editForm.batch_id),
        module_id: Number(editForm.module_id),
        start_date: editForm.start_date || null,
        end_date: editForm.end_date || null,
        chair_id: editForm.chair_id ? Number(editForm.chair_id) : null,
        deputy_chair_id: Number(editForm.deputy_chair_id) || null,
        co_chair_id: editForm.co_chair_id ? Number(editForm.co_chair_id) : null,
        ...(!isDean ? { status: editForm.status } : {}),
        ...(!isDean ? { representative_ids: editForm.representative_ids } : {}),
      })
      const updated = response.data?.data

      if (updated) {
        setItems((currentItems) => currentItems.map((item) => (
          Number(item.id) === Number(updated.id)
            ? {
                ...item,
                ...updated,
                status: normalizeStatus(updated.status),
                batch: updated.batch || editOptions?.batches?.find((batch) => Number(batch.id) === Number(updated.batch_id)) || item.batch,
                module: updated.module || editOptions?.modules?.find((module) => Number(module.id) === Number(updated.module_id)) || item.module,
                chair: updated.chair || editOptions?.staff?.find((staffMember) => Number(staffMember.id) === Number(updated.chair_id)) || item.chair,
                co_chair: updated.co_chair || updated.coChair || editOptions?.staff?.find((staffMember) => Number(staffMember.id) === Number(updated.co_chair_id)) || item.co_chair,
              }
            : item
        )))
      }

      setEditTarget(null)
      setMessage(response.data?.message || 'Batch module updated successfully.')
    } catch (err) {
      setEditError(apiErrorMessage(err, 'Failed to update batch module. Please try again.'))
    } finally {
      setEditSaving(false)
    }
  }

  const openConfirmation = (type, item) => {
    const isActive = isBatchModuleActive(item)
    const isDelete = type === 'delete'

    setConfirmError('')
    setConfirmModal({
      open: true,
      type,
      item,
      title: isDelete
        ? 'Delete Batch Module'
        : isActive
          ? 'Disable Batch Module'
          : 'Enable Batch Module',
      message: isDelete
        ? 'Delete this batch-module assignment and its related timetable classes? This cannot be undone.'
        : `Are you sure you want to ${isActive ? 'disable' : 'enable'} this batch-module assignment?`,
    })
  }

  const closeConfirmation = () => {
    if (actionLoading) return
    setConfirmError('')
    setConfirmModal({ open: false, type: '', item: null, title: '', message: '' })
  }

  const executeConfirmation = async () => {
    const { type, item } = confirmModal
    if (!item || !type) return
    if (type === 'toggle' && (!isAdmin || !item.module)) return

    setActionLoading(true)
    setConfirmError('')
    setError('')
    setMessage('')

    try {
      if (type === 'delete') {
        await api.delete(`/batch-modules/${item.id}`)
        await loadData()
        setMessage('Batch module deleted successfully.')
      } else {
        const isActive = isBatchModuleActive(item)
        await api.patch(`/batch-modules/${item.id}`, { is_active: !isActive })
        setItems((currentItems) =>
          currentItems.map((assignment) =>
            Number(assignment.id) === Number(item.id)
              ? { ...assignment, is_active: !isActive }
              : assignment
          )
        )
        setMessage(`Batch module ${isActive ? 'disabled' : 'enabled'} successfully.`)
      }

      setConfirmModal({ open: false, type: '', item: null, title: '', message: '' })
    } catch (err) {
      setConfirmError(apiErrorMessage(err, type === 'delete'
        ? 'Failed to delete batch module. Please try again.'
        : 'Failed to update module status. Please try again.'))
    } finally {
      setActionLoading(false)
    }
  }

  const keyword = search.trim().toLowerCase()
  const filteredItems = items.filter((item) => {
    if (!matchesList(item)) return false
    if (!keyword) return true

    const chairName = item.chair
      ? `${item.chair.title || ''} ${item.chair.first_name || ''} ${item.chair.last_name || ''}`
      : ''
    const searchableText = [
      item.batch?.batch_number,
      item.module?.code,
      item.module?.name,
      item.module?.phase?.name,
      chairName,
      item.deputy_chair?.first_name, item.deputy_chair?.last_name,
      item.start_date,
      item.end_date,
      normalizeStatus(item.status),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    return searchableText.includes(keyword)
  })
  const { totalItems, totalPages, safeCurrentPage, firstItem, lastItem, paginated: paginatedItems } = paginateItems(filteredItems, currentPage, itemsPerPage)


  return (
    <Layout>
      <div className="min-h-screen bg-slate-50">
        <div className="batch-modules-page mx-auto w-full max-w-[1600px] p-3 sm:p-5 md:p-6 lg:p-8">
          <div className="mb-6">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#7A0019] text-white shadow-sm sm:h-12 sm:w-12">
                  <BatchModuleIcon />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-slate-800 sm:text-2xl lg:text-3xl">
                    Manage Module
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                    Assign module conveners to batches and manage their timetables.
                  </p>
                </div>
              </div>

              <div className="flex w-full gap-2 sm:w-auto">
                <Button
                  type="button"
                  onClick={loadData}
                  disabled={loading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none sm:px-4"
                >
                  <RefreshIcon spinning={loading} />
                  <span>Refresh</span>
                </Button>
            {canCreateAssignment && (
              <Button
                type="button"
                onClick={openCreateModal}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#7A0019] px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#620015] sm:flex-none sm:px-4"
              >
                <PlusIcon />
                <span>Create Batch Module</span>
              </Button>
            )}
              </div>
            </div>
          </div>

          <ErrorAlert message={error} autoFocus={false} className="mb-5" />

        <><FilterPanel><FilterBar pageSize={itemsPerPage} rowOptions={[10, 20, 50, 100, 0]} onPageSizeChange={(size) => { setItemsPerPage(size); setCurrentPage(1) }} search={search} onSearchChange={setSearch} placeholder="Search batch, module, convener, or status..." filters={listFilters} onReset={() => { setSearch(''); resetListFilters() }} /></FilterPanel><Card className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:rounded-2xl">
        <div className="border-b border-slate-200 px-4 py-2 sm:px-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-800 sm:text-lg">
                Batch Module Assignments
              </h2>
              <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                {filteredItems.length} matching assignment{filteredItems.length !== 1 ? 's' : ''}
              </p>
            </div>
            
          </div>
        </div>
        {loading ? <LoadingPanel /> : (
              <Table stackOnOverflow={false} aria-label="Batch module assignments" className="w-full min-w-[900px] text-left text-sm">

                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Batch
                    </th>

                    <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Module
                    </th>

                    {!isTimetableManager && (
                      <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Module Convener
                      </th>
                    )}

                    {!isTimetableManager && (
                      <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Start
                      </th>
                    )}

                    {!isTimetableManager && (
                      <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                        End
                      </th>
                    )}

                    <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Assigned Representatives
                    </th>
                    <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={isTimetableManager ? 4 : 7}
                        className="px-5 py-10 text-center text-sm text-slate-500"
                      ><EmptyState>{search.trim()
                          ? 'No matching batch modules found.'
                          : 'No batch modules found.'}</EmptyState></td></tr>
                  ) : (
                    paginatedItems.map((item) => {
                      const moduleIsActive = isBatchModuleActive(item)
                      return (
                        <tr
                          key={item.id}
                          className="transition hover:bg-slate-50"
                        >

                          {/* BATCH */}
                          <td className="px-5 py-4 align-top">
                            <div className="text-sm font-medium text-slate-800">
                              {item.batch?.batch_number ?? '-'}
                            </div>
                          </td>

                          {/* MODULE */}
                          <td className="px-5 py-4 align-top">
                            <div className="text-sm font-medium text-slate-800">
                              {item.module?.code ||
                                `Module #${item.module_id}`}
                            </div>

                            <div className="mt-1 text-xs text-slate-500">
                              {withPhase(item.module?.name || '-', item.module)}
                            </div>
                          </td>

                          {/* MODULE CONVENER */}
                          {!isTimetableManager && (
                            <td className="px-5 py-4 align-top text-sm text-slate-600">
                              {item.chair
                                ? `${item.chair.title || ''} ${
                                    item.chair.first_name || ''
                                  } ${
                                    item.chair.last_name || ''
                                  }`.trim()
                                : '-'}
                              {item.deputy_chair && <div className="mt-1 text-xs text-slate-500">
                                Co-chair { [item.deputy_chair.title, item.deputy_chair.first_name, item.deputy_chair.last_name].filter(Boolean).join(' ') }
                              </div>}
                            </td>
                          )}

                          {/* START */}
                          {!isTimetableManager && (
                            <td className="px-5 py-4 align-top text-sm text-slate-600">
                              {formatDate(item.start_date)}
                            </td>
                          )}

                          {/* END */}
                          {!isTimetableManager && (
                            <td className="px-5 py-4 align-top text-sm text-slate-600">
                              {formatDate(item.end_date)}
                            </td>
                          )}

                          {/* ACTIONS */}
                          <td className="px-5 py-4 align-top">
                            {item.representatives?.length ? (
                              <div className="flex max-w-64 flex-wrap gap-2">
                                {item.representatives.map((rep) => (
                                  <span key={rep.id} className="rounded-lg bg-[#7A0019]/10 px-2.5 py-1 text-xs font-medium text-[#7A0019]">
                                    {rep.name || rep.student_id || `Representative #${rep.id}`}
                                  </span>
                                ))}
                              </div>
                            ) : <span className="text-xs text-slate-400">No representatives assigned</span>}
                          </td>
                          <td className="px-5 py-4 align-top">
                            <div className="flex items-center justify-end gap-1">
                              <Button type="button" onClick={() => navigate(`/batch-modules/${item.id}/timetable`)} title="View module classes" aria-label={`View classes for ${item.module?.code || 'this module'}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-[#7A0019] transition hover:bg-[#7A0019]/5"><BatchModuleIcon /></Button>
                              {(canManageAssignment || isChair) && (
                                <Button
                                  type="button"
                                  onClick={() => isChair ? navigate(`/batch-modules/${item.id}/edit`) : openEditModal(item)}
                                  title="Edit module assignment"
                                  aria-label="Edit module assignment"
                                  className="flex h-9 w-9 items-center justify-center rounded-lg text-blue-600 transition hover:bg-blue-50"
                                >
                                  <EditIcon />
                                </Button>
                              )}
                              {isAdmin && (
                                <Button type="button" onClick={() => openConfirmation('toggle', item)}
                                  title={moduleIsActive ? 'Disable batch module' : 'Enable batch module'}
                                  aria-label={moduleIsActive ? 'Disable batch module' : 'Enable batch module'}
                                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                                    moduleIsActive
                                      ? 'text-orange-600 hover:bg-orange-50'
                                      : 'text-green-600 hover:bg-green-50'
                                  }`}
                                >
                                  <PowerIcon />
                                </Button>
                              )}
                              {canManageAssignment && (
                                <Button type="button" onClick={() => openConfirmation('delete', item)}
                                  title="Delete module assignment"
                                  aria-label="Delete module assignment"
                                  className="flex h-9 w-9 items-center justify-center rounded-lg text-red-600 transition hover:bg-red-50"
                                >
                                  <DeleteIcon />
                                </Button>
                              )}

                         

                            </div>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>

              </Table>
        )}
        {!loading && totalItems > 0 && (
          <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-xs text-slate-500 sm:text-sm">
              Showing <span className="font-semibold text-slate-700">{firstItem}</span> to{' '}
              <span className="font-semibold text-slate-700">{lastItem}</span> of{' '}
              <span className="font-semibold text-slate-700">{totalItems}</span> assignments
            </p>
            {itemsPerPage !== 0 && totalPages > 1 && (
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                  disabled={safeCurrentPage === 1}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </Button>
                <span className="px-2 py-2 text-xs font-medium text-slate-500">
                  Page {safeCurrentPage} of {totalPages}
                </span>
                <Button
                  type="button"
                  onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                  disabled={safeCurrentPage === totalPages}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        )}
        </Card></>
        </div>
        {createOpen && (
          <div
            className="fixed inset-0 z-[9997] flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-sm"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeCreateModal()
            }}
          >
            <Card
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-batch-module-title"
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
                <div>
                  <h2 id="create-batch-module-title" className="text-lg font-bold text-slate-800 sm:text-xl">
                    Assign Module Convener
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                    Assign a module to a batch and select its staff.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={closeCreateModal}
                  disabled={createSaving}
                  aria-label="Close assignment dialog"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-2xl leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                >
                  ×
                </Button>
              </div>

              

              {editOptionsLoading && (
                <p className="px-5 pt-4 text-xs text-slate-500 sm:px-6">
                  Loading available choices...
                </p>
              )}

              <form onSubmit={saveCreate} className="space-y-4 p-5 sm:p-6">
                <ErrorAlert message={createError} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="create-batch-id" className="mb-1.5 block text-sm font-medium text-slate-700">
                      Batch <span className="text-red-600">*</span>
                    </label>
                    <Select
                      id="create-batch-id"
                      name="batch_id"
                      value={createForm.batch_id}
                      onChange={handleCreateChange}
                      required
                      disabled={createSaving}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    >
                      <option value="">Select batch</option>
                      {(editOptions?.batches || []).filter((batch) => !batch.is_completed).map((batch) => (
                        <option key={batch.id} value={batch.id}>{batch.batch_number ?? '-'}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label htmlFor="create-module-id" className="mb-1.5 block text-sm font-medium text-slate-700">
                      Module <span className="text-red-600">*</span>
                    </label>
                    <Select
                      id="create-module-id"
                      name="module_id"
                      value={createForm.module_id}
                      onChange={handleCreateChange}
                      required
                      disabled={createSaving}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    >
                      <option value="">Select module</option>
                      {(editOptions?.modules || []).filter((module) => module.is_active === true || module.is_active === 1 || module.is_active === '1').map((module) => (
                        <option key={module.id} value={module.id}>
                          {moduleLabel(module)}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label htmlFor="create-start-date" className="mb-1.5 block text-sm font-medium text-slate-700">
                      Start Date <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="create-start-date"
                      type="date"
                      name="start_date"
                      value={createForm.start_date}
                      onChange={handleCreateChange}
                      required
                      disabled={createSaving}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="create-end-date" className="mb-1.5 block text-sm font-medium text-slate-700">
                      End Date <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="create-end-date"
                      type="date"
                      name="end_date"
                      value={createForm.end_date}
                      min={createForm.start_date || undefined}
                      onChange={handleCreateChange}
                      required
                      disabled={createSaving}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />
                  </div>
                  {canManageAssignment && (
                    <StaffSearchSelect id="create-chair-id"
                      label="Module Convener"
                      value={createForm.chair_id}
                      options={(editOptions?.staff || []).filter((person) => person.eligible_roles?.includes(4))}
                      onChange={(value) => setCreateForm((current) => ({ ...current, chair_id: value }))}
                      required
                      disabled={createSaving}
                      placeholder="Select convener"
                    />
                  )}
                  {canManageAssignment && <StaffSearchSelect
                    id="create-deputy-chair-id"
                    label="Module Co-Chair"
                    value={createForm.deputy_chair_id}
                    options={(editOptions?.staff || []).filter((person) => person.eligible_roles?.includes(4))}
                    onChange={(value) => setCreateForm((current) => ({ ...current, deputy_chair_id: value }))}
                    disabled={createSaving}
                    placeholder="No co-chair"
                  />}
                  <StaffSearchSelect
                    id="create-co-chair-id"
                    label="Timetable Manager"
                    value={createForm.co_chair_id}
                    options={(editOptions?.staff || []).filter((person) => person.eligible_roles?.includes(5))}
                    onChange={(value) => setCreateForm((current) => ({ ...current, co_chair_id: value }))}
                    required
                    disabled={createSaving}
                    placeholder="Select timetable manager"
                  />
                </div>

                {!isDean && <div>
                  <div className="mb-2 flex items-center justify-between"><p className="text-sm font-medium text-slate-700">Batch Representatives</p>
                    {createForm.representative_ids.length > 0 && (
                      <span className="text-xs text-slate-500">{createForm.representative_ids.length} selected</span>
                    )}
                  </div>
                  {!createForm.batch_id ? (
                    <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">
                      Select a batch to load representatives.
                    </p>
                  ) : createRepsLoading ? (
                    <p className="text-sm text-slate-500">Loading representatives...</p>
                  ) : createReps.length === 0 ? (
                    <EmptyState>No active representatives for this batch.</EmptyState>
                  ) : (
                    <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                      {createReps.map((rep) => (
                        <li key={rep.id}>
                          <label className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-slate-50">
                            <input
                              type="checkbox"
                              checked={createForm.representative_ids.includes(rep.id)}
                              onChange={() => toggleCreateRepresentative(rep.id)}
                              className="mt-1 accent-[#7A0019]"
                            />
                            <span className="min-w-0">
                              <span className="block text-sm font-medium text-slate-700">{rep.student_id || rep.student_no || '-'}</span>
                              <span className="mt-0.5 block truncate text-sm text-slate-600">{rep.name}</span>
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>}

                <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    onClick={closeCreateModal}
                    disabled={createSaving}
                    className="w-full rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={createSaving || !createForm.batch_id || !createForm.module_id || !createForm.start_date || !createForm.end_date || !createForm.chair_id || !createForm.co_chair_id}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#7A0019] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#620015] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {createSaving ? 'Saving...' : 'Assign Module Convener'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}
        {editTarget && (
          <div
            className="fixed inset-0 z-[9998] flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-sm"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeEditModal()
            }}
          >
            <Card
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-batch-module-title"
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
                <div>
                  <h2 id="edit-batch-module-title" className="text-lg font-bold text-slate-800 sm:text-xl">
                    Edit Batch Module
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                    Update the batch assignment and staff details.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={closeEditModal}
                  disabled={editSaving}
                  aria-label="Close edit dialog"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-2xl leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                >
                  ×
                </Button>
              </div>

              

              {editOptionsLoading && (
                <p className="px-5 pt-4 text-xs text-slate-500 sm:px-6">
                  Loading available choices...
                </p>
              )}

              <form onSubmit={saveEdit} className="space-y-4 p-5 sm:p-6">
                <ErrorAlert message={editError} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="edit-batch-id" className="mb-1.5 block text-sm font-medium text-slate-700">
                      Batch <span className="text-red-600">*</span>
                    </label>
                    <Select
                      id="edit-batch-id"
                      name="batch_id"
                      value={editForm.batch_id}
                      onChange={handleEditChange}
                      required
                      disabled={editSaving}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    >
                      <option value="">Select batch</option>
                      {(editOptions?.batches || []).map((batch) => (
                        <option key={batch.id} value={batch.id}>{batch.batch_number ?? '-'}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label htmlFor="edit-module-id" className="mb-1.5 block text-sm font-medium text-slate-700">
                      Module <span className="text-red-600">*</span>
                    </label>
                    <Select
                      id="edit-module-id"
                      name="module_id"
                      value={editForm.module_id}
                      onChange={handleEditChange}
                      required
                      disabled={editSaving}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    >
                      <option value="">Select module</option>
                      {(editOptions?.modules || []).map((module) => (
                        <option key={module.id} value={module.id}>
                          {moduleLabel(module)}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label htmlFor="edit-start-date" className="mb-1.5 block text-sm font-medium text-slate-700">Start Date</label>
                    <input
                      id="edit-start-date"
                      type="date"
                      name="start_date"
                      value={editForm.start_date}
                      onChange={handleEditChange}
                      disabled={editSaving}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-end-date" className="mb-1.5 block text-sm font-medium text-slate-700">End Date</label>
                    <input
                      id="edit-end-date"
                      type="date"
                      name="end_date"
                      value={editForm.end_date}
                      onChange={handleEditChange}
                      disabled={editSaving}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />
                  </div>
                  <StaffSearchSelect
                    id="edit-chair-id"
                    retainedStaff={editTarget?.chair}
                    label="Module Convener"
                    value={editForm.chair_id}
                    options={(editOptions?.staff || []).filter((person) => person.eligible_roles?.includes(4))}
                    onChange={(value) => setEditForm((current) => ({ ...current, chair_id: value }))}
                    required
                    disabled={editSaving}
                    placeholder="Select convener"
                  />
                  {canManageAssignment && <StaffSearchSelect
                    id="edit-deputy-chair-id"
                    label="Module Co-Chair"
                    value={editForm.deputy_chair_id}
                    retainedStaff={editTarget?.deputy_chair}
                    options={(editOptions?.staff || []).filter((person) => person.eligible_roles?.includes(4))}
                    onChange={(value) => setEditForm((current) => ({ ...current, deputy_chair_id: value }))}
                    disabled={editSaving}
                    placeholder="No co-chair"
                  />}
                  <StaffSearchSelect
                    id="edit-co-chair-id"
                    retainedStaff={editTarget?.co_chair || editTarget?.coChair}
                    label="Timetable Manager"
                    value={editForm.co_chair_id}
                    options={(editOptions?.staff || []).filter((person) => person.eligible_roles?.includes(5))}
                    onChange={(value) => setEditForm((current) => ({ ...current, co_chair_id: value }))}
                    required
                    disabled={editSaving}
                    placeholder="Select timetable manager"
                  />
                </div>
                {!isDean && <BatchModuleRepresentatives batchId={editForm.batch_id} selectedIds={editForm.representative_ids}
                  retained={editTarget.representatives || []} disabled={editSaving}
                  onChange={(representative_ids) => setEditForm((current) => ({ ...current, representative_ids }))} />}

                <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    onClick={closeEditModal}
                    disabled={editSaving}
                    className="w-full rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={editSaving || !editForm.batch_id || !editForm.module_id || !editForm.chair_id || !editForm.co_chair_id}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#7A0019] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#620015] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {editSaving ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}
        {confirmModal.open && (
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-sm"
            onClick={closeConfirmation}
          >
            <Card
              role="dialog"
              aria-modal="true"
              aria-labelledby="batch-module-confirm-title"
              className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start gap-4 p-5 sm:p-6">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                    confirmModal.type === 'delete'
                      ? 'bg-red-50 text-red-600'
                      : isBatchModuleActive(confirmModal.item)
                        ? 'bg-orange-50 text-orange-600'
                        : 'bg-green-50 text-green-600'
                  }`}
                >
                  {confirmModal.type === 'delete' ? <DeleteIcon /> : <PowerIcon />}
                </div>
                <div className="min-w-0">
                  <h2 id="batch-module-confirm-title" className="text-lg font-semibold text-slate-800">
                    {confirmModal.title}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    {confirmModal.message}
                  </p>
                </div>
              </div>

              <div
                className={`mx-5 mb-5 flex gap-3 rounded-xl border p-3.5 text-sm sm:mx-6 ${
                  confirmModal.type === 'delete'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                <p className="leading-5">
                  {confirmModal.type === 'delete'
                    ? 'This removes the batch-module assignment and its related timetable classes.'
                    : 'This changes whether the module can be selected across all batches.'}
                </p>
              </div>

              <ErrorAlert message={confirmError} className="mx-5 mb-5 sm:mx-6" />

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
                  onClick={executeConfirmation}
                  disabled={actionLoading}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto ${
                    confirmModal.type === 'delete'
                      ? 'bg-red-600 hover:bg-red-700'
                      : isBatchModuleActive(confirmModal.item)
                        ? 'bg-orange-600 hover:bg-orange-700'
                        : 'bg-green-600 hover:bg-green-700'
                  }`}
                >
                  {actionLoading ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                      Processing...
                    </>
                  ) : confirmModal.type === 'delete' ? (
                    'Delete Assignment'
                  ) : isBatchModuleActive(confirmModal.item) ? (
                    'Disable Batch Module'
                  ) : (
                    'Enable Batch Module'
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

export default BatchModules
