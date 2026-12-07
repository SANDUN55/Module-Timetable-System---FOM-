import { useEffect, useRef, useState } from 'react'
import api from '../api/axios'
import Layout from '../components/Layout'
import Table from '../components/ui/Table'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import FilterPanel from '../components/ui/FilterPanel'
import FilterBar from '../components/ui/FilterBar'
import EmptyState from '../components/ui/EmptyState'
import { LoadingPanel } from '../components/ui/Skeleton'
import { EditIcon, DeleteIcon, PlusIcon, RefreshIcon, PowerIcon } from '../components/icons/ManagementIcons'
import { apiErrorMessage } from '../utils/apiErrors'
import { useFeedbackState } from '../utils/feedback'
import { paginateItems, pageNumbers } from '../utils/pagination'

const empty = { code: '', name: '', order: '', is_active: true }

function PhaseStatus({ active }) {
  return <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${active ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-600'}`}>
    <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-green-500' : 'bg-slate-400'}`} />{active ? 'Active' : 'Inactive'}
  </span>
}

function PhaseDialog({ title, description, busy, onClose, children }) {
  const dialog = useRef(null)
  useEffect(() => { dialog.current.showModal() }, [])
  return <dialog ref={dialog} aria-labelledby="phase-dialog-title" aria-describedby="phase-dialog-description"
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}
    onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}
    className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border-0 bg-white p-0 text-slate-800 shadow-2xl backdrop:bg-slate-900/50 backdrop:backdrop-blur-sm">
    <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
      <div><h2 id="phase-dialog-title" className="text-lg font-bold sm:text-xl">{title}</h2><p id="phase-dialog-description" className="mt-1 text-xs text-slate-500 sm:text-sm">{description}</p></div>
      <Button type="button" size="icon" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</Button>
    </div>
    {children}
  </dialog>
}

