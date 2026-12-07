export const ROLES = Object.freeze({
  SUPER_ADMIN: 1,
  SYSTEM_ADMIN: 2,
  MANAGER: 3,
  MODULE_CHAIR: 4,
  TIMETABLE_MANAGER: 5,
  LECTURER: 6,
  BATCH_REPRESENTATIVE: 7,
})

const roleNames = {
  1: 'Super Admin',
  2: 'System Admin',
  3: 'Dean',
  4: 'Module Chair',
  5: 'Timetable Manager',
  6: 'Lecturer',
  7: 'Batch Representative',
}

const aliases = {
  'super admin': 1,
  'system admin': 2,
  manager: 3,
  'role manager': 3,
  dean: 3,
  'module chair': 4,
  'module convener': 4,
  'module convenor': 4,
  'module conveyor': 4,
  'timetable manager': 5,
  lecturer: 6,
  lecture: 6,
  'batch representative': 7,
  'batch reps': 7,
  'batch rep': 7,
  'student representative': 7,
}

function primaryRoleId(user) {
  const canonicalId = user?.role?.canonical_id
  if (canonicalId != null) return Number(canonicalId)
  const name = user?.role?.name || (typeof user?.role === 'string' ? user.role : user?.roles?.[0]?.name || user?.roles?.[0])
  if (name) return aliases[String(name).trim().toLowerCase()] || null
  const assignedId = user?.role?.id ?? user?.role_id
  return assignedId != null ? Number(assignedId) : null
}

export function getRoleIds(user) {
  const assigned = (user?.roles || []).map((role) => primaryRoleId({ role }))
  return [...new Set([primaryRoleId(user), ...assigned].filter((id) => id != null))]
}

export function getRoleId(user) {
  if (Object.hasOwn(user || {}, 'active_role')) {
    const active = user.active_role ? primaryRoleId({ role: user.active_role }) : null
    return active != null && getRoleIds(user).includes(active) ? active : null
  }
  const ids = getRoleIds(user)
  return ids.length === 1 ? ids[0] : null
}

export function getRoleName(user) {
  return roleNames[getRoleId(user)] || 'Account'
}

export function userHasRole(user, ...roles) {
  const active = getRoleId(user)
  return active != null && roles.flat().some((role) => active === aliases[String(role).trim().toLowerCase()])
}

export function userHasRoleId(user, ...roleIds) {
  const active = getRoleId(user)
  return active != null && roleIds.flat().some((roleId) => active === Number(roleId))
}

export function roleLabel(role) {
  return roleNames[primaryRoleId({ role })] || role?.name || 'Account'
}

// Sensitive administration is restricted even if stale permission data was cached.
export function hasPermission(user, permission) {
  const role = getRoleId(user)
  if (role == null) return false
  if (role === ROLES.SUPER_ADMIN) return true
  if (/^(users\.|roles\.|staff\.(view|manage)|dean\.|notifications\.(manage|send)|email[_-])/.test(permission)) return false
  return user?.permissions?.includes(permission) || false
}
