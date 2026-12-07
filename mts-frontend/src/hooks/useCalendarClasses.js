import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/axios'
import { useFeedbackState } from '../utils/feedback'

// Keep recent calendar data in memory, scoped to the signed-in user.
const calendarCache = new Map()
let calendarCacheUser = null
export default function useCalendarClasses(showDrafts, moduleId, userId, activeRoleId) {
  const scope = String(userId)
  const key = `${scope}:${activeRoleId}:${showDrafts}:${moduleId}`
  const cached = calendarCache.get(key)
  const [snapshot, setSnapshot] = useState(() => ({ key, data: cached }))
  const data = snapshot.key === key ? snapshot.data : cached
  const [refreshing, setRefreshing] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useFeedbackState('error')
  const changeVersion = useRef(0)
  const reload = useCallback(() => setRefresh((value) => value + 1), [])
  const acceptClass = useCallback((item) => {
    changeVersion.current += 1
    // Use the confirmed class without reloading catalogues or resetting the view.
    for (const cacheKey of calendarCache.keys()) {
      if (cacheKey !== key && cacheKey.startsWith(`${scope}:`)) calendarCache.delete(cacheKey)
    }
    const previous = calendarCache.get(key) || {}
    const statuses = showDrafts ? ['draft', 'scheduled', 'published', 'conducted'] : ['published', 'conducted']
    const included = statuses.includes(item.status) && (!moduleId || String(item.batch_module_id ?? item.batch_module?.id) === String(moduleId))
    const classes = (previous.classes || []).filter((entry) => String(entry.id) !== String(item.id))
    if (included) classes.push(item)
    const next = { ...previous, classes, hasClasses: true }
    calendarCache.set(key, next)
    setSnapshot({ key, data: next })
  }, [key, scope, showDrafts, moduleId])
  useEffect(() => {
    const onUpdate = (event) => event.detail?.class?.id ? acceptClass(event.detail.class) : reload()
    window.addEventListener('classes-updated', onUpdate)
    return () => window.removeEventListener('classes-updated', onUpdate)
  }, [acceptClass, reload])
  useEffect(() => {
    if (calendarCacheUser !== scope) {
      calendarCache.clear()
      calendarCacheUser = scope
    }
    const controller = new AbortController()
    const requestVersion = changeVersion.current
    setRefreshing(true)
    setError('')
    const update = (patch) => {
      if (controller.signal.aborted) return
      const next = { ...calendarCache.get(key), ...patch }
      calendarCache.set(key, next)
      // Bound memory when browsing many module calendars.
      if (calendarCache.size > 20) calendarCache.delete(calendarCache.keys().next().value)
      setSnapshot({ key, data: next })
    }
    const classesRequest = api.get('/classes', { params: moduleId ? { batch_module_id: moduleId } : {}, signal: controller.signal })
      .then((response) => {
        if (requestVersion !== changeVersion.current) return
        const statuses = showDrafts ? ['draft', 'scheduled', 'published', 'conducted'] : ['published', 'conducted']
        update({ classes: (response.data?.data || []).filter((item) => statuses.includes(String(item.status).toLowerCase())), hasClasses: true })
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.response?.data?.message || 'Failed to load timetable')
          update({ hasClasses: true })
        }
      })
    const catalogueRequest = (path, field) => api.get(path, { signal: controller.signal })
      .then((response) => update({ [field]: response.data?.data || [] }))
      .catch(() => { /* Preserve previously loaded catalogues on a transient failure. */ })
    Promise.allSettled([classesRequest, catalogueRequest('/holidays', 'holidays'), catalogueRequest('/batch-modules', 'modules')])
      .then(() => { if (!controller.signal.aborted) setRefreshing(false) })
    return () => controller.abort()
  }, [key, scope, showDrafts, moduleId, refresh, setError])
  return { classes: data?.classes || [], holidays: data?.holidays || [], modules: data?.modules || [],
    loading: !data?.hasClasses, refreshing, error, reload }
}
