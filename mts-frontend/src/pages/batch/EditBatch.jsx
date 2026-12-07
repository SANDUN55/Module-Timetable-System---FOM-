import Select from '../../components/ui/Select'
import { PageSkeleton } from '../../components/ui/Skeleton'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { useFeedbackState } from '../../utils/feedback'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import api from '../../api/axios'
import Layout from '../../components/Layout'

function EditBatch() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [form, setForm] = useState({
    code: '',
    batch_number: '',
    academic_year: '',
    current_year: 1,
    is_active: true,
  })

  const [loading, setLoading] = useState(false)
  const [pageLoading, setPageLoading] = useState(true)
  const [, setError] = useFeedbackState('error')
  const [completed, setCompleted] = useState(false)

  useEffect(() => {
    loadBatch()
  }, [id])

  const loadBatch = async () => {
    try {
      setPageLoading(true)
      setError('')
      setCompleted(false)

      const res = await api.get(`/batches/${id}`)
      const b = res.data.data

      if (b.is_completed) {
        setCompleted(true)
        setError('This batch is completed and cannot be edited.')
        return
      }

      setForm({
        code: b.code || '',
        batch_number: b.batch_number ?? '',
        academic_year: b.academic_year || '',
        current_year: b.current_year || 1,
        is_active: b.is_active ?? true,
      })
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Failed to load batch'
      )
    } finally {
      setPageLoading(false)
    }
  }

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target

    // Academic Year formatting
    if (name === 'academic_year') {
      const numbersOnly = value.replace(/\D/g, '').slice(0, 8)

      let formattedValue = numbersOnly

      if (numbersOnly.length > 4) {
        formattedValue =
          numbersOnly.slice(0, 4) +
          '/' +
          numbersOnly.slice(4)
      }

      setForm((prev) => ({
        ...prev,
        academic_year: formattedValue,
      }))

      return
    }

    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    setError('')

    if (!form.batch_number) {
      setError('Please enter a batch number.')
      return
    }

    if (!form.code.trim()) {
      setError('Please enter a batch code.')
      return
    }

    if (!form.academic_year.trim()) {
      setError('Please enter the academic year.')
      return
    }

    const academicYearPattern = /^\d{4}\/\d{4}$/

    if (!academicYearPattern.test(form.academic_year)) {
      setError('Academic year must be in the format 0000/0000.')
      return
    }

    setLoading(true)

    const payload = {
      ...form,
      code: form.code.trim().toUpperCase(),
      academic_year: form.academic_year.trim(),
      batch_number: Number(form.batch_number),
      current_year: Number(form.current_year),
    }

    try {
      await api.put(`/batches/${id}`, payload)

      navigate('/batches')
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        Object.values(err.response?.data?.errors || {})?.[0]?.[0] ||
        'Failed to update batch'

      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  if (pageLoading) { return <Layout><PageSkeleton /></Layout> }

  return (
    <Layout>
      <div className="min-h-screen bg-slate-50">

        <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 lg:py-8">

          {/* Header */}
          <div className="mb-6">

            <Button
              type="button"
              onClick={() => navigate('/batches')}
              className="mb-3 text-sm font-medium text-slate-500 transition hover:text-[#7A0019]"
            >
              ← Back to Batches
            </Button>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Edit Batch
            </h1>

          </div>

          {/* Error */}
          

          {/* Completed Batch */}
          {completed ? (
            <Card className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">

              <div className="text-center">

                <h2 className="text-lg font-semibold text-slate-900">
                  Batch is Locked
                </h2>

                <p className="mt-2 text-sm text-slate-500">
                  This batch has been completed and cannot be edited.
                </p>

                <Button
                  type="button"
                  onClick={() => navigate('/batches')}
                  className="mt-6 rounded-lg bg-[#7A0019] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#620015]"
                >
                  Back to Batches
                </Button>

              </div>

            </Card>
          ) : (

            <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

              <form onSubmit={handleSubmit}>

                <div className="space-y-5 p-5 sm:p-7">

                  {/* Batch Number */}
                  <div>
                    <label
                      htmlFor="batch_number"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Batch Number
                      <span className="ml-1 text-red-500">*</span>
                    </label>

                    <input
                      id="batch_number"
                      type="number"
                      name="batch_number"
                      value={form.batch_number}
                      onChange={handleChange}
                      min="1"
                      required
                      disabled={loading}
                      placeholder="Enter batch number"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />
                  </div>

                  {/* Batch Code */}
                  <div>
                    <label
                      htmlFor="code"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Batch Code
                      <span className="ml-1 text-red-500">*</span>
                    </label>

                    <input
                      id="code"
                      type="text"
                      name="code"
                      value={form.code}
                      onChange={handleChange}
                      required
                      disabled={loading}
                      maxLength={20}
                      placeholder="Enter batch code"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm uppercase text-slate-900 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />
                  </div>

                  {/* Academic Year */}
                  <div>
                    <label
                      htmlFor="academic_year"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Academic Year
                      <span className="ml-1 text-red-500">*</span>
                    </label>

                    <input
                      id="academic_year"
                      type="text"
                      name="academic_year"
                      value={form.academic_year}
                      onChange={handleChange}
                      required
                      disabled={loading}
                      maxLength={9}
                      inputMode="numeric"
                      placeholder="0000/0000"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    />
                  </div>

                  {/* Current Year */}
                  <div>
                    <label
                      htmlFor="current_year"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Current Year
                      <span className="ml-1 text-red-500">*</span>
                    </label>

                    <Select
                      id="current_year"
                      name="current_year"
                      value={form.current_year}
                      onChange={handleChange}
                      required
                      disabled={loading}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10 disabled:bg-slate-100"
                    >
                      <option value="1">Year 1</option>
                      <option value="2">Year 2</option>
                      <option value="3">Year 3</option>
                      <option value="4">Year 4</option>
                      <option value="5">Year 5</option>
                    </Select>
                  </div>

                  {/* Active */}
                  <div className="pt-1">
                    <label className="flex cursor-pointer items-center gap-3">

                      <input
                        type="checkbox"
                        name="is_active"
                        checked={form.is_active}
                        onChange={handleChange}
                        disabled={loading}
                        className="h-4 w-4 rounded border-slate-300 text-[#7A0019] focus:ring-[#7A0019]"
                      />

                      <span className="text-sm font-medium text-slate-700">
                        Active Batch
                      </span>

                    </label>
                  </div>

                </div>

                {/* Buttons */}
                <div className="flex flex-col-reverse gap-3 border-t border-slate-200 bg-slate-50 p-5 sm:flex-row sm:justify-end sm:px-7">

                  <Button
                    type="button"
                    onClick={() => navigate('/batches')}
                    disabled={loading}
                    className="w-full rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  >
                    Cancel
                  </Button>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-[#7A0019] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#620015] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {loading ? (
                      <span className="flex items-center justify-center gap-2">
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                        Updating...
                      </span>
                    ) : (
                      'Update Batch'
                    )}
                  </Button>

                </div>

              </form>

            </Card>
          )}

        </div>
      </div>
    </Layout>
  )
}

export default EditBatch