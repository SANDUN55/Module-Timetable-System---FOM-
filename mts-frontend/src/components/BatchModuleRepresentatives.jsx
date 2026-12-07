import { useEffect, useState } from 'react'
import api from '../api/axios'
import { apiErrorMessage } from '../utils/apiErrors'

export default function BatchModuleRepresentatives({ batchId, selectedIds, onChange, retained = [], disabled }) {
  const [options, setOptions] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setOptions([])
    setError('')
    if (!batchId) { setLoading(false); return }
    setLoading(true)
    api.get('/batch-representatives', { params: { batch_id: batchId, active_only: 1, eligible_only: 1 } })
      .then((response) => { if (!cancelled) setOptions(response.data?.data || []) })
      .catch((err) => { if (!cancelled) setError(apiErrorMessage(err, 'Failed to load batch representatives. Close and reopen the editor to retry.')) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [batchId])

  const representatives = [...options]
  retained.forEach((rep) => {
    if (selectedIds.includes(Number(rep.id)) && !representatives.some((option) => Number(option.id) === Number(rep.id))) representatives.push(rep)
  })

  return <fieldset disabled={disabled}>
    <legend className="mb-2 text-sm font-medium text-slate-700">Batch Representatives (up to 4)</legend>
    {loading && <p className="text-sm text-slate-500">Loading representatives...</p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {!batchId && <p className="text-sm text-slate-500">Select a batch to load representatives.</p>}
    {batchId && !loading && !error && !representatives.length && <p className="text-sm text-slate-500">No active representatives for this batch.</p>}
    <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
      {representatives.map((rep) => {
        const id = Number(rep.id)
        const checked = selectedIds.includes(id)
        return <li key={id}><label className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-slate-50">
          <input type="checkbox" checked={checked} disabled={loading || (!checked && selectedIds.length >= 4)}
            onChange={() => onChange(checked ? selectedIds.filter((value) => value !== id) : [...selectedIds, id])} className="mt-1 accent-[#7A0019]" />
          <span className="min-w-0"><span className="block text-sm font-medium text-slate-700">{rep.student_id || rep.student_no || '-'}</span><span className="block text-sm text-slate-600">{rep.name}</span></span>
        </label></li>
      })}
    </ul>
  </fieldset>
}
