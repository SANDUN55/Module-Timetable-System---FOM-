import { useEffect, useRef } from 'react'

export default function ErrorAlert({ message, autoFocus = true, className = '' }) {
  const alertRef = useRef(null)

  useEffect(() => {
    if (message && autoFocus) alertRef.current?.focus()
  }, [message, autoFocus])

  if (!message) return null

  return (
    <div ref={alertRef} role="alert" aria-atomic="true" tabIndex={-1}
      className={`min-w-0 whitespace-pre-line break-words rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-medium text-red-800 focus:outline-none focus:ring-2 focus:ring-red-400 ${className}`}>
      {message}
    </div>
  )
}
