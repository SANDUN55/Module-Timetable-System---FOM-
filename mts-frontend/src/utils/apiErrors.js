export function apiErrorMessage(error, fallback) {
  const data = error?.response?.data
  const details = data?.errors && typeof data.errors === 'object'
    ? Object.values(data.errors).flat().filter((message) => typeof message === 'string' && message.trim()).map((message) => message.trim())
    : []

  if (details.length) return [...new Set(details)].join('\n')
  return typeof data?.message === 'string' && data.message.trim() ? data.message.trim() : fallback
}
