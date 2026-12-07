import { Routes, Route, Navigate } from 'react-router-dom'
import useAuth from '../../hooks/useAuth'
import Layout from '../../components/Layout'
import { LoadingPanel } from '../../components/ui/Skeleton'
import Button from '../../components/ui/Button'
import { ProgrammeContext, useProgrammeRequest } from './data'
import { Notice } from './ui'
import Overview from './Overview'
import Catalog from './Catalog'
import Sessions from './Sessions'
import SessionForm from './SessionForm'
import SessionDetail from './SessionDetail'
import Reports from './Reports'
import './otherProgrammes.css'

export default function OtherProgrammes() {
  const { hasAnyRoleId } = useAuth()
  const isLecturer = hasAnyRoleId(6)
  const result = useProgrammeRequest('/other-programmes/options')
  const options = result.data?.data
  return <Layout><div className="other-programmes">
    {result.loading ? <LoadingPanel /> : result.error ? <><Notice>{result.error}</Notice><Button onClick={result.reload}>Retry</Button></> : !options?.capabilities?.view ? <Notice type="info">This role has no programme responsibilities. Contact the Super Admin if you need a programme assignment.</Notice> :
      <ProgrammeContext.Provider value={{ options, reloadOptions: result.reload }}><Routes>
        <Route index element={<Overview />} />
        <Route path="programmes" element={isLecturer ? <Navigate to="/other-programmes/sessions" replace /> : <Catalog key="programmes" kind="programmes" />} />
        <Route path="modules" element={isLecturer ? <Navigate to="/other-programmes/sessions" replace /> : <Catalog key="modules" kind="modules" />} />
        <Route path="batches" element={isLecturer ? <Navigate to="/other-programmes/sessions" replace /> : <Catalog key="batches" kind="batches" />} />
        <Route path="sessions" element={<Sessions key="sessions" />} />
        <Route path="sessions/create" element={<SessionForm key="create" />} />
        <Route path="sessions/:id/edit" element={<SessionForm />} />
        <Route path="sessions/:id" element={<SessionDetail />} />
        <Route path="approvals" element={<Sessions key="approval" queue="approval" />} />
        <Route path="verification" element={<Sessions key="verification" queue="verification" />} />
        <Route path="reports" element={isLecturer ? <Navigate to="/lecture-hours" replace /> : <Reports />} />
        <Route path="*" element={<Notice>Programme page not found.</Notice>} />
      </Routes></ProgrammeContext.Provider>}
  </div></Layout>
}
