import { useState } from 'react'
import Layout from '../components/Layout'
import LecturerHours from '../components/LecturerHours'
import FacultyTeachingHours from '../components/FacultyTeachingHours'
import ManualTeachingHours from '../components/ManualTeachingHours'
import useAuth from '../hooks/useAuth'

export default function LectureHours() {
  const { hasAnyRoleId, hasRole, user } = useAuth()
  const [refresh, setRefresh] = useState(0)
  return <Layout><div className="lecture-hours-page space-y-8">
    {hasAnyRoleId(1, 2, 3) ? <FacultyTeachingHours key={user?.id + ':' + user?.active_role?.id} refreshKey={refresh} /> : <LecturerHours key={user?.id + ':' + user?.active_role?.id} self={hasAnyRoleId(6)} />}
    {hasRole('Super Admin') && <ManualTeachingHours onSaved={() => setRefresh((n) => n + 1)} />}
  </div></Layout>
}
