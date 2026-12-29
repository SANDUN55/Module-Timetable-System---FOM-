import { withPhase } from '../utils/moduleLabel.js'
import { useCallback, useState } from 'react'

const active = { label: 'Status', get: (item) => item.is_active === false || item.is_active === 0 ? 'disabled' : 'active', name: (item) => item.is_active === false || item.is_active === 0 ? 'Disabled' : 'Active' }
const batch = { label: 'Batch', get: (item) => item.batch_id || item.batch?.id, name: (item) => `Batch ${item.batch?.batch_number || item.batch?.code || item.batch_id}` }
const module = { label: 'Module', get: (item) => item.module_id || item.module?.id, name: (item) => withPhase(item.module?.code || item.module?.name, item.module) }
const presets = {
  users: [{ label: 'Role', get: (item) => (item.roles?.length ? item.roles : [item.role]).filter(Boolean).map((role) => role.id), name: (item) => (item.roles?.length ? item.roles : [item.role]).filter(Boolean).map((role) => role.name) }, { label: 'Authentication', get: (item) => item.user_auth || 'm', name: (item) => item.user_auth === 'l' ? 'External' : 'Local' }, active],
  modules: [{ label: 'Phase', get: (item) => item.phase_id || item.phase?.id, name: (item) => item.phase?.name }, { label: 'Strand', get: (item) => item.strand_id || item.strand?.id, name: (item) => item.strand?.name }, active],
  strands: [{ label: 'Phase', get: (item) => item.phase_id || item.phase?.id, name: (item) => item.phase?.name }, active],
  batches: [{ label: 'Academic year', get: (item) => item.academic_year, name: (item) => item.academic_year }, { label: 'Status', get: (item) => item.is_completed ? 'completed' : active.get(item), name: (item) => item.is_completed ? 'Completed' : active.name(item) }],
  batchModules: [batch, module],
  representatives: [batch, active],
  assignments: [batch, module],
  staff: [{ label: 'Department', get: (item) => item.department_id || item.department?.id, name: (item) => item.department?.name }],
}

export default function useListFilters(items, preset, onFilterChange) {
  const [values, setValues] = useState({})
  const definitions = presets[preset] || []
  const listFilters = definitions.map((definition) => ({
    label: definition.label,
    value: values[definition.label] || 'all',
    onChange: (value) => { setValues((current) => ({ ...current, [definition.label]: value })); onFilterChange?.() },
    options: [{ value: 'all', label: `All ${definition.label.toLowerCase()}` }, ...Array.from(new Map(items.flatMap((item) => {
      const values = [definition.get(item)].flat(), names = [definition.name(item)].flat()
      return values.map((value, index) => [String(value ?? ''), names[index]])
    }).filter(([value, label]) => value && label))).map(([value, label]) => ({ value, label: String(label) })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))],
  }))
  const matchesList = useCallback((item) => (presets[preset] || []).every((definition) => !values[definition.label] || values[definition.label] === 'all' || [definition.get(item)].flat().some((value) => String(value) === values[definition.label])), [preset, values])
  return { listFilters, matchesList, resetListFilters: () => { setValues({}); onFilterChange?.() } }
}
