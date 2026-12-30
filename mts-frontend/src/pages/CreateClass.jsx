import { moduleLabel } from '../utils/moduleLabel.js'
import { getStaffOptions } from '../api/staffOptions'
import Select from '../components/ui/Select'
import Table from '../components/ui/Table'
import Button from '../components/ui/Button'
import Layout from '../components/Layout'
import { useFeedbackState } from '../utils/feedback'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import api from '../api/axios'
import LecturerDropdown from '../components/LecturerDropdown'
import LaboratoryField from '../components/LaboratoryField'
import { classTime } from '../utils/timetable'
import { groupSession, updateGroupField } from '../utils/groupClasses'
import { timetableDate } from '../utils/publicClassSchedule'
import { isPastClassDate } from '../utils/classSchedule'
import './CreateClass.css'

const MAX_GROUPS = 30

function CreateClass() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const [today] = useState(() => timetableDate(Date.now()))
  const initialSchedule = {
    class_date: /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get('class_date') || '') ? searchParams.get('class_date') : '',
    start_time: classTime(searchParams.get('start_time')),
    end_time: classTime(searchParams.get('end_time')),
  }

  const [batchModules, setBatchModules] = useState(() => location.state?.batchModules || [])
  const [activityTypes, setActivityTypes] = useState([])
  const [staffLoading, setStaffLoading] = useState(true)
  const [staffList, setStaffList] = useState([])
  const [labValidity, setLabValidity] = useState({})
  const [groupVenueWarnings, setGroupVenueWarnings] = useState({})
  const setGroupVenueWarning = useCallback((id, message) => {
    setGroupVenueWarnings((previous) => previous[id] === message ? previous : { ...previous, [id]: message })
  }, [])
  const setLabValid = (key, valid) => setLabValidity((previous) => previous[key] === valid ? previous : { ...previous, [key]: valid })
  const [isGroupClass, setIsGroupClass] = useState(() => searchParams.get('type') === 'group')
  const groupFormStarted = useRef(searchParams.get('type') === 'group')
  const [groups, setGroups] = useState(() => [groupSession(1, initialSchedule)])
  const venueWarnings = [...new Set(groups.map((group) => groupVenueWarnings[`group-${group.rowId}-lab`]).filter(Boolean))]
  const nextGroupId = useRef(2)
  const [groupCount, setGroupCount] = useState('1')
  const resizeGroups = (count) => {
    const size = Math.max(1, Math.min(MAX_GROUPS, Math.trunc(count)))
    setGroupCount(String(size))
      const next = groups.slice(0, size)
      while (next.length < size) {
        const rowId = nextGroupId.current++
        next.push(groupSession(rowId, groups[0]))
      }
      setGroups(next)
  }
  const removeGroup = (rowId) => {
    if (groups.length <= 1) return
    setGroups((previous) => previous.filter((group) => group.rowId !== rowId))
    setGroupCount(String(groups.length - 1))
  }
  const updateGroup = (index, name, value) => setGroups((previous) => updateGroupField(previous, index, name, value))
  const chooseGroupClass = () => {
    if (!groupFormStarted.current) {
      setGroups([groupSession(1, form)])
      groupFormStarted.current = true
    }
    setIsGroupClass(true)
  }

  const [form, setForm] = useState({
    batch_module_id: searchParams.get('batch_module_id') || '',
    activity_type_id: '',
    topic: '',
    group_name: '',
    ...initialSchedule,
    venue: '',
    laboratory_id: '',
    staff_ids: [],
  })

  const [loading, setLoading] = useState(false)
  const submissionPending = useRef(false)
  const [, setError] = useFeedbackState('error')
  const [, setSuccess] = useFeedbackState('success')

  const closeModal = () => {
    if (location.state?.backgroundLocation) {
      navigate(-1)
    } else {
      navigate('/classes', { replace: true })
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    const load = (path, setter) => api.get(path, { signal: controller.signal })
      .then((response) => setter(response.data.data || []))
      .catch(() => {
        if (!controller.signal.aborted) setError('Failed to load form data')
      })
    // Populate each field as soon as its own request finishes.
    // A single module seed still needs the complete list for changing modules.
    if (!location.state?.batchModulesComplete) {
      load('/batch-modules', setBatchModules)
    }
    load('/activity-types', setActivityTypes)
    getStaffOptions('/staff-options?eligibility=lecturer', { signal: controller.signal })
      .then(({ data }) => setStaffList(data.data || []))
      .catch((err) => { if (!controller.signal.aborted) setError(apiErrorMessage(err, 'Could not load lecturers.')) })
      .finally(() => { if (!controller.signal.aborted) setStaffLoading(false) })
    return () => controller.abort()
  }, [location.state, setError])

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submissionPending.current) return
    setError('')
    setSuccess('')
    if (!form.topic.trim()) { setError('Enter a topic for the class.'); return }
    const sessions = isGroupClass ? groups : [form]
    if (sessions.some((session) => isPastClassDate(session.class_date))) {
      setError('Classes cannot be scheduled on past dates. Choose today or a future date for every class.')
      return
    }
    if (sessions.some((session) => session.laboratory_id && !labValidity[session.rowId || 'normal'])) {
      setError('Wait for laboratory availability to be checked, then select an available laboratory.')
      return
    }
    if (sessions.some((session) => session.end_time <= session.start_time)) {
      setError('End time must be after start time for every class.')
      return
    }
    submissionPending.current = true
    setLoading(true)

    try {
      await api.post('/classes', {
        ...(isGroupClass ? { topic: form.topic, groups: groups.map((group) => ({
          group_name: group.group_name, class_date: group.class_date, start_time: group.start_time,
          end_time: group.end_time, venue: group.laboratory_id ? group.venue : null,
          laboratory_id: group.laboratory_id ? Number(group.laboratory_id) : null, staff_ids: group.staff_ids,
        })) } : { ...form, laboratory_id: form.laboratory_id ? Number(form.laboratory_id) : null, venue: form.laboratory_id ? form.venue : null }),
        batch_module_id: Number(form.batch_module_id),
        activity_type_id: Number(form.activity_type_id),
        topic: form.topic.trim(),
      })

      setSuccess(isGroupClass ? `${groups.length} group classes created successfully` : 'Class created successfully')
      window.dispatchEvent(new Event('classes-updated'))
      closeModal()
    } catch (err) {
      if (err.response?.data?.errors?.laboratory_id) window.dispatchEvent(new Event('labs-updated'))
      setError([...new Set(Object.values(err.response?.data?.errors || {}).flat())].join(' ') || err.response?.data?.message || 'Failed to create class')
      submissionPending.current = false
      setLoading(false)
    }
  }

  return (
    <Layout>
    <div className={`class-create-page ${isGroupClass ? '' : 'class-normal-page'} mx-auto w-full max-w-7xl`}>
      <div className="class-page-heading">
        <div>
          <h1 id="create-class-title">{isGroupClass ? 'Add group class' : 'Create class'}</h1>
          {!isGroupClass && <p>Set the class details, schedule, and lecturers.</p>}
        </div>
        <Button type="button" onClick={closeModal} disabled={loading} className="class-back-link">
          {location.state?.backgroundLocation?.pathname === '/timetable' ? '← Back to calendar' : location.state?.backgroundLocation ? '← Back' : '← Back to classes'}
        </Button>
      </div>
      <div
        aria-labelledby="create-class-title"
        className="class-form-card"
      >

        
        

        <form onSubmit={handleSubmit} className="class-form space-y-4 p-5 sm:p-6">
          <div className="class-details">
          <div className="class-shared-grid">
          <div className="class-type-field min-w-0">
            <label htmlFor="class-kind" className="block text-sm font-medium mb-1">Class type</label>
            <div id="class-kind" className="class-type-toggle" role="group" aria-label="Class type">
              <button type="button" disabled={loading} aria-pressed={!isGroupClass} onClick={() => setIsGroupClass(false)}>Normal class</button>
              <button type="button" disabled={loading} aria-pressed={isGroupClass} onClick={chooseGroupClass}>Group class</button>
            </div>
          </div>
          {/* Batch Module */}
          <div className="class-batch-field min-w-0">
            <label htmlFor="class-batch-module" className="block text-sm font-medium mb-1">Batch module <span>*</span></label>
            <Select
              name="batch_module_id"
              id="class-batch-module"
              value={form.batch_module_id}
              onChange={handleChange}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            >
              <option value="">Select batch module</option>
              {batchModules.map((bm) => (
                <option key={bm.id} value={bm.id}>
                  Batch {bm.batch?.batch_number ?? '-'} – {moduleLabel(bm.module || { id: bm.module_id })}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-xs text-slate-500">Assign at least two active student representatives to the batch module before creating a class.</p>
          </div>

          {/* Activity Type */}
          <div className="min-w-0">
            <label htmlFor="class-activity" className="block text-sm font-medium mb-1">Activity type <span>*</span></label>
            <Select
              name="activity_type_id"
              id="class-activity"
              value={form.activity_type_id}
              onChange={handleChange}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            >
              <option value="">Select activity</option>
              {activityTypes.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </Select>
          </div>

          {/* Topic */}
          <div className="class-topic-field min-w-0">
            <label htmlFor="class-topic" className="block text-sm font-medium mb-1">Topic *</label>
            <input
              type="text"
              name="topic"
              id="class-topic"
              required
              maxLength={255}
              pattern=".*\S.*"
              placeholder="Enter the session topic"
              value={form.topic}
              onChange={handleChange}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            />
          </div>
          </div>
          </div>

          {/* Date + Time */}
          {isGroupClass ? (
            <section className="class-group-section space-y-4" aria-label="Group sessions">
              <div className="class-section-heading class-group-heading">
                <p className="class-group-help">Groups start with the first group’s date and time. Change any group as needed.</p>
              <div className="class-count-control">
                <label htmlFor="group-count">Groups <span> / {MAX_GROUPS} max</span></label>
                <div className="class-stepper">
                  <Button type="button" aria-label="Decrease number of groups" disabled={loading || groups.length <= 1}
                    onClick={() => resizeGroups(groups.length - 1)} className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-40">−</Button>
                  <input id="group-count" type="number" min="1" max={MAX_GROUPS} step="1" value={groupCount} disabled={loading}
                    onChange={(event) => {
                      const value = event.target.value
                      setGroupCount(value)
                      if (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_GROUPS) resizeGroups(Number(value))
                    }}
                    onBlur={() => resizeGroups(Number(groupCount) || groups.length)}
                    className="w-24 rounded-lg border border-gray-300 px-3 py-2 text-center" />
                  <Button type="button" aria-label="Increase number of groups" disabled={loading || groups.length >= MAX_GROUPS}
                    onClick={() => resizeGroups(groups.length + 1)} className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-40">+</Button>
                </div>
              </div>
              </div>
              {venueWarnings.length > 0 && <div id="group-venue-hours" role="status" className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                {venueWarnings.map((message) => <p key={message}>{message}</p>)}
              </div>}
              <div className="class-schedule-table overflow-x-auto rounded-lg border border-slate-200">
                <Table className="w-full text-left text-sm">
                  <colgroup><col style={{width:'17%'}} /><col style={{width:'15%'}} /><col style={{width:'12%'}} /><col style={{width:'12%'}} /><col style={{width:'16%'}} /><col style={{width:'23%'}} /><col style={{width:'5%'}} /></colgroup>
                  <thead className="bg-slate-50 text-slate-700">
                    <tr>
                      {['Group name *', 'Date *', 'Start time *', 'End time *', 'Venue', 'Lecturer', ''].map((label) => (
                        <th key={label} scope="col" className="px-3 py-3 font-semibold">{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {groups.map((group, index) => (
                      <tr key={group.rowId} className="align-top">
                    {[
                      ['group_name', 'Group name', 'text', true],
                      ['class_date', 'Date', 'date', true],
                      ['start_time', 'Start time', 'time', true],
                      ['end_time', 'End time', 'time', true],
                    ].map(([name, label, type, required]) => (
                      <td key={name} className="px-3 py-3">
                        <label htmlFor={`group-${index}-${name}`} className="sr-only">Group {index + 1}: {label}</label>
                        <div className="relative">
                        <input id={`group-${index}-${name}`} type={type} value={group[name]} required={required}
                          min={type === 'date' ? today : undefined}
                          disabled={loading}
                          maxLength={type === 'text' ? 255 : undefined}
                          onChange={(event) => updateGroup(index, name, event.target.value)}
                          className={`w-full min-w-28 rounded-lg border border-gray-300 px-3 py-2 ${name === 'group_name' ? 'pr-8' : ''}`} />
                        {name === 'group_name' && group.group_name && (
                          <button type="button" disabled={loading} aria-label={`Clear group name for row ${index + 1}`}
                            onClick={() => {
                              updateGroup(index, 'group_name', '')
                              document.getElementById(`group-${index}-group_name`)?.focus()
                            }}
                            className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7A0019]">
<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-3.5 w-3.5"><path d="m4 4 8 8M12 4l-8 8" strokeLinecap="round" /></svg></button>
                        )}
                        </div>
                      </td>
                    ))}
                        <td className="min-w-64 space-y-3 px-3 py-3">
                          <LaboratoryField hideLabel id={`group-${group.rowId}-lab`} value={group.laboratory_id} selectedName={group.venue}
                            classDate={group.class_date} startTime={group.start_time} endTime={group.end_time} disabled={loading}
                            onHoursWarningChange={setGroupVenueWarning} hoursWarningId="group-venue-hours"
                            onValidityChange={(valid) => setLabValid(group.rowId, valid)}
                            onChange={(labId, name) => setGroups((previous) => previous.map((item) => item.rowId === group.rowId
                              ? { ...item, laboratory_id: labId, venue: name } : item))} />
                        </td>
                        <td className="px-3 py-3">
                          <LecturerDropdown loading={staffLoading} id={`group-${group.rowId}-lecturer`} staffList={staffList}
                            selectedIds={group.staff_ids} disabled={loading}
                            onSelect={(id) => updateGroup(index, 'staff_ids', id === null ? [] : [id])} />

                        </td>
                        <td className="px-3 py-3">
                          <Button type="button" disabled={loading || groups.length <= 1}
                            aria-label={`Remove ${group.group_name || `Group ${index + 1}`}`}
                            title="Remove group"
                            onClick={() => removeGroup(group.rowId)}
                            className="class-remove-row">
                            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M4 5h12M8 3h4M6 5l.7 12h6.6L14 5M8.5 8v6M11.5 8v6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </section>
          ) : (<>
          <div className="class-normal-schedule">
          <div className="class-normal-schedule-grid">
            <div>
              <label htmlFor="normal-class-date" className="block text-sm font-medium mb-1">Date *</label>
              <input
                type="date"
                name="class_date"
                id="normal-class-date"
                min={today}
                value={form.class_date}
                onChange={handleChange}
                required
                className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
              />
            </div>
            <div>
              <label htmlFor="normal-start-time" className="block text-sm font-medium mb-1">Start time *</label>
              <input
                type="time"
                name="start_time"
                id="normal-start-time"
                value={form.start_time}
                onChange={handleChange}
                required
                className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
              />
            </div>
            <div>
              <label htmlFor="normal-end-time" className="block text-sm font-medium mb-1">End time *</label>
              <input
                type="time"
                name="end_time"
                id="normal-end-time"
                value={form.end_time}
                onChange={handleChange}
                required
                className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
              />
            </div>

          {/* Venue */}
          </div>
          </div>
          <div className="class-normal-location-grid">
          <div className="class-normal-venue">
            <LaboratoryField id="normal-laboratory" value={form.laboratory_id} selectedName={form.venue}
              classDate={form.class_date} startTime={form.start_time} endTime={form.end_time} disabled={loading}
              onValidityChange={(valid) => setLabValid('normal', valid)}
              onChange={(labId, name) => setForm((previous) => ({ ...previous, laboratory_id: labId, venue: name }))} />
          </div>

          <div className="class-normal-lecturers">
            <label className="block">Lecturers</label>
            <LecturerDropdown loading={staffLoading} id="normal-lecturer" staffList={staffList.filter((staff) => !form.staff_ids.includes(Number(staff.id)))}
              selectedIds={[]} disabled={loading}
              onSelect={(id) => { if (id) setForm((previous) => ({ ...previous, staff_ids: [...previous.staff_ids, id] })) }} />
            {form.staff_ids.length > 0 && <ul className="class-selected-lecturers">
              {form.staff_ids.map((id) => {
                const staff = staffList.find((person) => Number(person.id) === id)
                const name = staff ? [staff.title, staff.first_name, staff.last_name].filter(Boolean).join(' ') : `Staff ${id}`
                return <li key={id}><span>{name}</span><button type="button" disabled={loading} aria-label={`Remove ${name}`}
                  onClick={() => setForm((previous) => ({ ...previous, staff_ids: previous.staff_ids.filter((staffId) => staffId !== id) }))}>
                  <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m4 4 8 8M12 4l-8 8" strokeLinecap="round" /></svg>
                </button></li>
              })}
            </ul>}
          </div>
          </div>

          {/* Buttons */}
          </>)}
          <div className="class-form-footer flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
            <Button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#7A0019] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#620015] disabled:opacity-50 sm:w-auto"
            >
              {loading ? 'Saving...' : isGroupClass ? 'Create Group Classes' : 'Create Class'}
            </Button>
            <Button
              type="button"
              onClick={closeModal}
              disabled={loading}
              className="w-full rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 sm:w-auto"
            >
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
    </Layout>
  )
}

export default CreateClass
