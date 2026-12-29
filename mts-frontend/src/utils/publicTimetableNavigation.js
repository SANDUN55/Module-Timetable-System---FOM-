import { withPhase } from './moduleLabel.js'
const labelForBatch = (batch) => batch?.batch_number != null ? `Batch ${batch.batch_number}` : batch?.code || 'Batch'

export function timetableSidebarSections(directory) {
  const message = directory.loading ? 'Loading timetables…' : directory.error ? 'Timetables could not be loaded. Reload to try again.' : null
  return [
    {
      label: 'Available batches', collapsible: true,
      description: message || (!directory.batches.length ? 'No active batches available.' : null),
      items: directory.batches.map((batch) => ({
        path: `/public/calendar?batch_id=${encodeURIComponent(batch.id)}`,
        label: labelForBatch(batch), icon: 'layers',
      })),
    },
    {
      label: 'Available modules', collapsible: true,
      description: message || (!directory.batch_modules.length ? 'No active modules available.' : null),
      items: directory.batch_modules.map((item) => ({
        path: `/public/calendar?batch_module_id=${encodeURIComponent(item.id)}`,
        label: `${withPhase(labelForBatch(item.batch), item.module)} — ${item.module?.name || item.module?.code || 'Module'}`, icon: 'book',
      })),
    },
  ]
}

export function isPublicNavigationActive(path, pathname, search, hash) {
  const [targetPath, targetQuery] = path.split('?')
  if (!targetQuery) return path === pathname + hash
  if (targetPath !== pathname) return false
  const target = new URLSearchParams(targetQuery)
  const current = new URLSearchParams(search)
  if (current.has('batch_id') && current.has('batch_module_id')) return false
  return [...target].every(([key, value]) => current.get(key) === value)
}
