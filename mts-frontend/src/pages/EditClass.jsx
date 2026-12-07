import { getStaffOptions } from '../api/staffOptions'
import useClassStartClock from '../hooks/useClassStartClock'
import Select from '../components/ui/Select'
import { LoadingPanel } from '../components/ui/Skeleton'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import { useFeedbackState } from '../utils/feedback'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import api from '../api/axios'
import LecturerPicker from '../components/LecturerPicker'
import LaboratoryField from '../components/LaboratoryField'
import { timetableClassDate, timetableDate } from '../utils/publicClassSchedule'
import { isClassLocked, isPastClassDate } from '../utils/classSchedule'
import useAuth from '../hooks/useAuth'
import { canEditClass } from '../utils/classPermissions'

function EditClass() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()
  const [today] = useState(() => timetableDate(Date.now()))
  const [classRecord, setClassRecord] = useState(null)
  useClassStartClock([classRecord])
  const isGroupClass = Boolean(classRecord?.group_name?.trim())

  const [activityTypes, setActivityTypes] = useState([])
  const [staffList, setStaffList] = useState([])
  const [assignedStaff, setAssignedStaff] = useState([])
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [labValid, setLabValid] = useState(true)
  const [form, setForm] = useState({
    activity_type_id: '',
    topic: '',
    group_name: '',
    class_date: '',
    start_time: '',
    end_time: '',
    venue: '',
    laboratory_id: '',
    staff_ids: [],
  })

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [, setError] = useFeedbackState('error')

  const closeModal = () => {
    if (location.state?.backgroundLocation) {
      navigate(-1)
    } else {
      navigate('/classes', { replace: true })
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError('')
    Promise.all([
      api.get(`/classes/${id}`, { signal: controller.signal }),
      api.get('/activity-types', { signal: controller.signal }),
      getStaffOptions('/staff-options?eligibility=lecturer', { signal: controller.signal }),
    ])
      .then(([classRes, atRes, stRes]) => {
        if (controller.signal.aborted) return
        const c = classRes.data.data
        setClassRecord(c)
        setForm({
          activity_type_id: c.activity_type_id || '',
          topic: c.topic || '',
          group_name: c.group_name || '',
          class_date: timetableClassDate(c.class_date),
          start_time: String(c.start_time || '').substring(0, 5),
          end_time: String(c.end_time || '').substring(0, 5),
          venue: c.venue || '',
          laboratory_id: c.laboratory_id || '',
          staff_ids: (c.staff || []).map((s) => Number(s.id)),
        })
        setActivityTypes(atRes.data.data || [])
        setStaffList(stRes.data.data || [])
        setAssignedStaff(c.staff || [])
      })
      .catch((error) => { if (!controller.signal.aborted) setLoadError(error.response?.data?.message || 'Could not load the class and its lecturer selections. Please retry.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [id, reload])

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    if (!form.topic.trim()) { setError('Enter a topic for the class.'); return }
    if (!canEditClass(user, classRecord)) { setError('This class is no longer editable.'); return }
    if (isPastClassDate(form.class_date)) { setError('Classes cannot be scheduled on past dates.'); return }
    if (form.end_time <= form.start_time) { setError('End time must be after start time.'); return }
    if (!labValid) { setError('Select an available laboratory before saving.'); return }
    setSaving(true)
    setError('')

    try {
      await api.put(`/classes/${id}`, {
        ...form,
        topic: form.topic.trim(),
        group_name: isGroupClass ? form.group_name.trim() || null : null,
        laboratory_id: form.laboratory_id ? Number(form.laboratory_id) : null,
        venue: form.laboratory_id ? form.venue : null,
        activity_type_id: Number(form.activity_type_id),
      })
      window.dispatchEvent(new Event('classes-updated'))
      closeModal()
    } catch (err) {
      if (err.response?.data?.errors?.laboratory_id) window.dispatchEvent(new Event('labs-updated'))
      setError(Object.values(err.response?.data?.errors || {}).flat().join(' ') || err.response?.data?.message || 'Failed to update class')
    } finally {
      setSaving(false)
    }
  }

  const accessError = !loading && !loadError && !canEditClass(user, classRecord)
    ? isClassLocked(classRecord) ? 'Classes cannot be changed or deleted after their start time.' : 'This class is outside your assignment or is no longer editable.' : ''
  const inputClass = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#7A0019] focus:ring-2 focus:ring-[#7A0019]/10'

  return <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-sm"
    onClick={(event) => { if (event.target === event.currentTarget && !saving) closeModal() }}>
    <Card role="dialog" aria-modal="true" aria-labelledby="edit-class-title"
      className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
        <h1 id="edit-class-title" className="text-lg font-bold text-slate-800 sm:text-xl">Edit Class</h1>
        <Button type="button" onClick={closeModal} disabled={saving} aria-label="Close edit class dialog"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m5 5 10 10M15 5 5 15" strokeLinecap="round" /></svg>
        </Button>
      </div>
      {loading ? <div className="overflow-y-auto p-5 sm:p-6"><LoadingPanel /></div>
        : loadError || accessError ? <div className="space-y-4 overflow-y-auto p-5 sm:p-6">
            <p role="alert" className="text-sm text-slate-600">{loadError || accessError}</p>
            <div className="flex gap-3"><Button onClick={() => setReload((current) => current + 1)}>Retry</Button><Button onClick={closeModal}>Close</Button></div>
          </div>
        : <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="edit-class-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <fieldset disabled={saving} className="min-w-0 space-y-4 p-5 disabled:opacity-60 sm:p-6">
              <div>
                <label htmlFor="edit-class-activity" className="mb-1 block text-sm font-medium text-slate-700">Activity Type</label>
                <Select id="edit-class-activity" name="activity_type_id" value={form.activity_type_id} onChange={handleChange} required className={inputClass}>
                  <option value="">Select activity</option>
                  {activityTypes.map((activity) => <option key={activity.id} value={activity.id}>{activity.name}</option>)}
                </Select>
              </div>
              <div>
                <label htmlFor="edit-class-topic" className="mb-1 block text-sm font-medium text-slate-700">Topic *</label>
                <input id="edit-class-topic" name="topic" required pattern=".*\S.*" maxLength={255} value={form.topic} onChange={handleChange} className={inputClass} />
              </div>
              {isGroupClass && <div>
                <label htmlFor="edit-group-name" className="mb-1 block text-sm font-medium text-slate-700">Group (optional)</label>
                <input id="edit-group-name" name="group_name" maxLength={255} value={form.group_name} onChange={handleChange} className={inputClass} />
              </div>}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {[
                  ['class_date', 'Date', 'date'], ['start_time', 'Start Time', 'time'], ['end_time', 'End Time', 'time'],
                ].map(([name, label, type]) => <div key={name}>
                  <label htmlFor={`edit-${name}`} className="mb-1 block text-sm font-medium text-slate-700">{label}</label>
                  <input id={`edit-${name}`} type={type} name={name} min={type === 'date' ? today : undefined} value={form[name]} onChange={handleChange} required className={inputClass} />
                </div>)}
              </div>
              <LaboratoryField id="edit-laboratory" value={form.laboratory_id} selectedName={form.venue} excludeClassId={id}
                classDate={form.class_date} startTime={form.start_time} endTime={form.end_time} disabled={saving}
                onValidityChange={setLabValid} onChange={(labId, name) => setForm((previous) => ({ ...previous, laboratory_id: labId, venue: name }))} />
              <LecturerPicker idPrefix="edit-lecturer" staffList={staffList} assignedStaff={assignedStaff} selectedIds={form.staff_ids}
                onChange={(staffIds) => setForm((previous) => ({ ...previous, staff_ids: staffIds }))} disabled={saving} />
            </fieldset>
            </div>
            <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
              <Button type="submit" disabled={saving || !labValid} variant="primary">{saving ? 'Saving...' : 'Update Class'}</Button>
              <Button type="button" onClick={closeModal} disabled={saving}>Cancel</Button>
            </div>
          </form>}
    </Card>
  </div>
}

export default EditClass
