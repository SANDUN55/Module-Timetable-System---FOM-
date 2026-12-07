import { useEffect, useState } from 'react'
import api from '../api/axios'
import Select from './ui/Select'
import { labLabel } from '../utils/laboratories'

const displayTime = (time) => {
  const [hour, minute] = time.split(':')
  return `${Number(hour) % 12 || 12}:${minute} ${Number(hour) < 12 ? 'AM' : 'PM'}`
}

export default function LaboratoryField({ id = 'laboratory', value, selectedName, classDate, startTime, endTime,
  excludeClassId, onChange, onValidityChange, onHoursWarningChange, hoursWarningId, disabled = false, hideLabel = false }) {
  const [result, setResult] = useState({ key: '', labs: [], error: '' })
  const [retry, setRetry] = useState(0)
  const validWindow = Boolean(classDate && startTime && endTime && startTime < endTime)
  const scheduleMessage = !classDate ? 'Choose a date to load available venues.'
    : !startTime ? 'Choose a start time to load available venues.'
      : !endTime ? 'Choose an end time to load available venues.'
        : startTime >= endTime ? 'End time must be after start time to load available venues.' : ''
  const key = `${classDate}|${startTime}|${endTime}|${excludeClassId || ''}|${retry}`
  const ready = result.key === key
  const available = ready && !result.error && result.labs.some((lab) => String(lab.id) === String(value))
  const valid = !value || (validWindow && available)

  useEffect(() => {
    const refresh = () => setRetry((value) => value + 1)
    window.addEventListener('labs-updated', refresh)
    window.addEventListener('classes-updated', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('labs-updated', refresh)
      window.removeEventListener('classes-updated', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  useEffect(() => { onValidityChange?.(valid) }, [valid, onValidityChange])

  useEffect(() => {
    if (!validWindow) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api.get('/laboratories/available', { signal: controller.signal, params: {
        class_date: classDate, start_time: startTime, end_time: endTime,
        ...(excludeClassId ? { exclude_class_id: excludeClassId } : {}),
      } }).then(({ data }) => {
        if (!controller.signal.aborted) setResult({ key, labs: data.data || [], error: '', bookingHours: data.meta?.booking_hours })
      }).catch((error) => {
        if (!controller.signal.aborted) setResult({ key, labs: [], error: error.response?.data?.message || 'Could not check laboratory availability. Please retry.' })
      })
    }, 150)
    return () => { clearTimeout(timer); controller.abort() }
  }, [key, validWindow, classDate, startTime, endTime, excludeClassId])

  const labs = ready && validWindow ? result.labs : []
  const bookingHours = result.bookingHours
  const outsideHours = ready && validWindow && bookingHours && (startTime < bookingHours.start || endTime > bookingHours.end)
  const hoursMessage = outsideHours ? `No venues cover ${displayTime(startTime)}–${displayTime(endTime)}. Venue booking hours are ${displayTime(bookingHours.start)}–${displayTime(bookingHours.end)}. Adjust the times or select No venue.` : ''
  const showMessage = !hoursMessage || !onHoursWarningChange

  useEffect(() => { onHoursWarningChange?.(id, hoursMessage) }, [id, hoursMessage, onHoursWarningChange])

  const message = scheduleMessage ? scheduleMessage
    : !ready ? 'Checking laboratory availability…'
      : result.error || hoursMessage || (value && !available ? 'The selected laboratory is unavailable for this time. Choose another laboratory or clear the selection.'
        : labs.length ? (value ? 'This venue will be reserved when the class is saved.' : 'No venue selected. No laboratory reservation will be made.')
          : `No venues are available for ${displayTime(startTime)}–${displayTime(endTime)}. They may be booked or closed. Try another time or select No venue.`)

  return <div className="laboratory-field min-w-0 space-y-1.5">
    {!hideLabel && <label htmlFor={id} className="block text-sm font-medium">Venue</label>}
    <Select id={id} name="laboratory_id" value={value || ''} disabled={disabled}
      aria-label={hideLabel ? 'Venue' : undefined}
      aria-invalid={!valid} aria-describedby={showMessage ? `${id}-help` : hoursWarningId}
      onChange={(event) => {
        const selected = labs.find((lab) => String(lab.id) === event.target.value)
        onChange(selected ? Number(selected.id) : '', selected?.name || '')
      }}>
      <option value="">No venue</option>
      {value && !available && <option value={value} disabled>{selectedName || 'Selected laboratory'} — {ready ? 'unavailable' : 'checking'}</option>}
      {labs.map((lab) => <option key={lab.id} value={lab.id}>{labLabel(lab)}</option>)}
    </Select>
    {showMessage && <p id={`${id}-help`} role={!valid && ready ? 'alert' : 'status'} className={`text-xs leading-relaxed ${!valid && ready || result.error && ready ? 'text-red-700' : outsideHours ? 'text-amber-800' : 'text-slate-500'}`}>{message}</p>}
    {ready && result.error && <button type="button" onClick={() => setRetry((n) => n + 1)} className="text-xs font-semibold text-[#7A0019] underline">Retry availability</button>}
  </div>
}
