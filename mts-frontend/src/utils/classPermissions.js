import { userHasRoleId } from './auth.js'
import { isClassLocked } from './classSchedule.js'

export function canEditClass(user, classItem) {
  if (!classItem || isClassLocked(classItem)) return false
  if (userHasRoleId(user, 1, 2)) return true

  const staffId = Number(user?.staff?.id)
  const assignment = classItem.batch_module
  if (!staffId || !assignment || assignment.status === 'completed'
    || ['conducted', 'cancelled'].includes(classItem.status)) return false

  return (userHasRoleId(user, 4) && [assignment.chair_id, assignment.deputy_chair_id].some((id) => Number(id) === staffId))
    || (userHasRoleId(user, 5) && [assignment.co_chair_id, assignment.second_manager_id]
      .some((id) => Number(id) === staffId))
}
