import { withPhase } from '../utils/moduleLabel.js'
import { useState } from 'react'

export default function useClassFilters(classes, status, setStatus) {
  const [batch, setBatch] = useState('all')
  const [module, setModule] = useState('all')
  const [activity, setActivity] = useState('all')
  const options = (getValue, getLabel, allLabel) => [{ value: 'all', label: allLabel }, ...Array.from(new Map(classes.map((item) => [String(getValue(item) || ''), getLabel(item)]).filter(([value, label]) => value && label)).entries()).map(([value, label]) => ({ value, label: String(label) })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))]
  const batchId = (item) => item.batch_module?.batch_id || item.batch_module?.batch?.id
  const moduleId = (item) => item.batch_module?.module_id || item.batch_module?.module?.id
  return {
    dropdownFilters: [
      { label: 'Batch', value: batch, onChange: setBatch, options: options(batchId, (item) => `Batch ${item.batch_module?.batch?.batch_number || item.batch_module?.batch?.code || batchId(item)}`, 'All batches') },
      { label: 'Module', value: module, onChange: setModule, options: options(moduleId, (item) => withPhase(item.batch_module?.module?.code || item.batch_module?.module?.name, item.batch_module?.module), 'All modules') },
      { label: 'Status', value: status, onChange: setStatus, options: options((item) => String(item.status || 'draft').toLowerCase(), (item) => String(item.status || 'draft').replace(/_/g, ' '), 'All statuses') },
      { label: 'Activity', value: activity, onChange: setActivity, options: options((item) => item.activity_type_id || item.activity_type?.id, (item) => item.activity_type?.name, 'All activities') },
    ],
    matchesDropdowns: (item) => (batch === 'all' || String(batchId(item)) === batch) && (module === 'all' || String(moduleId(item)) === module) && (activity === 'all' || String(item.activity_type_id || item.activity_type?.id) === activity) && (status === 'all' || String(item.status || 'draft').toLowerCase() === status),
    resetDropdowns: () => { setBatch('all'); setModule('all'); setActivity('all'); setStatus('all') },
  }
}
