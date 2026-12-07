import { useEffect, useState } from 'react'
import { classTiming } from '../utils/publicClassSchedule'

// Refresh permission-dependent controls at the next start, even on an idle page.
export default function useClassStartClock(classes) {
  const [clock, setClock] = useState(Date.now)
  let next = clock + 60000
  for (const item of classes) {
    if (!item) continue
    const { start } = classTiming(item)
    if (start !== null && start > clock) next = Math.min(next, start)
  }
  useEffect(() => {
    const timer = window.setTimeout(() => setClock(Date.now()), Math.max(1, next - Date.now()))
    const refresh = () => setClock(Date.now())
    window.addEventListener('focus', refresh)
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', refresh) }
  }, [clock, next])
  return clock
}
