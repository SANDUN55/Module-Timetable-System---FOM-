import Select from '../components/ui/Select'
import StaffSelect from '../components/StaffSelect'
import FilterPanel from '../components/ui/FilterPanel'
import Table from '../components/ui/Table'
import Pagination from '../components/ui/Pagination'
import usePagination from '../hooks/usePagination'
import EmptyState from '../components/ui/EmptyState'
import useListFilters from '../hooks/useListFilters'
import FilterBar from '../components/ui/FilterBar'
import { LoadingPanel } from '../components/ui/Skeleton'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import AnimatedNumber from '../components/ui/AnimatedNumber'
import { useFeedbackState } from '../utils/feedback'
import { useEffect, useId, useRef, useState } from 'react'
import api from '../api/axios'
import Layout from '../components/Layout'
import useAuth from '../hooks/useAuth'
import { getRoleIds, roleLabel } from '../utils/auth'
import { useSearchParams } from 'react-router-dom'

const emptyForm = { name: '', username: '', email: '', role_ids: [], staff_id: '', title: '', first_name: '', last_name: '', department_id: '', batch_id: '', student_id: '', user_auth: 'm', password: '', password_confirmation: '' }
const accountRoles = (account) => account?.roles?.length ? account.roles : account?.role ? [account.role] : []
const isRepresentativeAccount = (account) => Boolean(account?.batch_representative) || getRoleIds(account).includes(7)
const identityName = (record, representative = false) => representative ? [record?.name, record?.student_id, record?.batch?.batch_number ? `Batch ${record.batch.batch_number}` : ''].filter(Boolean).join(' · ') : [[record?.title, record?.first_name, record?.last_name].filter(Boolean).join(' '), record?.staff_code].filter(Boolean).join(' · ')
const fieldClass = 'block h-11 w-full min-w-0 rounded-xl border border-gray-200 bg-white px-3 text-sm font-normal text-gray-900 transition focus:border-[#7A0019] focus:outline-none focus:ring-2 focus:ring-[#7A0019]/15'
const inputClass = `mt-1.5 ${fieldClass}`
const feedbackClass = 'cursor-pointer transition duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7A0019] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100'
const primaryClass = `inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#7A0019] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#600014] active:bg-[#500010] ${feedbackClass}`
const secondaryClass = `inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-100 ${feedbackClass}`
const actionClass = `inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 shadow-sm ${feedbackClass}`

