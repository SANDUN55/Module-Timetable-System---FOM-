import { useLayoutEffect, useRef } from 'react'

export default function ErrorAlert({ message, autoFocus = true, className = '' }) {
  const alertRef = useRef(null)

  useLayoutEffect(() => {
    if (!message || !autoFocus) return
    alertRef.current?.focus({ preventScroll: true })
    alertRef.current?.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [message, autoFocus])

  if (!message) return null

  return (
    <div ref={alertRef} role="alert" aria-atomic="true" tabIndex={-1}
      className={`min-w-0 whitespace-pre-line break-words rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-medium text-red-800 focus:outline-none focus:ring-2 focus:ring-red-400 ${className}`}>
      {message}
    </div>
  )
}