export default function Phases() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(empty)
  const [formModal, setFormModal] = useState(null)
  const [confirmation, setConfirmation] = useState(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [formError, setFormError] = useState('')
  const [, setError] = useFeedbackState('error')
  const [, setMessage] = useFeedbackState('success')
  const [reload, setReload] = useState(0)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/phases', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setItems(Array.isArray(data.data) ? data.data : []) })
      .catch((err) => { if (!controller.signal.aborted) setError(apiErrorMessage(err, 'Could not load phases.')) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload, setError])

  const refresh = () => { setLoading(true); setReload((current) => current + 1) }
  const openForm = (item = null) => {
    setFormError('')
    setForm(item ? { code: item.code || '', name: item.name || '', order: item.order ?? '', is_active: Boolean(item.is_active) } : { ...empty })
    setFormModal({ item })
  }
  const save = async (event) => {
    event.preventDefault()
    if (busyRef.current) return
    if (!form.code.trim() || !form.name.trim()) { setFormError('Please enter a phase code and name.'); return }
    busyRef.current = true
    setBusy(true); setFormError('')
    try {
      const payload = { ...form, code: form.code.trim(), name: form.name.trim(), order: form.order === '' ? null : Number(form.order) }
      if (formModal.item) await api.put('/phases/' + formModal.item.id, payload)
      else await api.post('/phases', payload)
      setFormModal(null)
      setMessage(formModal.item ? 'Phase updated successfully.' : 'Phase created successfully.')
      refresh()
    } catch (err) { setFormError(apiErrorMessage(err, 'Could not save phase.')) }
    finally { busyRef.current = false; setBusy(false) }
  }
  const executeAction = async () => {
    if (busyRef.current || !confirmation) return
    busyRef.current = true
    setBusy(true)
    try {
      const { type, item } = confirmation
      if (type === 'delete') await api.delete('/phases/' + item.id)
      else await api.put('/phases/' + item.id, { is_active: !item.is_active })
      setMessage(type === 'delete' ? 'Phase deleted successfully.' : `Phase ${item.is_active ? 'disabled' : 'enabled'} successfully.`)
      setConfirmation(null)
      refresh()
    } catch (err) { setError(apiErrorMessage(err, 'Could not update phase.')) }
    finally { busyRef.current = false; setBusy(false) }
  }

  const query = search.trim().toLowerCase()
  const filtered = items.filter((item) => (status === 'all' || Boolean(item.is_active) === (status === 'active')) &&
    [item.code, item.name, item.order].some((value) => String(value ?? '').toLowerCase().includes(query)))
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || String(a.code).localeCompare(String(b.code)))
  const pagination = paginateItems(filtered, page, pageSize)
  const actions = (item, mobile = false) => <div className={`flex gap-2 ${mobile ? 'mt-4 flex-wrap' : 'justify-end'}`}>
    <Button type="button" size={mobile ? undefined : 'icon'} variant="blue" title="Edit phase" aria-label={`Edit ${item.name}`} disabled={busy} onClick={() => openForm(item)} className={mobile ? 'flex-1' : ''}><EditIcon />{mobile && 'Edit'}</Button>
    <Button type="button" size={mobile ? undefined : 'icon'} variant={item.is_active ? 'warning' : 'success'} title={item.is_active ? 'Disable phase' : 'Enable phase'} aria-label={`${item.is_active ? 'Disable' : 'Enable'} ${item.name}`} disabled={busy} onClick={() => setConfirmation({ type: 'toggle', item })} className={mobile ? 'flex-1' : ''}><PowerIcon />{mobile && (item.is_active ? 'Disable' : 'Enable')}</Button>
    <Button type="button" size={mobile ? undefined : 'icon'} variant="danger" title="Delete phase" aria-label={`Delete ${item.name}`} disabled={busy} onClick={() => setConfirmation({ type: 'delete', item })} className={mobile ? 'flex-1' : ''}><DeleteIcon />{mobile && 'Delete'}</Button>
  </div>

  return <Layout>
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto w-full max-w-[1600px] p-3 sm:p-5 md:p-6 lg:p-8">
        <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#7A0019] text-white shadow-sm sm:h-12 sm:w-12">
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5" /></svg>
            </div>
            <div><h1 className="text-xl font-bold text-slate-800 sm:text-2xl lg:text-3xl">Phases</h1><p className="mt-0.5 text-xs text-slate-500 sm:text-sm">Manage academic phases and their availability</p></div>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <Button type="button" disabled={loading} onClick={refresh} className="flex-1 sm:flex-none"><RefreshIcon spinning={loading} />Refresh</Button>
            <Button type="button" variant="primary" onClick={() => openForm()} className="flex-1 sm:flex-none"><PlusIcon />Create Phase</Button>
          </div>
        </header>

        <FilterPanel><FilterBar search={search} onSearchChange={(value) => { setSearch(value); setPage(1) }} placeholder="Search phases..."
          pageSize={pageSize} rowOptions={[10, 20, 50, 100, 0]} onPageSizeChange={(size) => { setPageSize(size); setPage(1) }}
          filters={[{ label: 'Status', value: status, onChange: (value) => { setStatus(value); setPage(1) }, options: [{ value: 'all', label: 'All status' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }] }]}
          onReset={() => { setSearch(''); setStatus('all'); setPage(1) }} /></FilterPanel>

        <Card className="overflow-hidden">
          <div className="border-b border-slate-200 p-4 sm:p-5"><h2 className="text-base font-semibold text-slate-800 sm:text-lg">Academic Phases</h2><p className="mt-1 text-xs text-slate-500 sm:text-sm">{filtered.length} matching phase{filtered.length !== 1 ? 's' : ''}</p></div>
          {loading ? <LoadingPanel /> : filtered.length === 0 ? <div className="flex min-h-[320px] flex-col items-center justify-center px-5 text-center">
            <EmptyState description={search || status !== 'all' ? 'Try changing your search keywords or status filter.' : 'Create your first academic phase to get started.'}>{search || status !== 'all' ? 'No matching phases' : 'No phases found'}</EmptyState>
            {!search && status === 'all' && <Button type="button" variant="primary" className="mt-5" onClick={() => openForm()}><PlusIcon />Create Phase</Button>}
          </div> : <>
            <div className="divide-y divide-slate-100 md:hidden">
              {pagination.paginated.map((item) => <div key={item.id} className="p-4">
                <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="break-words text-base font-bold text-slate-800">{item.code}</p><p className="mt-1 break-words text-xs text-slate-400">{item.name}</p></div><PhaseStatus active={item.is_active} /></div>
                <div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Display order</p><p className="mt-1 text-sm font-medium text-slate-700">{item.order ?? '—'}</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Status</p><p className="mt-1 text-sm font-medium text-slate-700">{item.is_active ? 'Available' : 'Disabled'}</p></div></div>
                {actions(item, true)}
              </div>)}
            </div>
            <div className="hidden md:block"><Table><thead><tr>{['Phase Code', 'Phase Name', 'Order', 'Status', 'Actions'].map((label) => <th key={label} className={label === 'Actions' ? 'text-right' : ''}>{label}</th>)}</tr></thead><tbody>
              {pagination.paginated.map((item) => <tr key={item.id}><td><span className="inline-flex rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-800">{item.code}</span></td><td><p className="text-sm font-semibold text-slate-800">{item.name}</p></td><td>{item.order ?? '—'}</td><td><PhaseStatus active={item.is_active} /></td><td>{actions(item)}</td></tr>)}
            </tbody></Table></div>
          </>}
          {!loading && filtered.length > 0 && <div className="border-t border-slate-200 bg-slate-50 px-4 py-4 sm:px-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-slate-500 sm:text-sm">Showing <strong className="font-semibold text-slate-700">{pagination.firstItem}</strong> to <strong className="font-semibold text-slate-700">{pagination.lastItem}</strong> of <strong className="font-semibold text-slate-700">{pagination.totalItems}</strong> phases</p><p className="text-xs text-slate-400">Sorted by display order</p></div>
            {pagination.totalPages > 1 && <div className="mt-3 flex flex-wrap justify-center gap-1 sm:justify-end">
              <Button type="button" disabled={pagination.safeCurrentPage === 1} onClick={() => setPage(pagination.safeCurrentPage - 1)}>Previous</Button>
              {pageNumbers(pagination.totalPages, pagination.safeCurrentPage).map((number, index) => number === '...' ? <span key={`gap-${index}`} className="px-2 py-2">…</span> : <Button key={number} type="button" aria-current={number === pagination.safeCurrentPage ? 'page' : undefined} variant={number === pagination.safeCurrentPage ? 'primary' : 'secondary'} onClick={() => setPage(number)}>{number}</Button>)}
              <Button type="button" disabled={pagination.safeCurrentPage === pagination.totalPages} onClick={() => setPage(pagination.safeCurrentPage + 1)}>Next</Button>
            </div>}
          </div>}
        </Card>
      </div>

      {formModal && <PhaseDialog title={formModal.item ? 'Edit Phase' : 'Create Phase'} description={formModal.item ? 'Update the phase information' : 'Add a new academic phase'} busy={busy} onClose={() => { if (!busy) setFormModal(null) }}>
        <form onSubmit={save}>
          <div className="space-y-5 p-5 sm:p-6">
            {formError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{formError}</p>}
            {[['code', 'Phase Code', 10], ['name', 'Phase Name', 100], ['order', 'Display order', null]].map(([key, label, maxLength]) => <div key={key}><label htmlFor={`phase-${key}`} className="mb-2 block text-sm font-semibold text-slate-700">{label}{key !== 'order' && <span className="ml-1 text-red-500">*</span>}</label><input id={`phase-${key}`} name={key} type={key === 'order' ? 'number' : 'text'} min={key === 'order' ? 1 : undefined} step={key === 'order' ? 1 : undefined} required={key !== 'order'} maxLength={maxLength ?? undefined} value={form[key]} disabled={busy} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100" /></div>)}
            <label className="flex cursor-pointer items-center gap-3"><input type="checkbox" checked={form.is_active} disabled={busy} onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))} className="h-4 w-4 rounded border-slate-300 accent-[#7A0019]" /><span className="text-sm font-medium text-slate-700">Active Phase</span></label>
          </div>
          <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 p-4 sm:flex-row sm:justify-end sm:p-5"><Button type="button" disabled={busy} onClick={() => setFormModal(null)}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving...' : formModal.item ? 'Update Phase' : 'Create Phase'}</Button></div>
        </form>
      </PhaseDialog>}
      {confirmation && <PhaseDialog title={`${confirmation.type === 'delete' ? 'Delete' : confirmation.item.is_active ? 'Disable' : 'Enable'} Phase`} description={`Confirm changes to ${confirmation.item.name}.`} busy={busy} onClose={() => { if (!busy) setConfirmation(null) }}>
        <div className="space-y-4 p-5 sm:p-6"><p className="text-sm leading-6 text-slate-500">{confirmation.type === 'delete' ? `Are you sure you want to delete “${confirmation.item.name}”? This action cannot be undone.` : `Are you sure you want to ${confirmation.item.is_active ? 'disable' : 'enable'} “${confirmation.item.name}”?`}</p>{confirmation.type === 'delete' && <p className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">Phases in use by academic records may not be deleted.</p>}</div>
        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 p-4 sm:flex-row sm:justify-end sm:p-5"><Button type="button" disabled={busy} onClick={() => setConfirmation(null)}>Cancel</Button><Button type="button" variant={confirmation.type === 'delete' ? 'danger' : confirmation.item.is_active ? 'warning' : 'success'} disabled={busy} onClick={executeAction}>{busy ? 'Processing...' : `${confirmation.type === 'delete' ? 'Delete' : confirmation.item.is_active ? 'Disable' : 'Enable'} Phase`}</Button></div>
      </PhaseDialog>}
    </div>
  </Layout>
}
