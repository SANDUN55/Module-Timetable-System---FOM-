import { useCallback, useEffect, useState } from 'react'
import api from '../../../api/axios'
import { errorMessage } from '../services/notificationApi'

export default function useNotifications(path, params = {}) {
  const query = JSON.stringify(params)
  const [revision, setRevision] = useState(0)
  const [snapshot, setSnapshot] = useState({ key: '', data: null, error: '' })
  const identity = path + ':' + query
  const key = identity + ':' + revision
  const reload = useCallback(() => setRevision((value) => value + 1), [])
  useEffect(() => {
    if (!path) return undefined
    const controller = new AbortController()
    api.get(path, { params: JSON.parse(query), signal: controller.signal, timeout: 15000 })
      .then((response) => { if (!controller.signal.aborted) setSnapshot({ identity, key, data: response.data, error: '' }) })
      .catch((error) => { if (!controller.signal.aborted) setSnapshot({ identity, key, data: null, error: errorMessage(error) }) })
    return () => controller.abort()
  }, [identity, key, path, query])
  return { data: snapshot.identity === identity ? snapshot.data : null, loading: Boolean(path) && snapshot.key !== key,
    error: snapshot.key === key ? snapshot.error : '', reload }
}
