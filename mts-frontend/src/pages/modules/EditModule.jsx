import Select from '../../components/ui/Select'
import { PageSkeleton } from '../../components/ui/Skeleton'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { useFeedbackState } from '../../utils/feedback'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import api from '../../api/axios'
import Layout from '../../components/Layout'

function EditModule() {
  const navigate = useNavigate()
  const { id } = useParams()

  const [phases, setPhases] = useState([])
  const [strands, setStrands] = useState([])

  const [form, setForm] = useState({
    code: '',
    name: '',
    phase_id: '',
    strand_id: '',
    is_active: true,
  })

  const [loading, setLoading] = useState(false)
  const [pageLoading, setPageLoading] = useState(true)
  const [, setError] = useFeedbackState('error')

  useEffect(() => {
    Promise.all([
      api.get(`/modules/${id}`),
      api.get('/phases'),
      api.get('/strands'),
    ])
      .then(([moduleResponse, phasesResponse, strandsResponse]) => {
        const module = moduleResponse.data.data

        setForm({
          code: module.code || '',
          name: module.name || '',
          phase_id: module.phase_id || '',
          strand_id: module.strand_id || '',
          is_active: module.is_active ?? true,
        })

        setPhases(phasesResponse.data.data || [])
        setStrands(strandsResponse.data.data || [])
      })
      .catch((err) => {
        setError(
          err.response?.data?.message ||
          'Failed to load module information'
        )
      })
      .finally(() => {
        setPageLoading(false)
      })
  }, [id, setError])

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
      await api.put(`/modules/${id}`, {
        ...form,
        phase_id: form.phase_id
          ? Number(form.phase_id)
          : null,
        strand_id: form.strand_id
          ? Number(form.strand_id)
          : null,
      })

      navigate('/modules')
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Failed to update module'
      )
    } finally {
      setLoading(false)
    }
  }

  if (pageLoading) { return <Layout><PageSkeleton /></Layout> }

  return (
    <Layout>
      <div className="p-6 max-w-xl">

        <h1 className="text-2xl font-bold text-gray-800 mb-4">
          Edit Module
        </h1>

        

        <Card as="form"
          onSubmit={handleSubmit}
          className="bg-white rounded-xl shadow p-6 space-y-4"
        >

          {/* Code */}
          <div>
            <label className="block text-sm font-medium mb-1">
              Code *
            </label>

            <input
              type="text"
              name="code"
              value={form.code}
              onChange={handleChange}
              required
              className="w-full border rounded-lg px-3 py-2"
            />
          </div>


          {/* Name */}
          <div>
            <label className="block text-sm font-medium mb-1">
              Name *
            </label>

            <input
              type="text"
              name="name"
              value={form.name}
              onChange={handleChange}
              required
              className="w-full border rounded-lg px-3 py-2"
            />
          </div>


          {/* Phase */}
          <div>
            <label className="block text-sm font-medium mb-1">
              Phase
            </label>

            <Select
              name="phase_id"
              value={form.phase_id}
              onChange={handleChange}
              className="w-full border rounded-lg px-3 py-2"
            >
              <option value="">
                Select phase
              </option>

              {phases.map((p) => (
                <option
                  key={p.id}
                  value={p.id}
                >
                  {p.name}
                </option>
              ))}
            </Select>
          </div>


          {/* Strand */}
          <div>
            <label className="block text-sm font-medium mb-1">
              Strand
            </label>

            <Select
              name="strand_id"
              value={form.strand_id}
              onChange={handleChange}
              className="w-full border rounded-lg px-3 py-2"
            >
              <option value="">
                Select strand
              </option>

              {strands.map((s) => (
                <option
                  key={s.id}
                  value={s.id}
                >
                  {s.name}
                </option>
              ))}
            </Select>
          </div>


          {/* Active */}
          <div className="flex items-center gap-2 pt-2">

            <input
              type="checkbox"
              name="is_active"
              checked={form.is_active}
              onChange={handleChange}
              className="h-4 w-4"
            />

            <label className="text-sm font-medium">
              Active
            </label>

          </div>


          {/* Buttons */}
          <div className="flex gap-3 pt-2">

            <Button
              type="submit"
              disabled={loading}
              className="bg-blue-600 text-white px-5 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? 'Saving...' : 'Update Module'}
            </Button>

            <Button
              type="button"
              onClick={() => navigate('/modules')}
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

export default EditModule