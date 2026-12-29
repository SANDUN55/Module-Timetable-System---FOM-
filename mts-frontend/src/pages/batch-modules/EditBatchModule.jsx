import { moduleLabel } from '../../utils/moduleLabel.js'
import { getStaffOptions } from '../../api/staffOptions'
import BatchModuleRepresentatives from '../../components/BatchModuleRepresentatives'
import useAuth from '../../hooks/useAuth'
import StaffSelect from '../../components/StaffSelect'
import Select from '../../components/ui/Select'
import ErrorAlert from '../../components/ui/ErrorAlert'
import { PageSkeleton } from '../../components/ui/Skeleton'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { apiErrorMessage } from '../../utils/apiErrors'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import api from '../../api/axios'
import Layout from '../../components/Layout'

function EditBatchModule() {
  const navigate = useNavigate()
  const { hasAnyRoleId } = useAuth()
  const isDean = hasAnyRoleId(3)
  const isChair = hasAnyRoleId(4)
  const { id } = useParams()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [batches, setBatches] = useState([])
  const [modules, setModules] = useState([])
  const [staff, setStaff] = useState([])
  const [original, setOriginal] = useState(null)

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
  const cannotEdit = !original || String(original.status).toLowerCase() === 'completed'

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      setOriginal(null)
      setError('')
      try {
        const [b, m, s, itemRes] = await Promise.all([
          api.get('/batches'),
          api.get('/modules'),
          getStaffOptions('/staff-options?eligibility=staff'),
          api.get(`/batch-modules/${id}`),
        ])

        setBatches(b.data?.data || b.data || [])
        setModules(m.data?.data || m.data || [])
        setStaff(s.data?.data || s.data || [])

        const item = itemRes.data?.data || itemRes.data
        setOriginal(item)

        if (String(item.status).toLowerCase() === 'completed') {
          setError('This batch module is completed and cannot be edited.')
          setLoading(false)
          return
        }

        setForm({
          batch_id: item.batch_id || '',
          module_id: item.module_id || '',
          start_date: item.start_date || '',
          end_date: item.end_date || '',
          chair_id: item.chair_id || '',
          deputy_chair_id: item.deputy_chair_id || '',
          co_chair_id: item.co_chair_id || '',
          status: item.status || 'draft',
      representative_ids: (item.representatives || []).map((rep) => Number(rep.id)),
        })
      } catch (err) {
        setError(apiErrorMessage(err, 'Failed to load batch module. Please reload this page to retry.'))
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [id, setError])

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value, ...(e.target.name === 'batch_id' ? { representative_ids: [] } : {}) }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving || cannotEdit) return
    setSaving(true)
    setError('')

    try {
      await api.put(`/batch-modules/${id}`, {
        ...(!isChair ? { batch_id: Number(form.batch_id), module_id: Number(form.module_id), chair_id: form.chair_id ? Number(form.chair_id) : null } : {}),

        start_date: form.start_date || null,
        end_date: form.end_date || null,

        deputy_chair_id: Number(form.deputy_chair_id) || null,
        co_chair_id: form.co_chair_id ? Number(form.co_chair_id) : null,
        ...(!isDean ? { status: form.status } : {}),
        ...(!isDean ? { representative_ids: form.representative_ids } : {}),
      })
      navigate('/batch-modules')
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to update batch module. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) { return <Layout><PageSkeleton /></Layout> }

  return (
    <Layout>
      <div className="p-6 max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-gray-800 mb-1">Edit Batch Module</h1>
        <p className="text-sm text-gray-500 mb-6">Update batch module details.</p>

        

        <Card as="form" onSubmit={handleSubmit} className="bg-white rounded-xl shadow p-6 space-y-5">
          <ErrorAlert message={error} />
          <div>
            <label className="block text-sm font-medium mb-1">Batch *</label>
            <Select
              name="batch_id" disabled={isChair}
              value={form.batch_id}
              onChange={handleChange}
              required
              className="w-full border rounded-lg px-3 py-2 text-sm"
            >
              <option value="">Select batch</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_number ?? '-'}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Module *</label>
            <Select
              name="module_id" disabled={isChair}
              value={form.module_id}
              onChange={handleChange}
              required
              className="w-full border rounded-lg px-3 py-2 text-sm"
            >
              <option value="">Select module</option>
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {moduleLabel(m)}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Start Date</label>
              <input
                type="date"
                name="start_date"
                value={form.start_date}
                onChange={handleChange}
                className="w-full border rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">End Date</label>
              <input
                type="date"
                name="end_date"
                value={form.end_date}
                onChange={handleChange}
                className="w-full border rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Module Convener *</label>
            <StaffSelect name="chair_id" disabled={isChair} retainedStaff={original?.chair}
              value={form.chair_id}
              onChange={handleChange}
              required
              className="w-full border rounded-lg px-3 py-2 text-sm"
             staffList={staff.filter((person) => person.eligible_roles?.includes(4))} placeholder="Select convener" />
          </div>

          {!isChair && <div>
            <label htmlFor="deputy-chair" className="block text-sm font-medium mb-1">Module Co-Chair</label>
            <StaffSelect id="deputy-chair" name="deputy_chair_id" value={form.deputy_chair_id}
              retainedStaff={original?.deputy_chair} onChange={handleChange} placeholder="No co-chair"
              staffList={staff.filter((person) => person.eligible_roles?.includes(4))} />
          </div>}

          <div>
            <label className="block text-sm font-medium mb-1">Assigned Timetable Manager *</label>
            <StaffSelect name="co_chair_id" retainedStaff={original?.co_chair || original?.coChair}
              value={form.co_chair_id}
              onChange={handleChange}
              required
              className="w-full border rounded-lg px-3 py-2 text-sm"
             staffList={managerStaff} placeholder="Select timetable manager" />
          </div>

          {!isDean && <BatchModuleRepresentatives batchId={form.batch_id} selectedIds={form.representative_ids}
            retained={original?.representatives || []} disabled={saving || cannotEdit}
            onChange={(representative_ids) => setForm((current) => ({ ...current, representative_ids }))} />}

          <div className="flex gap-3 pt-2">
            <Button
              type="submit"
              disabled={saving || cannotEdit}
              className="px-5 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Update Batch Module'}
            </Button>
            <Button
              type="button"
              onClick={() => navigate('/batch-modules')}
              className="px-5 py-2 border rounded-lg text-sm hover:bg-gray-50"
            >
              Cancel
            </Button>
          </div>
        </Card>
      </div>
    </Layout>
  )
}

export default EditBatchModule
