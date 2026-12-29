import { moduleLabel } from '../../utils/moduleLabel.js'
import { getStaffOptions } from '../../api/staffOptions'
import StaffSelect from '../../components/StaffSelect'
import Select from '../../components/ui/Select'
import EmptyState from '../../components/ui/EmptyState'
import ErrorAlert from '../../components/ui/ErrorAlert'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { apiErrorMessage } from '../../utils/apiErrors'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../api/axios'
import Layout from '../../components/Layout'
import useAuth from '../../hooks/useAuth'

function CreateBatchModule() {
  const navigate = useNavigate()
  const { user, hasRole } = useAuth()
  const isDean = hasRole('Dean')
  const isAdmin = hasRole('System Admin', 'Super Admin', 'Dean')

  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [batches, setBatches] = useState([])
  const [modules, setModules] = useState([])
  const [staff, setStaff] = useState([])
  const [reps, setReps] = useState([])
  const [loadingReps, setLoadingReps] = useState(false)

  const [form, setForm] = useState({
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

  const managerStaff = staff.filter((person) => person.eligible_roles?.includes(5))

  useEffect(() => {
    const load = async () => {
      try {
        const [b, m, s] = await Promise.all([
          api.get('/batches'),
          api.get('/modules'),
          getStaffOptions('/staff-options?eligibility=staff'),
        ])
        setBatches((b.data?.data || b.data || []).filter((batch) => !batch.is_completed))
        setModules(m.data?.data || m.data || [])
        setStaff(s.data?.data || s.data || [])
      } catch (err) {
        setError(apiErrorMessage(err, 'Failed to load form data. Please reload this page to retry.'))
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [setError])

  useEffect(() => {
    if (!isAdmin && user?.staff?.id) {
      setForm((previous) => ({ ...previous, chair_id: user.staff.id }))
    }
  }, [isAdmin, user])

  // Load representatives when batch changes
  useEffect(() => {
    if (isDean || !form.batch_id) {
      setReps([])
      setForm((prev) => ({ ...prev, representative_ids: [] }))
      return
    }

    setLoadingReps(true)
    api
      .get('/batch-representatives', {
        params: { batch_id: form.batch_id, active_only: 1, eligible_only: 1 },
      })
      .then((res) => {
        setReps(res.data?.data || [])
        setForm((prev) => ({ ...prev, representative_ids: [] }))
      })
      .catch((err) => {
        setReps([])
        setError(apiErrorMessage(err, 'Failed to load batch representatives. Please select the batch again to retry.'))
      })
      .finally(() => setLoadingReps(false))
  }, [form.batch_id, isDean])

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const toggleRep = (id) => {
    setForm((prev) => {
      const ids = prev.representative_ids.includes(id)
        ? prev.representative_ids.filter((x) => x !== id)
        : [...prev.representative_ids, id]
      return { ...prev, representative_ids: ids }
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')

    try {
      await api.post('/batch-modules', {
        batch_id: Number(form.batch_id),
        module_id: Number(form.module_id),
        start_date: form.start_date,
        end_date: form.end_date,
        chair_id: form.chair_id ? Number(form.chair_id) : null,
        deputy_chair_id: Number(form.deputy_chair_id) || null,
        co_chair_id: form.co_chair_id ? Number(form.co_chair_id) : null,
        status: 'draft',
        ...(!isDean ? { representative_ids: form.representative_ids } : {}),
      })
      navigate('/batch-modules')
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to create batch module. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Layout>
      <div className="min-h-full bg-slate-50 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-3xl">
          <div className="mb-6 flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#7A0019] text-lg font-bold text-white">
              M
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#7A0019]">
                Manage Module
              </p>
              <h1 className="text-2xl font-bold text-slate-900">
                Assign Module Convener
              </h1>
            </div>
          </div>

          

          <Card as="form"
            onSubmit={handleSubmit}
            className="space-y-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
          >
            <ErrorAlert message={error} />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Batch module assignment
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Choose the batch and module, assign staff, then select batch
                representatives.
              </p>
            </div>

            {/* Batch */}
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Batch <span className="text-red-600">*</span>
              </label>
              <Select
                name="batch_id"
                value={form.batch_id}
                onChange={handleChange}
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10"
                disabled={loading}
              >
                <option value="">Select batch</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batch_number ?? '-'}
                  </option>
                ))}
              </Select>
            </div>

            {/* Module */}
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Module <span className="text-red-600">*</span>
              </label>
              <Select
                name="module_id"
                value={form.module_id}
                onChange={handleChange}
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10"
                disabled={loading}
              >
                <option value="">Select module</option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {moduleLabel(m)}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="batch-module-start-date" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Start Date <span className="text-red-600">*</span>
                </label>
                <input
                  id="batch-module-start-date"
                  type="date"
                  name="start_date"
                  value={form.start_date}
                  onChange={handleChange}
                  required
                  disabled={loading || saving}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label htmlFor="batch-module-end-date" className="mb-1.5 block text-sm font-medium text-slate-700">
                  End Date <span className="text-red-600">*</span>
                </label>
                <input
                  id="batch-module-end-date"
                  type="date"
                  name="end_date"
                  value={form.end_date}
                  min={form.start_date || undefined}
                  onChange={handleChange}
                  required
                  disabled={loading || saving}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                />
              </div>
            </div>

            {/* Convener */}
            {isAdmin && (
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Module convener <span className="text-red-600">*</span>
                </label>
                <StaffSelect name="chair_id"
                  value={form.chair_id}
                  onChange={handleChange}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10"
                  disabled={loading}
                 staffList={staff.filter((person) => person.eligible_roles?.includes(4))} placeholder="Select convener" />
              </div>
            )}

            {isAdmin && <div>
              <label htmlFor="deputy-chair" className="block text-sm font-medium mb-1">Module Co-Chair</label>
              <StaffSelect id="deputy-chair" name="deputy_chair_id" value={form.deputy_chair_id}
                disabled={loading || saving} onChange={handleChange} placeholder="No co-chair"
                staffList={staff.filter((person) => person.eligible_roles?.includes(4))} />
            </div>}

            {/* Timetable manager */}
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Assigned timetable manager <span className="text-red-600">*</span>
              </label>
              <StaffSelect name="co_chair_id"
                value={form.co_chair_id}
                onChange={handleChange}
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10"
                disabled={loading}
               staffList={managerStaff} placeholder="Select timetable manager" />
            </div>

            {/* Representatives */}
            {!isDean && <div>
              <div className="mb-2 flex items-center justify-between"><label className="block text-sm font-medium text-slate-700">Batch representatives
                </label>
                {form.representative_ids.length > 0 && (
                  <span className="text-xs text-slate-500">
                    {form.representative_ids.length} selected
                  </span>
                )}
              </div>

              {!form.batch_id ? (
                <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
                  Select a batch first to load representatives
                </p>
              ) : loadingReps ? (
                <p className="text-sm text-slate-500">Loading representatives...</p>
              ) : reps.length === 0 ? (
                <EmptyState>No active representatives for this batch.
                  Assign them under Batch Representatives first.</EmptyState>
              ) : (
                <ul className="max-h-56 overflow-y-auto divide-y rounded-lg border border-slate-200">
                  {reps.map((rep) => {
                    const checked = form.representative_ids.includes(rep.id)
                    return (
                      <li key={rep.id}>
                        <label className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-slate-50">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRep(rep.id)}
                            className="mt-1 accent-[#7A0019]"
                          />
                          <div>
                            <p className="text-sm font-medium text-slate-900">
                              {rep.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {rep.email || 'No email'}
                              {rep.student_id ? ` · ${rep.student_id}` : ''}
                            </p>
                          </div>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>}

            <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
              <Button
                type="submit"
                disabled={saving || loading}
                className="rounded-lg bg-[#7A0019] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#620015] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? 'Creating...' : 'Create assignment'}
              </Button>
              <Button
                type="button"
                onClick={() => navigate('/batch-modules')}
                className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </Layout>
  )
}

export default CreateBatchModule
