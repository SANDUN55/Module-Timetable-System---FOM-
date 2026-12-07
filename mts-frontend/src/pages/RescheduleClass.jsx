import useClassStartClock from '../hooks/useClassStartClock'
import { LoadingPanel } from '../components/ui/Skeleton'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import { useFeedbackState } from '../utils/feedback'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import api from '../api/axios'
import LaboratoryField from '../components/LaboratoryField'
import { timetableClassDate, timetableDate } from '../utils/publicClassSchedule'
import { isClassLocked, isPastClassDate } from '../utils/classSchedule'

function RescheduleClass() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [today] = useState(() => timetableDate(Date.now()))
  const [classRecord, setClassRecord] = useState(null)
  useClassStartClock([classRecord])
  const [loadError, setLoadError] = useState('')

  const [form, setForm] = useState({
    class_date: '',
    start_time: '',
    end_time: '',
    venue: '',
    laboratory_id: '',
    reason: '',
  })

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [labValid, setLabValid] = useState(true)
  const [, setError] = useFeedbackState('error')

  const closeModal = () => {
    if (location.state?.backgroundLocation) {
      navigate(-1)
    } else {
      navigate('/published-classes', { replace: true })
    }
  }

  useEffect(() => {
    api.get(`/classes/${id}`)
      .then((res) => {
        const c = res.data.data
        setClassRecord(c)
        setForm({
          class_date: timetableClassDate(c.class_date),
          start_time: String(c.start_time || '').substring(0, 5),
          end_time: String(c.end_time || '').substring(0, 5),
          venue: c.venue || '',
          laboratory_id: c.laboratory_id || '',
          reason: '',
        })
      })
      .catch(() => setLoadError('Failed to load class'))
      .finally(() => setLoading(false))
  }, [id, setError])

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    if (isClassLocked(classRecord)) { setError('Classes cannot be changed or deleted after their start time.'); return }
    if (isPastClassDate(form.class_date)) { setError('Classes cannot be scheduled on past dates.'); return }
    if (!labValid) { setError('Select an available laboratory before rescheduling.'); return }
    setSaving(true)
    setError('')

    try {
      await api.post(`/classes/${id}/reschedule`, { ...form,
        laboratory_id: form.laboratory_id ? Number(form.laboratory_id) : null,
        venue: form.laboratory_id ? form.venue : null,
      })
      window.dispatchEvent(new Event('classes-updated'))
      closeModal()
    } catch (err) {
      if (err.response?.data?.errors?.laboratory_id) window.dispatchEvent(new Event('labs-updated'))
      setError(Object.values(err.response?.data?.errors || {}).flat().join(' ') || err.response?.data?.message || 'Failed to reschedule')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-sm">
        <Card role="dialog" aria-modal="true" className="w-full max-w-xl rounded-xl bg-white p-6 shadow-2xl">
          <LoadingPanel />
        </Card>
      </div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) closeModal()
      }}
    >
      <Card role="dialog" aria-modal="true" aria-labelledby="reschedule-title" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h1 id="reschedule-title" className="text-lg font-bold text-slate-800">Reschedule Class</h1>
          <Button type="button" onClick={closeModal} disabled={saving} aria-label="Close reschedule dialog" className="flex h-9 w-9 items-center justify-center rounded-lg text-2xl leading-none text-slate-400 hover:bg-slate-100 disabled:opacity-50">×</Button>
        </header>

        

        {loadError || isClassLocked(classRecord) ? <div className="space-y-4 p-5">
          <p role="alert" className="text-sm text-slate-600">{loadError || 'Classes cannot be changed or deleted after their start time.'}</p>
          <Button type="button" onClick={closeModal}>Close</Button>
        </div> : <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label className="block text-sm font-medium mb-1">New Date *</label>
            <input
              type="date"
              name="class_date"
              min={today}
              value={form.class_date}
              onChange={handleChange}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Start Time *</label>
              <input
                type="time"
                name="start_time"
                value={form.start_time}
                onChange={handleChange}
                required
                className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">End Time *</label>
              <input
                type="time"
                name="end_time"
                value={form.end_time}
                onChange={handleChange}
                required
                className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
              />
            </div>
          </div>

          <LaboratoryField value={form.laboratory_id} selectedName={form.venue} excludeClassId={id}
            classDate={form.class_date} startTime={form.start_time} endTime={form.end_time} disabled={saving}
            onValidityChange={setLabValid}
            onChange={(labId, name) => setForm((previous) => ({ ...previous, laboratory_id: labId, venue: name }))} />

          <div>
            <label className="block text-sm font-medium mb-1">Reason</label>
            <textarea
              name="reason"
              value={form.reason}
              onChange={handleChange}
              rows="3"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
            <Button
              type="submit"
              disabled={saving || !labValid}
              className="w-full rounded-lg bg-[#7A0019] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#620015] disabled:opacity-50 sm:w-auto"
            >
              {saving ? 'Saving...' : 'Reschedule'}
            </Button>
            <Button
              type="button"
              onClick={closeModal}
              disabled={saving}
              className="w-full rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 sm:w-auto"
            >
              Cancel
            </Button>
          </div>
        </form>}
      </Card>
    </div>
  )
}

export default RescheduleClass
