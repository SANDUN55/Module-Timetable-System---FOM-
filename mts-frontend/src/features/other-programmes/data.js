import { createContext, useContext, useEffect, useState } from 'react'
import api from '../../api/axios'
import { apiErrorMessage } from '../../utils/apiErrors'
import { params } from './utils'

export const ProgrammeContext = createContext(null)
export const useProgrammes = () => useContext(ProgrammeContext)
export function useProgrammeRequest(path, values = {}) {
  const key = JSON.stringify(params(values))
  const [revision, setRevision] = useState(0)
  const requestKey = `${path}:${key}:${revision}`
  const [result, setResult] = useState({ key: '', data: null, loading: true, error: '' })
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    const timer = setTimeout(() => api.get(path, { params: JSON.parse(key), signal: controller.signal })
      .then((response) => { if (!controller.signal.aborted) setResult({ key: requestKey, data: response.data, loading: false, error: '' }) })
      .catch((error) => { if (!controller.signal.aborted) setResult({ key: requestKey, data: null, loading: false, error: apiErrorMessage(error, 'Could not load programme data.') }) }), 150)
    return () => { clearTimeout(timer); controller.abort() }
  }, [path, key, requestKey])
  const current = !path ? { data: null, loading: false, error: '' } : result.key === requestKey ? result : { data: null, loading: true, error: '' }
  return { ...current, reload: () => setRevision((value) => value + 1) }
}
