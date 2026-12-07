const scheduleFields = ['class_date', 'start_time', 'end_time']

export function groupSession(rowId, schedule = {}) {
  return {
    rowId, group_name: `Group ${rowId}`,
    ...Object.fromEntries(scheduleFields.map((field) => [field, schedule[field] || ''])),
    venue: '', laboratory_id: '', staff_ids: [],
  }
}

export function updateGroupField(groups, index, name, value) {
  const scheduleChange = scheduleFields.includes(name)
  return groups.map((group, position) => {
    if (position === index) {
      return { ...group, [name]: value,
        ...(index > 0 && scheduleChange ? { scheduleOverrides: { ...group.scheduleOverrides, [name]: true } } : {}),
      }
    }
    if (index === 0 && scheduleChange && !group.scheduleOverrides?.[name]) return { ...group, [name]: value }
    return group
  })
}
