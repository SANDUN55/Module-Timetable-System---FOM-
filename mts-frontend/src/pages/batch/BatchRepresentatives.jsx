import { PowerIcon } from '../../components/icons/ManagementIcons'
import { Link } from 'react-router-dom'
import Select from '../../components/ui/Select'
import FilterPanel from '../../components/ui/FilterPanel'
import Table from '../../components/ui/Table'
import EmptyState from '../../components/ui/EmptyState'
import FilterBar from '../../components/ui/FilterBar'
import { LoadingPanel } from '../../components/ui/Skeleton'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import AnimatedNumber from '../../components/ui/AnimatedNumber'
import { useFeedbackState } from '../../utils/feedback'
import { useEffect, useMemo, useState } from 'react'
import api from '../../api/axios'
import Layout from '../../components/Layout'
import useAuth from '../../hooks/useAuth'

const GraduationIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 10 12 5 2 10l10 5 10-5Z" />
    <path d="M6 12v5c3 2 9 2 12 0v-5" />
    <path d="M22 10v6" />
  </svg>
)

const PlusIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </svg>
)

const RefreshIcon = ({ spinning = false }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={spinning ? 'animate-spin' : ''}>
    <path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 5v4h4" />
    <path d="M4 13a8.1 8.1 0 0 0 15.5 2M20 19v-4h-4" />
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





function BatchRepresentatives() {
  const { hasPermission } = useAuth()
  const canRegister = hasPermission('users.view') && hasPermission('users.create')
  const [items, setItems] = useState([])
  const [batches, setBatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [, setError] = useFeedbackState('error')
  const [message, setMessage] = useFeedbackState('success')
  const [filterBatch, setFilterBatch] = useState('')
  const [filterStatus, setFilterStatus] = useState('all')
  const [search, setSearch] = useState('')
  const [itemsPerPage, setItemsPerPage] = useState(10)
  const [currentPage, setCurrentPage] = useState(1)

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)
  const [confirmModal, setConfirmModal] = useState({ open: false, type: '', row: null })
  const [form, setForm] = useState({
    batch_id: '',
    name: '',
    email: '',
    phone: '',
    student_id: '',
    is_active: true,
  })

  const loadBatches = async () => {
    try {
      const response = await api.get('/batches')
      setBatches(response.data?.data || [])
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load batches.')
    }
  }

  const loadData = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await api.get('/batch-representatives')
      setItems(response.data?.data || [])
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load representatives.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadBatches()
  }, [])

  useEffect(() => {
    loadData()
  }, [])

  useEffect(() => {
    if (!message) return undefined
    const timeoutId = window.setTimeout(() => setMessage(''), 2500)
    return () => window.clearTimeout(timeoutId)
  }, [message, setMessage])

  useEffect(() => {
    setCurrentPage(1)
  }, [filterBatch, filterStatus, search])

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase()
    return items.filter((row) => {
      const matchesBatch = !filterBatch || String(row.batch_id) === String(filterBatch)
      const matchesStatus = filterStatus === 'all' || (filterStatus === 'active' ? row.is_active : !row.is_active)
      const searchableText = [
        row.name,
        row.email,
        row.phone,
        row.student_id,
        row.batch?.batch_number,
        row.batch?.academic_year,
      ].filter(Boolean).join(' ').toLowerCase()
      return matchesBatch && matchesStatus && (!query || searchableText.includes(query))
    })
  }, [items, filterBatch, filterStatus, search])

  const totalItems = filteredItems.length
  const totalPages = itemsPerPage === 0 ? 1 : Math.ceil(totalItems / itemsPerPage)
  const safeCurrentPage = Math.min(currentPage, totalPages || 1)
  const startIndex = itemsPerPage === 0 ? 0 : (safeCurrentPage - 1) * itemsPerPage
  const endIndex = itemsPerPage === 0 ? totalItems : startIndex + itemsPerPage
  const paginatedItems = itemsPerPage === 0 ? filteredItems : filteredItems.slice(startIndex, endIndex)
  const firstItem = totalItems === 0 ? 0 : startIndex + 1
  const lastItem = itemsPerPage === 0 ? totalItems : Math.min(endIndex, totalItems)
  const activeCount = items.filter((row) => row.is_active).length
  const inactiveCount = items.length - activeCount

  const openEdit = (row) => {
    setEditing(row)
    setForm({
      batch_id: row.batch_id || '',
      name: row.name || '',
      email: row.email || '',
      phone: row.phone || '',
      student_id: row.student_id || '',
      is_active: row.is_active ?? true,
    })
    setShowForm(true)
  }

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const payload = {
        ...form,
        batch_id: Number(form.batch_id),
      }
      let response
      if (editing) {
        response = await api.put(`/batch-representatives/${editing.id}`, payload)
        const updated = response.data?.data
        setItems((current) => current.map((row) => row.id === editing.id ? { ...row, ...updated } : row))
        setMessage('Representative updated successfully.')
      } else {
        response = await api.post('/batch-representatives', payload)
        const created = response.data?.data
        if (created) setItems((current) => [created, ...current])
        setMessage('Representative assigned successfully.')
      }
      setShowForm(false)
    } catch (err) {
      setError(
        err.response?.data?.message ||
        Object.values(err.response?.data?.errors || {})?.[0]?.[0] ||
        'Save failed'
      )
    } finally {
      setSaving(false)
    }
  }

  const openConfirmation = (type, row) => setConfirmModal({ open: true, type, row })

  const closeConfirmation = () => {
    if (actionLoading) return
    setConfirmModal({ open: false, type: '', row: null })
  }

  const executeAction = async () => {
    const { type, row } = confirmModal
    if (!row || !type) return
    setActionLoading(true)
    setError('')
    try {
      if (type === 'delete') {
        await api.delete(`/batch-representatives/${row.id}`)
        setItems((current) => current.filter((item) => item.id !== row.id))
        setMessage('Representative removed successfully.')
      } else {
        const updatedActive = !row.is_active
        const response = await api.put(`/batch-representatives/${row.id}`, {
          is_active: updatedActive,
        })
        const updated = response.data?.data || { ...row, is_active: updatedActive }
        setItems((current) => current.map((item) => item.id === row.id ? { ...item, ...updated } : item))
        setMessage(updatedActive ? 'Representative enabled successfully.' : 'Representative disabled successfully.')
      }
      setConfirmModal({ open: false, type: '', row: null })
    } catch (err) {
      setError(err.response?.data?.message || (type === 'delete' ? 'Delete failed.' : 'Status update failed.'))
      setConfirmModal({ open: false, type: '', row: null })
    } finally {
      setActionLoading(false)
    }
  }

  return (
    <Layout>
      <div className="min-h-screen bg-slate-50">
        <div className="mx-auto w-full max-w-[1600px] p-3 sm:p-5 md:p-6 lg:p-8">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#7A0019] text-white shadow-sm sm:h-12 sm:w-12">
                <GraduationIcon />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-800 sm:text-2xl lg:text-3xl">Batch Representatives</h1>
                <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">Manage representative details and batch access</p>
              </div>
            </div>
            <div className="flex w-full gap-2 sm:w-auto">
              <Button
                type="button"
                onClick={loadData}
                disabled={loading}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50 sm:flex-none sm:px-4"
              >
                <RefreshIcon spinning={loading} />
                <span>Refresh</span>
              </Button>
              {canRegister ? <Button
                type="button"
                as={Link} to="/users?register=representative"
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#7A0019] px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#620015] sm:flex-none sm:px-4"
              >
                <PlusIcon />
                <span>Register representative</span>
              </Button> : <p className="self-center text-sm text-slate-500">Contact a Super Admin to register a representative account.</p>}
            </div>
          </div>

          
          

          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
            <Card artwork className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <p className="text-xs font-medium text-slate-500 sm:text-sm">Total Representatives</p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-slate-800 sm:text-3xl" value={items.length} />
            </Card>
            <Card artwork className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <p className="text-xs font-medium text-slate-500 sm:text-sm">Active</p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-green-600 sm:text-3xl" value={activeCount} />
            </Card>
            <Card artwork className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:col-span-2 sm:p-5 md:col-span-1">
              <p className="text-xs font-medium text-slate-500 sm:text-sm">Inactive</p>
              <AnimatedNumber className="mt-1 text-2xl font-bold text-slate-500 sm:text-3xl" value={inactiveCount} />
            </Card>
          </div>

          <><FilterPanel><FilterBar pageSize={itemsPerPage} rowOptions={[10, 20, 50, 100, 0]} onPageSizeChange={(size) => { setItemsPerPage(size); setCurrentPage(1) }} search={search} onSearchChange={setSearch} placeholder="Search name, ID, email, phone..." filters={[
                    { label: 'Batch', value: filterBatch, defaultValue: '', onChange: setFilterBatch, options: [{ value: '', label: 'All batches' }, ...batches.map((batch) => ({ value: String(batch.id), label: `Batch ${batch.batch_number ?? batch.code ?? batch.id}` }))] },
                    { label: 'Status', value: filterStatus, onChange: setFilterStatus, options: [{ value: 'all', label: 'All statuses' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }] },
                  ]} onReset={() => { setSearch(''); setFilterBatch(''); setFilterStatus('all'); setCurrentPage(1) }} /></FilterPanel><Card className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:rounded-2xl">
            <div className="border-b border-slate-200 p-4 sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-800 sm:text-lg">Representative Directory</h2>
                  <p className="mt-1 text-xs text-slate-500 sm:text-sm">{totalItems} matching representative{totalItems !== 1 ? 's' : ''}</p>
                </div>
                
              </div>
            </div>

            {loading ? <LoadingPanel /> : (
              <div className="overflow-x-auto">
                <Table className="w-full min-w-[950px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      {['Batch', 'Name', 'Email', 'Phone', 'Student ID', 'Status'].map((heading) => <th key={heading} className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">{heading}</th>)}
                      <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedItems.length === 0 ? (
                      <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500"><EmptyState>{search || filterBatch || filterStatus !== 'all' ? 'No matching representatives found.' : 'No representatives found.'}</EmptyState></td></tr>
                    ) : paginatedItems.map((row) => (
                      <tr key={row.id} className="transition hover:bg-slate-50">
                        <td className="px-5 py-4 align-top font-medium text-slate-800">{row.batch?.batch_number ?? '-'}</td>
                        <td className="px-5 py-4 align-top font-medium text-slate-800">{row.name}</td>
                        <td className="px-5 py-4 align-top text-slate-600">{row.email || '-'}</td>
                        <td className="px-5 py-4 align-top text-slate-600">{row.phone || '-'}</td>
                        <td className="px-5 py-4 align-top text-slate-600">{row.student_id || '-'}</td>
                        <td className="px-5 py-4 align-top">
                          <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${row.is_active ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-600'}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${row.is_active ? 'bg-green-500' : 'bg-slate-400'}`} />
                            {row.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-5 py-4 align-top">
                          <div className="flex items-center justify-end gap-1">
                            <Button type="button" onClick={() => openEdit(row)} title="Edit representative" aria-label={`Edit ${row.name}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-blue-600 transition hover:bg-blue-50"><EditIcon /></Button>
                            <Button type="button" onClick={() => openConfirmation('toggle', row)} title={row.is_active ? 'Disable representative' : 'Enable representative'} aria-label={row.is_active ? `Disable ${row.name}` : `Enable ${row.name}`} className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${row.is_active ? 'text-orange-600 hover:bg-orange-50' : 'text-green-600 hover:bg-green-50'}`}><PowerIcon /></Button>
                            <Button type="button" onClick={() => openConfirmation('delete', row)} title="Delete representative" aria-label={`Delete ${row.name}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-red-600 transition hover:bg-red-50"><DeleteIcon /></Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
            {!loading && totalItems > 0 && (
              <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <p className="text-xs text-slate-500 sm:text-sm">Showing <span className="font-semibold text-slate-700">{firstItem}</span> to <span className="font-semibold text-slate-700">{lastItem}</span> of <span className="font-semibold text-slate-700">{totalItems}</span> representatives</p>
                {itemsPerPage !== 0 && totalPages > 1 && <div className="flex justify-end gap-2">
                  <Button type="button" onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} disabled={safeCurrentPage === 1} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40">Previous</Button>
                  <span className="px-2 py-2 text-xs font-medium text-slate-500">Page {safeCurrentPage} of {totalPages}</span>
                  <Button type="button" onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))} disabled={safeCurrentPage === totalPages} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40">Next</Button>
                </div>}
              </div>
            )}
          </Card></>
        </div>

        {showForm && (
          <div
            className="fixed inset-0 z-[9998] flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-sm"
            onClick={(event) => { if (event.target === event.currentTarget && !saving) setShowForm(false) }}
          >
            <Card className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
                <div>
                  <h2 className="text-lg font-bold text-slate-800 sm:text-xl">
                    {editing ? 'Edit Representative' : 'Assign Representative'}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 sm:text-sm">Representative details and batch assignment</p>
                </div>
                <Button type="button" onClick={() => setShowForm(false)} disabled={saving} aria-label="Close dialog" className="flex h-9 w-9 items-center justify-center rounded-lg text-2xl leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50">×</Button>
              </div>
              <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Batch <span className="text-red-600">*</span></label>
                  <Select
                    name="batch_id"
                    value={form.batch_id}
                    onChange={handleChange}
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10"
                  >
                    <option value="">Select batch</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.batch_number ?? '-'} – {b.academic_year}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Name <span className="text-red-600">*</span></label>
                  <input
                    name="name"
                    value={form.name}
                    onChange={handleChange}
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Email</label>
                  <input
                    type="email"
                    name="email"
                    value={form.email}
                    onChange={handleChange}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Phone</label>
                  <input
                    name="phone"
                    value={form.phone}
                    onChange={handleChange}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Student ID</label>
                  <input
                    name="student_id"
                    value={form.student_id}
                    onChange={handleChange}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    name="is_active"
                    checked={form.is_active}
                    onChange={handleChange}
                    className="h-4 w-4 accent-[#7A0019]"
                  />
                  Active
                </label>
                <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    onClick={() => setShowForm(false)}
                    disabled={saving}
                    className="w-full rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={saving}
                    className="w-full rounded-lg bg-[#7A0019] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#620015] disabled:opacity-50 sm:w-auto"
                  >
                    {saving ? 'Saving...' : editing ? 'Update' : 'Assign'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}
        {confirmModal.open && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-sm" onClick={closeConfirmation}>
            <Card role="dialog" aria-modal="true" aria-labelledby="rep-confirm-title" className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
              <div className="flex items-start gap-4 p-5 sm:p-6">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${confirmModal.type === 'delete' ? 'bg-red-50 text-red-600' : confirmModal.row?.is_active ? 'bg-orange-50 text-orange-600' : 'bg-green-50 text-green-600'}`}>
                  {confirmModal.type === 'delete' ? <DeleteIcon /> : <PowerIcon />}
                </div>
                <div>
                  <h2 id="rep-confirm-title" className="text-lg font-semibold text-slate-800">
                    {confirmModal.type === 'delete' ? 'Delete Representative' : confirmModal.row?.is_active ? 'Disable Representative' : 'Enable Representative'}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    {confirmModal.type === 'delete'
                      ? `Remove ${confirmModal.row?.name || 'this representative'}? This action cannot be undone.`
                      : `Are you sure you want to ${confirmModal.row?.is_active ? 'disable' : 'enable'} ${confirmModal.row?.name || 'this representative'}?`}
                  </p>
                </div>
              </div>
              <div className={`mx-5 mb-5 rounded-xl border p-3.5 text-sm sm:mx-6 ${confirmModal.type === 'delete' ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                {confirmModal.type === 'delete' ? 'Deleting removes this representative record.' : 'Inactive representatives will not be available for new assignments.'}
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 p-4 sm:flex-row sm:justify-end sm:p-5">
                <Button type="button" onClick={closeConfirmation} disabled={actionLoading} className="w-full rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 sm:w-auto">Cancel</Button>
                <Button type="button" onClick={executeAction} disabled={actionLoading} className={`flex w-full items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 sm:w-auto ${confirmModal.type === 'delete' ? 'bg-red-600 hover:bg-red-700' : confirmModal.row?.is_active ? 'bg-orange-600 hover:bg-orange-700' : 'bg-green-600 hover:bg-green-700'}`}>
                  {actionLoading ? 'Processing...' : confirmModal.type === 'delete' ? 'Delete Representative' : confirmModal.row?.is_active ? 'Disable Representative' : 'Enable Representative'}
                </Button>
              </div>
            </Card>
          </div>
        )}
      </div>
    </Layout>
  )
}

export default BatchRepresentatives
