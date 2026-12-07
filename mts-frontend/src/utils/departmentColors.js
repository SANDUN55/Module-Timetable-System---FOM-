// Faculty directory division IDs. Local department primary keys are deliberately not used.
export const DEPARTMENT_PALETTE = Object.freeze({
  1: { name: 'Department of Anatomy', color: '#F875AA' },
  2: { name: 'Department of Biochemistry and Clinical Chemistry', aliases: ['Biochemistry'], color: '#8BC34A' },
  3: { name: 'Health Data Science Unit', color: '#ECC5FB' },
  4: { name: 'Department of Disability Studies', color: '#673AB7' },
  5: { name: 'Department of Family Medicine', color: '#3F51B5' },
  6: { name: 'Department of Forensic Medicine', color: '#8D9EFF' },
  7: { name: 'Department of Medical Microbiology', aliases: ['Microbiology'], color: '#009688' },
  8: { name: 'Department of Medicine', color: '#4CAF50' },
  9: { name: 'Department of Obstetrics & Gynaecology', color: '#CDDC39' },
  10: { name: 'Department of Paediatrics', color: '#FFC107' },
  11: { name: 'Department of Parasitology', color: '#FF9800' },
  12: { name: 'Department of Pathology', color: '#FF5722' },
  13: { name: 'Department of Pharmacology', color: '#FFD384' },
  14: { name: 'Department of Physiology', color: '#72FFFF' },
  15: { name: 'Department of Psychiatry', color: '#8BC34A' },
  16: { name: 'Department of Public Health', color: '#FFEB3B' },
  17: { name: 'Department of Surgery', color: '#FF87B2' },
  18: { name: 'Department of Medical Education', color: '#E6B76C' },
  19: { name: 'Molecular Medicine Unit', color: '#ECDA9E' },
})

const nameKey = (value) => String(value || '').trim().replace(/^department\s+of\s+/i, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '')

export function departmentColor(item) {
  const module = item?.batch_module || item
  const department = module?.convener_department || module?.chair?.department || module?.convener?.department
  if (!department) return null
  const name = nameKey(department.name)
  // Imported directories can repeat a division under another ID; legacy local names also differ.
  const match = Object.values(DEPARTMENT_PALETTE).find((entry) => [entry.name, ...(entry.aliases || [])].some((candidate) => name && name === nameKey(candidate)))
  return match?.color || DEPARTMENT_PALETTE[department.directory_source_id]?.color || null
}

const channels = (color) => [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16))
const mix = (color, target, weight) => '#' + channels(color).map((channel, index) => Math.round(channel * (1 - weight) + channels(target)[index] * weight).toString(16).padStart(2, '0')).join('').toUpperCase()

export function departmentTheme(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color || '')) return null
  color = color.toUpperCase()
  const dark = '#111827'
  return {
    color,
    surface: mix(color, '#FFFFFF', 0.7),
    text: dark,
    ink: mix(color, dark, 0.7),
    tint: mix(color, '#FFFFFF', 0.9),
    line: mix(color, '#FFFFFF', 0.6),
    deep: mix(color, '#000000', 0.3),
  }
}

export function departmentStyle(color) {
  const theme = departmentTheme(color)
  if (!theme) return undefined
  return {
    '--department-color': theme.color,
    '--department-surface': theme.surface,
    '--department-text': theme.text,
    '--department-ink': theme.ink,
    '--department-tint': theme.tint,
    '--department-line': theme.line,
    '--tone': theme.ink,
    '--deep': theme.deep,
    '--tint': theme.tint,
    '--line': theme.line,
  }
}

export function calendarDepartmentColors(item) {
  const theme = departmentTheme(departmentColor(item))
  return theme ? { backgroundColor: theme.surface, borderColor: theme.color, textColor: theme.text } : null
}
