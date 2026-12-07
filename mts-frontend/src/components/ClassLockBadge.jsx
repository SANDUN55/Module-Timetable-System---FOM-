import TimetableIcon from './ui/TimetableIcon'
import { isClassLocked } from '../utils/classSchedule'
import './ClassLockBadge.css'

export default function ClassLockBadge({ classItem, compact = false }) {
  if (!isClassLocked(classItem)) return null

  return <span className={`class-lock-badge${compact ? ' class-lock-badge-compact' : ''}`} title="Classes cannot be edited, rescheduled, or deleted after their start time.">
    <TimetableIcon name="lock" />
    <span className={compact ? 'sr-only' : undefined}>Locked</span>
  </span>
}