function Icon({ name, className = 'h-4 w-4' }) {
  const paths = {
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    key: <><circle cx="8" cy="15" r="5" /><path d="m11.5 11.5 9-9M16 7l3 3M19 4l3 3" /></>,
    disable: <><circle cx="12" cy="12" r="9" /><path d="m6 6 12 12" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
    assign: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18m5 6 2 2 4-4" /></>,
    edit: <><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></>,
    eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
    eyeOff: <><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.5 5.3A11.7 11.7 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3.1 3.8M6.2 6.2A18 18 0 0 0 2 12s4 7 10 7a11 11 0 0 0 5.8-1.8" /></>,
  }
  return <svg aria-hidden="true" className={`shrink-0 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

function Spinner() {
  return <span aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent" />
}

function PasswordField({ label, disabled, ...props }) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const action = `${visible ? 'Hide' : 'Show'} ${props.name === 'password_confirmation' ? 'password confirmation' : 'password'}`

  return <div>
    <label htmlFor={id} className="block text-sm font-medium">{label} *</label>
    <div className="relative mt-1.5">
      <input {...props} id={id} type={visible ? 'text' : 'password'} disabled={disabled} required autoComplete="new-password" minLength={8} maxLength={255} className={`${fieldClass} pr-12 [&::-ms-reveal]:hidden`} />
      <button type="button" disabled={disabled} aria-label={action} title={action} aria-controls={id} aria-pressed={visible}
        onClick={() => setVisible((current) => !current)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-gray-500 hover:text-[#7A0019] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7A0019]/30 disabled:cursor-not-allowed">
        <Icon name={visible ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  </div>
}

const errorMessage = (error) => Object.values(error.response?.data?.errors || {}).flat().join(' ') || error.response?.data?.message || 'The request failed. Please try again.'

function StaffIdentityPicker({ value, record, accountId, required = false, disabled, onSelect, onError }) {
  const [search, setSearch] = useState('')
  const [options, setOptions] = useState([])
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(false)
  const [page, setPage] = useState(1)
  const id = 'account-staff'
  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(async () => {
      try {
        const response = await api.get('/staff', {
          params: { picker: 1, search: search.trim(), include_department: 1, page }, signal: controller.signal, timeout: 15000,
        })
        if (!controller.signal.aborted) { setOptions((previous) => page === 1 ? response.data.data || [] : [...previous, ...(response.data.data || [])]); setHasMore(Boolean(response.data.has_more)) }
      } catch (error) { if (!controller.signal.aborted) { setOptions([]); onError(errorMessage(error)) } }
      finally { if (!controller.signal.aborted) setLoading(false) }
    }, 250)
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [search, onError, page])
  const available = options
  const choices = [...(record && !available.some((item) => Number(item.id) === Number(record.id)) ? [record] : []), ...available]
  return <div className="space-y-2">
    <label htmlFor={id} className="block text-sm font-medium">Staff member{required ? ' *' : ' (optional)'}</label>
    <StaffSelect staffList={choices} id={id} required={required} aria-label="Staff member" aria-describedby={`${id}-help`} value={value} disabled={disabled}
      remoteSearch loading={loading} onLoadMore={() => { if (hasMore && !loading) { setLoading(true); setPage((current) => current + 1) } }}
      onSearchChange={(next) => { if (next !== search) { setLoading(true); setPage(1); setOptions([]); setSearch(next.slice(0, 255)) } }}
      emptyMessage={loading ? 'Searching staff...' : 'No staff found. Try another name or department.'}
      isOptionDisabled={(item) => Boolean(item.user && Number(item.user.id) !== Number(accountId))}
      optionSuffix={(item) => item.user && Number(item.user.id) !== Number(accountId) ? ' (Account exists)' : ''}
      onValueChange={(next) => onSelect(choices.find((item) => String(item.id) === next) || null)} className={fieldClass} />
    <p id={`${id}-help`} role="status" className="text-xs leading-5 text-slate-500">{loading ? 'Loading staff members...' : value ? 'This login will be linked to the selected staff member.' : 'Open the dropdown to search and select a staff member.'} {hasMore && 'Scroll for more staff or search by name or department.'}</p>
  </div>
}

export default function Users({ managerOnly = false }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const accountLabel = managerOnly ? 'timetable manager' : 'user'
  const accountsLabel = managerOnly ? 'managers' : 'users'
  const addLabel = managerOnly ? 'Add timetable manager' : 'Add user'
  const { user, logout, fetchCurrentUser } = useAuth()
  const [users, setUsers] = useState([])
  const [roles, setRoles] = useState([])
  const [batches, setBatches] = useState([])
  const [departments, setDepartments] = useState([])
  const [loading, setLoading] = useState(true)
  const [, setError] = useFeedbackState('error')
  const [, setMessage] = useFeedbackState('success')
  const [search, setSearch] = useState('')
  const { listFilters, matchesList, resetListFilters } = useListFilters(users, 'users')
  const [dialog, setDialog] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [selectedStaff, setSelectedStaff] = useState(null)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [statusTarget, setStatusTarget] = useState(null)
  const modalRef = useRef(null)
  const modalOpen = Boolean(dialog || statusTarget)
  const pending = saving || busyId !== null
  const pendingRef = useRef(false)
  const isStaffDialog = dialog?.kind === 'staff'
  const isRoleDialog = dialog?.kind === 'roles'
  const isDetailsDialog = dialog?.kind === 'details'
  const isAccountDialog = Boolean(dialog && (!dialog.target || isRoleDialog))
  const selectedRoles = roles.filter((role) => form.role_ids.map(String).includes(String(role.id)))
  const canonicalRoles = selectedRoles.map((role) => Number(role.canonical_id))
  const manualCreate = Boolean(dialog && !dialog.target && !isStaffDialog)
  const manualStaff = manualCreate && !canonicalRoles.includes(3) && canonicalRoles.some((id) => [4, 5, 6].includes(id))
  const requiresStaff = isStaffDialog || canonicalRoles.includes(3) || (!manualCreate && canonicalRoles.some((id) => [4, 5, 6].includes(id)))
  const editableDepartment = manualStaff || ((isRoleDialog || isStaffDialog) && selectedStaff && selectedStaff.directory_source_id == null)
  const formDataEndpoint = editableDepartment ? '/departments' : manualCreate && canonicalRoles.includes(7) ? '/batches' : null
  const staffAccount = form.staff_id ? users.find((item) => item.staff_id != null && Number(item.staff_id) === Number(form.staff_id)) || selectedStaff?.user : null
  const linkedAccount = isStaffDialog ? staffAccount || users.find((item) => form.username && item.username === form.username) : null
  const representativeRoleLocked = Boolean((isRoleDialog || isStaffDialog) && isRepresentativeAccount(dialog?.target || linkedAccount))
  const needsPassword = Boolean(dialog && !isDetailsDialog && !isRoleDialog && (!isStaffDialog || (!linkedAccount && form.user_auth === 'm')))

  useEffect(() => { pendingRef.current = pending }, [pending])

  useEffect(() => {
    if (!modalOpen) return
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusable = () => Array.from(modalRef.current?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)') || [])
    const initialInput = modalRef.current?.querySelector('input')
    ;(initialInput || focusable()[0])?.focus()
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !pendingRef.current) {
        setDialog(null)
        setStatusTarget(null)
        setError('')
      }
      if (event.key === 'Tab') {
        const elements = focusable()
        const first = elements[0]
        const last = elements[elements.length - 1]
        if (!first) { event.preventDefault(); return }
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      previousFocus?.focus()
    }
  }, [modalOpen, setError])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    setLoading(true)
    Promise.all([api.get('/users', { params: managerOnly ? { role: 'Timetable Manager' } : {}, signal: controller.signal }), api.get('/roles', { signal: controller.signal })])
      .then(([userResponse, roleResponse]) => {
        if (!active) return
        setUsers(userResponse.data.data || [])
        setRoles(roleResponse.data.data || [])
      })
      .catch((err) => { if (active) setError(errorMessage(err)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false; controller.abort() }
  }, [managerOnly, setError])

  useEffect(() => {
    if (managerOnly || loading || searchParams.get('register') !== 'representative') return
    const role = roles.find((item) => Number(item.canonical_id) === 7)
    if (!role) return
    setForm({ ...emptyForm, role_ids: [role.id] })
    setSelectedStaff(null)
    setDialog({ target: null, kind: 'password' })
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.delete('register')
      return next
    }, { replace: true })
  }, [managerOnly, loading, roles, searchParams, setSearchParams])

  useEffect(() => {
    const endpoint = formDataEndpoint
    if (!endpoint) return
    const controller = new AbortController()
    api.get(endpoint, { signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return
        if (endpoint === '/departments') setDepartments(response.data.data || [])
        else setBatches(response.data.data || [])
      })
      .catch((err) => { if (!controller.signal.aborted) setError(errorMessage(err)) })
    return () => controller.abort()
  }, [formDataEndpoint, setError])

  const openDialog = (target = null, kind = 'password') => {
    setForm({ ...emptyForm, role_ids: managerOnly ? roles.filter((role) => role.canonical_id === 5).map((role) => role.id) : [], user_auth: kind === 'staff' ? 'l' : target?.user_auth || 'm', ...(kind === 'details' && target ? { name: target.name || '', email: target.email || '' } : {}) })
    setError(''); setMessage(''); setSelectedStaff(null)
    setDialog({ target, kind })
  }

  const openRoleDialog = (target) => {
    if (isRepresentativeAccount(target)) { setError('Representative accounts must keep the Batch Representative role.'); return }
    setForm({ ...emptyForm, role_ids: accountRoles(target).map((role) => role.id), staff_id: target.staff_id || '', user_auth: target.user_auth || 'm', department_id: target.staff?.department_id || '' })
    setSelectedStaff(target.staff || null)
    setError(''); setMessage(''); setDialog({ target, kind: 'roles' })
  }

  const selectStaff = (record) => {
    setSelectedStaff(record)
    const account = record ? users.find((item) => Number(item.staff_id) === Number(record.id)) || record.user : null
    setForm((current) => ({ ...current, staff_id: record?.id || '', department_id: record?.department_id || '', ...(!dialog.target ? {
      username: account?.username || record?.email?.split('@')[0] || '',
      name: record ? [!manualCreate && record.title, record.first_name, record.last_name].filter(Boolean).join(' ') : '',
      title: manualCreate ? record?.title || '' : current.title,
      email: record?.email || '',
    } : {}), ...(isStaffDialog ? {
      role_ids: account ? accountRoles(account).map((role) => role.id) : current.role_ids,
      user_auth: account?.user_auth || 'l', password: '', password_confirmation: '',
    } : {}) }))
  }

  const submit = async (event) => {
    event.preventDefault()
    if (saving) return
    if (representativeRoleLocked) { setError('Representative accounts cannot be assigned another role or linked to staff.'); return }
    if (isAccountDialog && requiresStaff && !form.staff_id) {
      setError('Select the required staff record.'); return
    }
    if (isAccountDialog && form.role_ids.length === 0) { setError('Select at least one role.'); return }
    if (needsPassword && form.password !== form.password_confirmation) { setError('Passwords do not match.'); return }
    setSaving(true); setError('')
    const identity = { staff_id: form.staff_id ? Number(form.staff_id) : null }
    try {
      let response
      if (isDetailsDialog) {
        response = await api.patch(`/users/${dialog.target.id}`, { name: form.name.trim(), email: form.email.trim() })
      } else if (isRoleDialog) {
        response = await api.patch(`/users/${dialog.target.id}/roles`, { ...identity, role_ids: form.role_ids, ...(editableDepartment ? { department_id: form.department_id || null } : {}) })
      } else if (isStaffDialog) {
        response = await api.post('/users/assign-staff', { ...identity, role_ids: form.role_ids, ...(editableDepartment ? { department_id: form.department_id || null } : {}), username: form.username || undefined,
          ...(!linkedAccount ? { user_auth: form.user_auth, email: form.email.trim(), ...(needsPassword ? { password: form.password, password_confirmation: form.password_confirmation } : {}) } : {}) })
      } else if (dialog.target) {
        response = await api.post(`/users/${dialog.target.id}/reset-password`, { password: form.password, password_confirmation: form.password_confirmation })
      } else {
        response = await api.post('/users', { ...form, ...identity, name: [form.title, manualStaff ? [form.first_name.trim(), form.last_name.trim()].join(' ') : form.name.trim()].filter(Boolean).join(' '), email: form.email.trim(), user_auth: 'm', ...(manualStaff ? { staff_profile: { title: form.title || null, first_name: form.first_name, last_name: form.last_name, department_id: form.department_id || null } } : {}), ...(canonicalRoles.includes(7) ? { representative_profile: { batch_id: Number(form.batch_id), student_id: form.student_id.trim() } } : {}) })
      }
      if (response.data.data) {
        const updated = response.data.data
        setUsers((current) => [...current.filter((item) => item.id !== updated.id), ...(!managerOnly || getRoleIds(updated).includes(5) ? [updated] : [])].sort((a, b) => a.name.localeCompare(b.name)))
      }
      setMessage(response.data.message)
      if (Number(response.data.data?.id || dialog.target?.id) === Number(user.id)) {
        if (isDetailsDialog || isRoleDialog || isStaffDialog) await fetchCurrentUser()
        else await logout()
      }
      setDialog(null); setForm({ ...emptyForm })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (target) => {
    setBusyId(target.id)
    setError('')
    setMessage('')
    try {
      const response = await api.patch(`/users/${target.id}/status`, { is_active: !target.is_active })
      setUsers((current) => current.map((item) => item.id === target.id ? response.data.data : item))
      setMessage(response.data.message)
      setStatusTarget(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  const change = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value, ...(name === 'user_auth' ? { password: '', password_confirmation: '' } : {}) }))
  }
  const toggleRole = (id) => setForm((current) => {
    if (representativeRoleLocked) return current
    const selected = roles.find((role) => String(role.id) === String(id))
    if (Number(selected?.canonical_id) === 7 && !manualCreate) { setError('Register representative accounts through Add user (local login).'); return current }
    if (!current.role_ids.map(String).includes(String(id)) && ((selected?.canonical_id === 7 && (current.role_ids.length || current.staff_id || isStaffDialog)) || (selected?.canonical_id !== 7 && canonicalRoles.includes(7)))) { setError('Student Representatives must have only the Student Representative role and cannot be staff.'); return current }
    const next = current.role_ids.map(String).includes(String(id)) ? current.role_ids.filter((value) => String(value) !== String(id)) : [...current.role_ids, id]
    const canonical = roles.filter((role) => next.map(String).includes(String(role.id))).map((role) => Number(role.canonical_id))
    return { ...current, role_ids: next, ...(!dialog.target && !isStaffDialog ? {
      staff_id: canonical.some((role) => [3, 4, 5, 6].includes(role)) ? current.staff_id : '',
    } : {}) }
  })
  const visibleUsers = users.filter((item) => matchesList(item) && [item.name, item.username, item.email, ...accountRoles(item).map((role) => role.name), item.user_auth === 'l' ? 'External' : 'Local', identityName(item.staff)].some((value) => String(value || '').toLowerCase().includes(search.toLowerCase())))

  const pagination = usePagination(visibleUsers, JSON.stringify([search, ...listFilters.map((filter) => filter.value)]))
  return (
    <Layout>
      <div className="min-h-screen bg-gray-50 p-4 sm:p-6"><div className="users-page mx-auto max-w-[1600px] space-y-6">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-start gap-3 sm:items-center"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#7A0019]"><Icon name="users" className="h-6 w-6 text-white" /></div><div className="min-w-0"><h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">{managerOnly ? 'Timetable managers' : 'User management'}</h1><p className="mt-1 text-sm text-gray-500">{managerOnly ? 'Create timetable manager accounts, manage access, and reset passwords.' : 'Create accounts, manage access, and reset passwords.'}</p></div></div>
          <div className="flex flex-wrap gap-3"><Button type="button" disabled={loading || roles.length === 0} onClick={() => openDialog(null, 'staff')} className={secondaryClass}><Icon name="assign" />Add external user / assign roles</Button><Button type="button" disabled={loading || roles.length === 0} onClick={() => openDialog()} className={primaryClass}><Icon name="plus" />{managerOnly ? addLabel : 'Add user (local login)'}</Button></div>
        </div>
        
        
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[{ label: `Total ${accountsLabel}`, count: users.length, color: 'bg-[#7A0019]/10 text-[#7A0019]', icon: 'users' }, { label: `Active ${accountsLabel}`, count: users.filter((item) => item.is_active).length, color: 'bg-green-50 text-green-600', icon: 'check' }, { label: `Disabled ${accountsLabel}`, count: users.filter((item) => !item.is_active).length, color: 'bg-gray-100 text-gray-500', icon: 'disable' }].map((stat) => <Card artwork key={stat.label} className="flex items-center justify-between rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"><div><p className="text-sm text-gray-500">{stat.label}</p><AnimatedNumber className="mt-1 text-3xl font-bold text-gray-900" value={loading ? '...' : stat.count} /></div><div className={`flex h-11 w-11 items-center justify-center rounded-xl ${stat.color}`}><Icon name={stat.icon} className="h-6 w-6 text-white" /></div></Card>)}
        </div>
        <><FilterPanel><FilterBar pageSize={pagination.controls.pageSize} onPageSizeChange={pagination.controls.onPageSizeChange} search={search} onSearchChange={setSearch} placeholder="Search name, username, email, role" filters={listFilters} onReset={() => { setSearch(''); resetListFilters() }} /></FilterPanel><Card className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-3 border-b border-gray-200 px-5 py-2 sm:flex-row sm:items-center"><div className="min-w-0"><h2 className="font-semibold text-gray-900">{managerOnly ? 'Timetable manager accounts' : 'User accounts'}</h2><p className="mt-1 text-xs text-gray-500">{loading ? 'Loading accounts...' : `${visibleUsers.length} of ${users.length} ${accountsLabel}`}</p></div></div>
          <Table stackOnOverflow={false} aria-label={managerOnly ? "Timetable manager accounts" : "User accounts"} className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-gray-200 bg-gray-50"><tr>{['Name', 'Username', 'Email', 'Roles', 'Authentication', 'Status', 'Actions'].map((heading) => <th key={heading} className={`px-5 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 ${heading === 'Actions' ? 'w-44 text-right' : ''}`}>{heading}</th>)}</tr></thead>
            <tbody className="divide-y divide-gray-100 [&_td]:align-middle">
              {loading ? <tr><td colSpan={7} className="p-6 text-center"><LoadingPanel compact /></td></tr> : visibleUsers.length === 0 ? <tr><td colSpan={7} className="p-6 text-center text-slate-500"><EmptyState>No {accountsLabel} found.</EmptyState></td></tr> : pagination.paginated.map((item) => (
                <tr key={item.id} className={`transition-colors hover:bg-gray-50 ${busyId === item.id ? 'bg-amber-50/50' : ''}`} aria-busy={busyId === item.id}>
                  <td className="px-5 py-4 font-medium text-gray-900"><div className="max-w-56 break-words">{item.name}{item.id === user.id ? ' (you)' : ''}</div></td>
                  <td className="px-5 py-4 text-gray-700"><div className="max-w-48 break-all">{item.username}</div></td>
                  <td className="px-5 py-4 text-gray-700"><div className="max-w-64 break-all">{item.email || '?'}</div></td>
                  <td className="px-5 py-4"><div className="flex flex-wrap gap-2">{accountRoles(item).length ? accountRoles(item).map((role) => <span key={role.id} className="inline-flex whitespace-nowrap rounded-lg bg-[#7A0019]/10 px-2.5 py-1 text-xs font-semibold text-[#7A0019]">{roleLabel(role)}</span>) : 'Unassigned'}</div></td>
                  <td className="px-5 py-4"><span className="text-sm text-slate-600">{item.user_auth === 'l' ? 'External' : item.user_auth === 'm' ? 'Local' : 'Unknown'}</span></td>
                  <td className="px-5 py-4"><span className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${item.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-600'}`}><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${item.is_active ? 'bg-green-500' : 'bg-gray-400'}`} />{item.is_active ? 'Active' : 'Disabled'}</span></td>
                  <td className="px-5 py-4"><div className="flex justify-end gap-2 whitespace-nowrap">
                    <Button type="button" title="Edit user details" aria-label={`Edit details for ${item.username}`} disabled={busyId !== null} onClick={() => openDialog(item, 'details')} className={`${actionClass} hover:bg-[#7A0019]/5 hover:text-[#7A0019]`}><Icon name="edit" /></Button>
                    <Button type="button" title={isRepresentativeAccount(item) ? 'Representative roles cannot be changed' : 'Edit roles'} aria-label={`Edit roles for ${item.username}`} disabled={busyId !== null || isRepresentativeAccount(item)} onClick={() => openRoleDialog(item)} className={`${actionClass} hover:bg-[#7A0019]/5 hover:text-[#7A0019]`}><Icon name="assign" /></Button>
                    {item.user_auth === 'm' && <Button type="button" title="Reset password" aria-label={`Reset password for ${item.username}`} disabled={busyId !== null} onClick={() => openDialog(item)} className={`${actionClass} hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 active:bg-blue-100`}><Icon name="key" /></Button>}
                    <Button type="button" title={item.id === user.id ? 'You cannot disable your own account' : item.is_active ? 'Disable user' : 'Enable user'} aria-label={`${item.is_active ? 'Disable' : 'Enable'} ${item.username}`} disabled={busyId !== null || item.id === user.id} onClick={() => { setError(''); setMessage(''); setStatusTarget(item) }} className={`${actionClass} ${item.is_active ? 'hover:border-red-300 hover:bg-red-50 hover:text-red-600 active:bg-red-100' : 'hover:border-green-300 hover:bg-green-50 hover:text-green-600 active:bg-green-100'}`}>{busyId === item.id ? <Spinner /> : <Icon name={item.is_active ? 'disable' : 'check'} />}</Button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </Table>
            <Pagination {...pagination.controls} />
        </Card></>
        {dialog && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <Card as="section" ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="user-dialog-title" className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
              <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-200 px-5 py-4 sm:px-6"><h2 id="user-dialog-title" className="min-w-0 self-center break-words text-lg font-bold text-gray-900">{isStaffDialog ? 'Add external user / assign staff roles' : isRoleDialog ? `Edit roles for ${dialog.target.username}` : isDetailsDialog ? `Edit details for ${dialog.target.username}` : dialog.target ? `Reset password for ${dialog.target.username}` : managerOnly ? addLabel : 'Add user (local login)'}</h2><Button type="button" aria-label="Close dialog" disabled={saving} onClick={() => { setDialog(null); setError(''); setForm({ ...emptyForm }) }} className={`${actionClass} hover:bg-gray-100`}><Icon name="close" /></Button></div>
              <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col"><div className="min-h-0 overflow-y-auto px-5 py-5 sm:px-6">
              {dialog.target && needsPassword && <p className="mt-2 text-sm text-slate-500">Set a new password and share it with the user. Their current login will be revoked.{dialog.target.id === user.id ? ' You will be signed out.' : ''}</p>}
              <fieldset disabled={saving} className="min-w-0 space-y-4 text-gray-900 disabled:opacity-60">
                {manualCreate && <label htmlFor="local-staff-title" className="block text-sm font-medium">Title<Select id="local-staff-title" name="title" autoComplete="honorific-prefix" value={form.title} onChange={change} className={inputClass}><option value="">Select title (optional)</option>{['Prof.', 'Dr.', 'Mr.', 'Mrs.', 'Ms.'].map((title) => <option key={title} value={title}>{title}</option>)}</Select></label>}
                {isDetailsDialog && <>
                  <label htmlFor="account-details-name" className="block text-sm font-medium">Full name *<input id="account-details-name" required name="name" autoComplete="name" maxLength={255} value={form.name} onChange={change} className={inputClass} /></label>
                  <label htmlFor="account-details-email" className="block text-sm font-medium">Email *<input id="account-details-email" required name="email" type="email" autoComplete="email" maxLength={255} value={form.email} onChange={change} className={inputClass} /></label>
                </>}
                {isAccountDialog && <div className="space-y-2">
                  <label htmlFor="account-role" className="block text-sm font-medium">Account roles *</label>
                  <Select id="account-role" aria-label="Add an account role" disabled={representativeRoleLocked || canonicalRoles.includes(7)} value="" onValueChange={(id) => { if (id) toggleRole(id) }} className={fieldClass} searchPlaceholder="Find a role...">
                    <option value="">{canonicalRoles.includes(7) ? 'Student Representative' : selectedRoles.length ? 'Add another role...' : 'Choose a role...'}</option>
                    {(managerOnly && !dialog.target && !isStaffDialog ? roles.filter((role) => Number(role.canonical_id) === 5) : roles).filter((role) => !form.role_ids.map(String).includes(String(role.id)) && (manualCreate || Number(role.canonical_id) !== 7)).map((role) => <option key={role.id} value={role.id}>{roleLabel(role)}</option>)}
                  </Select>
                  <div className="flex flex-wrap gap-2">{selectedRoles.map((role) => <button key={role.id} type="button" disabled={representativeRoleLocked} onClick={() => toggleRole(role.id)} aria-label={`Remove ${roleLabel(role)} role`} className="rounded-lg bg-[#7A0019]/10 px-3 py-2 text-sm text-[#7A0019] focus-visible:outline focus-visible:outline-2">{roleLabel(role)} <span aria-hidden="true">×</span></button>)}</div>
                  {canonicalRoles.includes(3) && <p className="text-sm text-slate-600">Only one Dean may be assigned. Select an active staff member. Remove or replace the current Dean before assigning another user.</p>}
                </div>}
                {representativeRoleLocked && <p role="status" className="text-sm text-amber-800">Representative accounts must keep the Batch Representative role and cannot be assigned a staff position.</p>}
                {isStaffDialog && <StaffIdentityPicker value={form.staff_id} record={selectedStaff} accountId={linkedAccount?.id} required disabled={saving} onSelect={selectStaff} onError={setError} />}
                {isAccountDialog && !isStaffDialog && (requiresStaff || (dialog.target && form.staff_id)) && <StaffIdentityPicker value={form.staff_id} record={selectedStaff} accountId={dialog.target?.id} required={requiresStaff} disabled={saving} onSelect={selectStaff} onError={setError} />}
                {manualStaff && <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-medium">First name *<input required name="first_name" value={form.first_name} onChange={change} className={inputClass} /></label>
                  <label className="block text-sm font-medium">Last name *<input required name="last_name" value={form.last_name} onChange={change} className={inputClass} /></label>


                </div>}
                {editableDepartment && <label className="block text-sm font-medium">Department (optional)<Select name="department_id" value={form.department_id} onChange={change} className={inputClass}><option value="">Unassigned department</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></label>}
                {manualCreate && canonicalRoles.includes(7) && <div className="space-y-4">
                  <label className="block text-sm font-medium">Student ID<input required name="student_id" maxLength={50} value={form.student_id} onChange={change} className={inputClass} /></label>
                  <label htmlFor="account-batch" className="block text-sm font-medium">Batch<Select id="account-batch" required name="batch_id" value={form.batch_id} onChange={change} className={inputClass}><option value="">Select batch</option>{batches.map((b) => <option key={b.id} value={b.id}>{b.code || b.batch_number}</option>)}</Select></label>
                </div>}
                {!dialog.target && !isStaffDialog && !manualStaff && <label className="block text-sm font-medium">Full name *<input autoFocus required name="name" maxLength={255} value={form.name} onChange={change} className={inputClass} /></label>}
                {!dialog.target && <>
                  <label className="block text-sm font-medium">Username *<input required={!linkedAccount} readOnly={Boolean(isStaffDialog && staffAccount)} name="username" autoComplete="off" maxLength={255} pattern="[a-zA-Z0-9_.\-]+" title="Use letters, numbers, dots, underscores, or hyphens." value={form.username} onChange={change} className={inputClass} /></label>
                  {!linkedAccount && <label className="block text-sm font-medium">Email *<input required name="email" type="email" maxLength={255} value={form.email} onChange={change} className={inputClass} /></label>}
                  {isStaffDialog ? linkedAccount ? <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Updating existing account: {linkedAccount.username} ({linkedAccount.user_auth === 'l' ? 'External' : 'Local'}). Its credentials and status are preserved.</p> : <label className="block text-sm font-medium">Sign-in method<Select name="user_auth" value={form.user_auth} onChange={change} className={inputClass}><option value="l">University / LDAP login</option><option value="m">Local username and password</option></Select></label> : null}
                </>}
                {needsPassword && <>
                  <PasswordField label={dialog.target ? 'New password' : 'Password'} name="password" placeholder="At least 8 characters" disabled={saving} value={form.password} onChange={change} />
                  <PasswordField label="Confirm password" name="password_confirmation" disabled={saving} value={form.password_confirmation} onChange={change} />
                </>}
                </fieldset></div><div className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-gray-200 bg-gray-50 px-5 py-4 sm:px-6"><Button type="button" disabled={saving} onClick={() => { setDialog(null); setForm({ ...emptyForm }); setError('') }} className={secondaryClass}>Cancel</Button><Button type="submit" disabled={saving || representativeRoleLocked || (isAccountDialog && (requiresStaff && !form.staff_id || form.role_ids.length === 0))} className={primaryClass}>{saving ? <Spinner /> : <Icon name={isDetailsDialog ? 'edit' : isStaffDialog || isRoleDialog ? 'assign' : dialog.target ? 'key' : 'plus'} />}{saving ? 'Saving...' : isDetailsDialog ? 'Save details' : isStaffDialog || isRoleDialog ? 'Save roles' : dialog.target ? 'Reset password' : `Create ${accountLabel}`}</Button></div>
              </form>
            </Card>
          </div>
        )}
        {statusTarget && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><Card as="section" ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="status-dialog-title" aria-describedby="status-dialog-description" className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="p-6"><div className={`mb-4 flex h-12 w-12 items-center justify-center rounded-full ${statusTarget.is_active ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-600'}`}><Icon name={statusTarget.is_active ? 'disable' : 'check'} className="h-6 w-6" /></div><h2 id="status-dialog-title" className="text-lg font-bold text-gray-900">{statusTarget.is_active ? 'Disable' : 'Enable'} {statusTarget.username}?</h2><p id="status-dialog-description" className="mt-2 text-sm text-gray-500">{statusTarget.is_active ? 'This user will be signed out and unable to log in. You can enable their account again at any time.' : 'This user will be able to sign in again with their existing password.'}</p></div><div className="flex justify-end gap-3 border-t border-gray-200 bg-gray-50 px-6 py-4"><Button type="button" disabled={pending} onClick={() => { setStatusTarget(null); setError('') }} className={secondaryClass}>Cancel</Button><Button type="button" disabled={pending} onClick={() => toggleStatus(statusTarget)} className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white shadow-sm ${feedbackClass} ${statusTarget.is_active ? 'bg-red-600 hover:bg-red-700 active:bg-red-800' : 'bg-green-600 hover:bg-green-700 active:bg-green-800'}`}>{pending ? <Spinner /> : <Icon name={statusTarget.is_active ? 'disable' : 'check'} />}{pending ? statusTarget.is_active ? 'Disabling...' : 'Enabling...' : statusTarget.is_active ? 'Disable user' : 'Enable user'}</Button></div></Card></div>}
      </div></div>
    </Layout>
  )
}

