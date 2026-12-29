import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import useAuth from './hooks/useAuth'
import { PageSkeleton } from './components/ui/Skeleton'

const SelectRole = lazy(() => import('./pages/SelectRole'))
const Login = lazy(() => import('./pages/Login'))
const PublicHome = lazy(() => import('./pages/PublicHome'))
const PublicCalendar = lazy(() => import('./pages/PublicCalendar'))
const UpcomingLectures = lazy(() => import('./pages/UpcomingLectures'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Settings = lazy(() => import('./pages/Settings'))
const NotificationDashboard = lazy(() => import('./features/notifications/pages/NotificationDashboard'))
const DeanManagement = lazy(() => import('./pages/DeanManagement'))
const Phases = lazy(() => import('./pages/Phases'))
const Users = lazy(() => import('./pages/Users'))
const TimetableManagers = lazy(() => import('./pages/TimetableManagers'))
const Modules = lazy(() => import('./pages/Modules'))
const CreateModule = lazy(() => import('./pages/modules/CreateModule'))
const EditModule = lazy(() => import('./pages/modules/EditModule'))
const Batches = lazy(() => import('./pages/Batches'))
const CreateBatch = lazy(() => import('./pages/batch/CreateBatch'))
const EditBatch = lazy(() => import('./pages/batch/EditBatch'))
const Staff = lazy(() => import('./pages/Staff'))
const CreateStaff = lazy(() => import('./pages/staff/CreateStaff'))
const Classes = lazy(() => import('./pages/Classes'))
const CreateClass = lazy(() => import('./pages/CreateClass'))
const EditClass = lazy(() => import('./pages/EditClass'))
const PublishedClasses = lazy(() => import('./pages/DraftClasses'))
const RescheduleClass = lazy(() => import('./pages/RescheduleClass'))
const RescheduleRequests = lazy(() => import('./pages/RescheduleRequests'))
const LectureHours = lazy(() => import('./pages/LectureHours'))
const BatchModules = lazy(() => import('./pages/BatchModules'))
const CreateBatchModule = lazy(() => import('./pages/batch-modules/CreateBatchModule'))
const EditBatchModule = lazy(() => import('./pages/batch-modules/EditBatchModule'))
const BatchModuleTimetable = lazy(() => import('./pages/batch-modules/BatchModuleTimetable'))
const BatchRepresentatives = lazy(() => import('./pages/batch/BatchRepresentatives'))
const AssignRepresentatives = lazy(() => import('./pages/batch-modules/AssignRepresentatives'))
const RepresentativeClasses = lazy(() => import('./pages/RepresentativeClasses'))
const TimetableCalendar = lazy(() => import('./pages/TimetableCalendar'))
const TentativeTimetable = lazy(() => import('./pages/TentativeTimetable'))
const Strands = lazy(() => import('./pages/strand/Strands'))
const StrandForm = lazy(() => import('./pages/strand/StrandForm'))
const Holidays = lazy(() => import('./pages/holiday/Holidays'))
const LabAvailability = lazy(() => import('./pages/LabAvailability'))
const OtherProgrammes = lazy(() => import('./features/other-programmes/OtherProgrammes'))

function LoadingScreen() {
  return <div className="min-h-screen bg-[#f4f5f7] px-5 py-8 sm:px-8"><div className="mx-auto max-w-[1500px]"><PageSkeleton /></div></div>
}

// Use the server's canonical role identity for every management route.
function ProtectedRoute({ allowedRoleIds, permission, children }) {
  const { user, loading, switchingRole, hasAnyRoleId, hasPermission } = useAuth()

  if (loading || switchingRole) return <LoadingScreen />
  if (!user) return <Navigate to="/" replace />
  if (!user.active_role) return <Navigate to="/select-role" replace />
  if (permission && !hasPermission(permission)) return <Navigate to="/dashboard" replace />
  if (allowedRoleIds && !hasAnyRoleId(...allowedRoleIds)) return <Navigate to="/dashboard" replace />
  return children
}

const ADMIN = [1, 2]
const ACADEMIC = [1, 2, 3]
const SUPER = [1]
const CLASS_READ = [1, 2, 4, 5, 6]
const MODULE_READ = [1, 2, 3, 4, 5, 6, 7]
const CLASS_CREATE = [1, 2, 5]
const CLASS_EDIT = [1, 2, 4, 5]

function Restricted({ roles, permission, children }) {
  return <ProtectedRoute allowedRoleIds={roles} permission={permission}>{children}</ProtectedRoute>
}

function RoutedPages() {
  const { user, loading } = useAuth()
  const location = useLocation()
  const loginPortal = new URLSearchParams(location.search).get('portal')
  // Explicit portal choices must be validated even when another session exists.
  const isPortalLogin = ['staff', 'student', 'convener', 'conveyor'].includes(loginPortal)
  const backgroundLocation = location.pathname === '/classes/create' ? null : location.state?.backgroundLocation

  return (
    <>
      <Routes key={`${user?.id}:${user?.active_role?.id || 'selection'}`} location={backgroundLocation || location}>
        <Route path="/" element={<PublicHome />} />
        <Route path="/public/calendar" element={<PublicCalendar />} />
        <Route path="/upcoming-lectures" element={<UpcomingLectures />} />
        <Route path="/login" element={loading ? <LoadingScreen /> : user && !isPortalLogin ? <Navigate to="/dashboard" replace /> : <Login />} />
        <Route path="/select-role" element={loading ? <LoadingScreen /> : !user ? <Navigate to="/login" replace /> : user.active_role ? <Navigate to="/dashboard" replace /> : <SelectRole />} />
        <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
        <Route path="/notifications" element={<Restricted permission="notifications.manage"><NotificationDashboard /></Restricted>} />
        <Route path="/lecture-hours" element={<Restricted roles={[1, 2, 3, 4, 6]}><LectureHours /></Restricted>} />
        <Route path="/other-programmes/*" element={<Restricted roles={[1, 2, 3, 4, 5, 6]}><OtherProgrammes /></Restricted>} />

        <Route path="/dean" element={<Restricted permission="dean.manage"><DeanManagement /></Restricted>} />
        <Route path="/phases" element={<Restricted roles={ACADEMIC}><Phases /></Restricted>} />
        <Route path="/users" element={<Restricted permission="users.view"><Users /></Restricted>} />
        <Route path="/timetable-managers" element={<Restricted roles={[1, 2, 4]}><TimetableManagers /></Restricted>} />

        <Route path="/modules" element={<Restricted roles={ACADEMIC}><Modules /></Restricted>} />
        <Route path="/modules/create" element={<Restricted roles={ADMIN}><CreateModule /></Restricted>} />
        <Route path="/modules/:id/edit" element={<Restricted roles={ADMIN}><EditModule /></Restricted>} />
        <Route path="/batches" element={<Restricted roles={ACADEMIC}><Batches /></Restricted>} />
        <Route path="/batches/create" element={<Restricted roles={ACADEMIC}><CreateBatch /></Restricted>} />
        <Route path="/batches/:id/edit" element={<Restricted roles={ACADEMIC}><EditBatch /></Restricted>} />
        <Route path="/staff" element={<Restricted roles={SUPER}><Staff /></Restricted>} />
        <Route path="/staff/create" element={<Restricted roles={SUPER}><CreateStaff /></Restricted>} />
        <Route path="/strands" element={<Restricted roles={ACADEMIC}><Strands /></Restricted>} />
        <Route path="/strands/create" element={<Restricted roles={ACADEMIC}><StrandForm /></Restricted>} />
        <Route path="/strands/:id/edit" element={<Restricted roles={ACADEMIC}><StrandForm /></Restricted>} />
        <Route path="/holidays" element={<Restricted roles={ADMIN}><Holidays /></Restricted>} />
        <Route path="/batch-representatives" element={<Restricted roles={ADMIN}><BatchRepresentatives /></Restricted>} />
        <Route path="/representatives" element={<Restricted roles={[1, 2, 4]}><AssignRepresentatives /></Restricted>} />

        <Route path="/classes" element={<Restricted roles={CLASS_READ}><Classes /></Restricted>} />
        <Route path="/reschedule-requests" element={<Restricted roles={[1, 2, 4, 6]}><RescheduleRequests /></Restricted>} />
        <Route path="/classes/create" element={<Restricted roles={CLASS_CREATE}><CreateClass key={location.search} /></Restricted>} />
        <Route path="/classes/:id/edit" element={<Restricted roles={CLASS_EDIT}><EditClass /></Restricted>} />
        <Route path="/classes/:id/schedule" element={<Restricted roles={ADMIN}><RescheduleClass /></Restricted>} />
        <Route path="/published-classes" element={<Restricted roles={CLASS_READ}><PublishedClasses /></Restricted>} />
        <Route path="/tentative-timetable" element={<Restricted roles={[1, 2, 4]}><TentativeTimetable /></Restricted>} />
        <Route path="/my-classes" element={<Restricted roles={[1, 2, 7]}><RepresentativeClasses /></Restricted>} />

        <Route path="/batch-modules" element={<Restricted roles={MODULE_READ}><BatchModules /></Restricted>} />
        <Route path="/batch-modules/create" element={<Restricted roles={ACADEMIC}><CreateBatchModule /></Restricted>} />
        <Route path="/batch-modules/:id/edit" element={<Restricted roles={[1, 2, 3, 4]}><EditBatchModule /></Restricted>} />
        <Route path="/batch-modules/:id/timetable" element={<Restricted roles={MODULE_READ}><BatchModuleTimetable /></Restricted>} />
        <Route path="/timetable" element={<Restricted roles={MODULE_READ}><TimetableCalendar /></Restricted>} />
        <Route path="/lab-availability" element={<Restricted roles={[1, 2, 3, 4, 5, 7]}><LabAvailability /></Restricted>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      {backgroundLocation && (
        <Routes>
          <Route path="/classes/create" element={<Restricted roles={CLASS_CREATE}><CreateClass /></Restricted>} />
          <Route path="/classes/:id/edit" element={<Restricted roles={CLASS_EDIT}><EditClass /></Restricted>} />
          <Route path="/classes/:id/schedule" element={<Restricted roles={ADMIN}><RescheduleClass /></Restricted>} />
        </Routes>
      )}
    </>
  )
}

function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingScreen />}>
        <RoutedPages />
      </Suspense>
    </BrowserRouter>
  )
}

export default App
