import { useCallback, useState } from 'react'

let sequence = 0
const subscribers = new Set()
let recentSuccess = 0
export function notify(message, type = 'success', fromApi = false) {
  if (!message || typeof message !== 'string') return
  if (type === 'success' && !fromApi && Date.now() - recentSuccess < 300) return
  if (type === 'success' && fromApi) recentSuccess = Date.now()
  subscribers.forEach((subscriber) => subscriber({ id: ++sequence, message, type }))
}

export function useFeedbackState(type = 'error') {
  const [value, setValue] = useState('')
  const update = useCallback((next) => {
    setValue(next)
    if (typeof next === 'string' && next) notify(next, type)
  }, [type])
  return [value, update]
}

export let confirmationHandler
export function confirmAction(message, options = {}) {
  return confirmationHandler ? confirmationHandler(message, options) : Promise.resolve(false)
}


export function confirmClassDeletion(topic) {
  return confirmAction(topic || 'This action cannot be undone.', { title: 'Delete class?', action: 'Delete', icon: 'trash' })
}

export function confirmPostponement(topic) {
  return confirmAction(topic ? `${topic} will be hidden from the published timetable.` : 'This class will be hidden from the published timetable.', {
    title: 'Postpone class?', action: 'Postpone', icon: 'clock',
  })
}

export function registerFeedback(receive, handler) {
  subscribers.add(receive)
  confirmationHandler = handler
  return () => { subscribers.delete(receive); if (confirmationHandler === handler) confirmationHandler = undefined }
}
