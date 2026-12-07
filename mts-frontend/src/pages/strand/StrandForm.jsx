import { PageSkeleton } from '../../components/ui/Skeleton'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { useFeedbackState } from '../../utils/feedback'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import api from '../../api/axios'
import Layout from '../../components/Layout'

function StrandForm() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()

  const [form, setForm] = useState({
    code: '',
    name: '',
    is_active: true,
  })
  const [loading, setLoading] = useState(false)
  const [pageLoading, setPageLoading] = useState(isEdit)
  const [, setError] = useFeedbackState('error')

  useEffect(() => {
    if (!isEdit) {
      setPageLoading(false)
      return
    }

    api.get(`/strands/${id}`)
      .then((res) => {
        const s = res.data.data
        setForm({
          code: s.code || '',
          name: s.name || '',
          is_active: s.is_active ?? true,
        })
      })
      .catch(() => setError('Failed to load strand'))
      .finally(() => setPageLoading(false))
  }, [id, isEdit, setError])

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      if (isEdit) {
        await api.put(`/strands/${id}`, form)
      } else {
        await api.post('/strands', form)
      }
      navigate('/strands')
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        Object.values(err.response?.data?.errors || {})?.[0]?.[0] ||
        'Failed to save strand'
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  if (pageLoading) { return <Layout><PageSkeleton /></Layout> }

  return (
    <Layout>
      <div className="p-6 max-w-xl">
        <h1 className="text-2xl font-bold text-gray-800 mb-4">
          {isEdit ? 'Edit Strand' : 'Create Strand'}
        </h1>

        

        <Card as="form" onSubmit={handleSubmit} className="bg-white rounded-xl shadow p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Code *</label>
            <input
              type="text"
              name="code"
              value={form.code}
              onChange={handleChange}
              required
              className="w-full border rounded-lg px-3 py-2"
              placeholder="e.g. BAS"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Name *</label>
            <input
              type="text"
              name="name"
              value={form.name}
              onChange={handleChange}
              required
              className="w-full border rounded-lg px-3 py-2"
              placeholder="e.g. Basic and Applied Sciences"
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              name="is_active"
              checked={form.is_active}
              onChange={handleChange}
              id="is_active"
            />
            <label htmlFor="is_active" className="text-sm">Active</label>
          </div>

          <div className="flex gap-3 pt-2">
            <Button
              type="submit"
              disabled={loading}
              className="bg-blue-600 text-white px-5 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? 'Saving...' : isEdit ? 'Update Strand' : 'Create Strand'}
            </Button>
            <Button
              type="button"
              onClick={() => navigate('/strands')}
              className="bg-gray-200 text-gray-700 px-5 py-2 rounded-lg hover:bg-gray-300"
            >
              Cancel
            </Button>
          </div>
        </Card>
      </div>
    </Layout>
  )
}

export default StrandForm