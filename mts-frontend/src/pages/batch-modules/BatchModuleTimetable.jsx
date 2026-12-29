import { withPhase } from '../../utils/moduleLabel.js'
import Table from '../../components/ui/Table'
import EmptyState from '../../components/ui/EmptyState'
import { LoadingPanel } from '../../components/ui/Skeleton'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import ActionIcon from '../../components/ui/ActionIcon'
import { useFeedbackState, confirmClassDeletion, confirmPostponement } from '../../utils/feedback'
import { useEffect, useState } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import api from '../../api/axios'
import Layout from '../../components/Layout'
import useAuth from '../../hooks/useAuth'
import { timetableClassDate } from '../../utils/publicClassSchedule'
import { canEditClass } from '../../utils/classPermissions'
import ClassLockBadge from '../../components/ClassLockBadge'
import { userHasRoleId } from '../../utils/auth'

function BatchModuleTimetable() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { user, hasRole } = useAuth()
  const canAddClasses = hasRole('System Admin', 'Super Admin', 'Timetable Manager')
  const [batchModule, setBatchModule] = useState(null)
  const [classes, setClasses] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [, setError] = useFeedbackState('error')

  useEffect(() => {
    const loadModuleClasses = async () => {
      try {
        const [moduleResponse, classResponse] = await Promise.all([
          api.get(`/batch-modules/${id}`),
          api.get(`/classes?batch_module_id=${id}`),
        ])
        setBatchModule(moduleResponse.data?.data)
        setClasses(classResponse.data?.data || [])
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load this batch module.')
      } finally {
        setLoading(false)
      }
    }

    const refreshClasses = () => loadModuleClasses()
    loadModuleClasses()
    window.addEventListener('classes-updated', refreshClasses)
    return () => window.removeEventListener('classes-updated', refreshClasses)
  }, [id, setError])

  const changeClass = async (item, action) => {
    if (busyId !== null || !canEditClass(user, item)) return
    if (!await (action === 'delete' ? confirmClassDeletion(item.topic) : confirmPostponement())) return
    setBusyId(item.id)
    try {
      if (action === 'delete') await api.delete(`/classes/${item.id}`)
      else await api.post(`/classes/${item.id}/postpone`)
      window.dispatchEvent(new Event('classes-updated'))
    } catch (error) { setError(error.response?.data?.message || `Failed to ${action} class.`) }
    finally { setBusyId(null) }
  }

  const hasEditableClasses = classes.some((item) => canEditClass(user, item))

  return (
    <Layout>
      <div className="min-h-full bg-slate-50 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-6xl">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#7A0019]">Manage Module</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">
                {batchModule?.batch?.batch_number ?? '-'} · {batchModule?.module?.code || `Module #${batchModule?.module_id || ''}`}
              </h1>
              <p className="mt-1 break-words text-sm text-slate-500">
                {withPhase(batchModule?.module?.name || 'Classes assigned to this batch module', batchModule?.module)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => navigate(`/timetable?batch_module_id=${id}`)} variant="primary">Open calendar</Button>
              <Button
                onClick={() => navigate('/batch-modules')}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Back to modules
              </Button>
              {canAddClasses && batchModule?.status !== 'completed' && (
                <Button
                  onClick={() => navigate(`/classes/create?batch_module_id=${id}`, { state: { backgroundLocation: location, batchModules: [batchModule] } })}
                  className="rounded-lg bg-[#7A0019] px-4 py-2 text-sm font-semibold text-white hover:bg-[#620015]"
                >
                  Add Class
                </Button>
              )}
            </div>
          </div>

          

          <Card className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {loading ? <LoadingPanel /> : classes.length === 0 ? (
              <div className="p-10 text-center">
                <EmptyState description={<>New classes will appear in the Tentative Classes list.</>}>No classes added yet</EmptyState>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table className="w-full text-left text-sm">
                  <thead className="border-b bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Date</th>
                      <th className="px-4 py-3 font-semibold">Time</th>
                      <th className="px-4 py-3 font-semibold">Topic</th>
                      <th className="px-4 py-3 font-semibold">Activity</th>
                      <th className="px-4 py-3 font-semibold">Venue</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      {hasEditableClasses && <th className="px-4 py-3 text-right font-semibold">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {classes.map((classItem) => (
                      <tr key={classItem.id} className="border-b last:border-0">
                        <td className="px-4 py-3">{timetableClassDate(classItem.class_date) || '-'}</td>
                        <td className="whitespace-nowrap px-4 py-3">{String(classItem.start_time || '').slice(0, 5)} - {String(classItem.end_time || '').slice(0, 5)}</td>
                        <td className="px-4 py-3 font-medium text-slate-800">{classItem.topic || '-'}</td>
                        <td className="px-4 py-3">{classItem.activity_type?.name || '-'}</td>
                        <td className="px-4 py-3">{classItem.venue || '-'}</td>
                        <td className="px-4 py-3"><div className="flex flex-wrap items-center gap-2"><span className="capitalize">{classItem.status}</span>{userHasRoleId(user, 1, 2, 4, 5) && <ClassLockBadge classItem={classItem} />}</div></td>
                        {hasEditableClasses && <td className="px-4 py-3 text-right">{canEditClass(user, classItem) && <div className="flex justify-end gap-1.5">
                          <ActionIcon action="edit" title="Edit class" disabled={busyId !== null}
                            onClick={() => navigate(`/classes/${classItem.id}/edit`, { state: { backgroundLocation: location } })} />
                          <ActionIcon action="delete" title="Delete class" disabled={busyId !== null} onClick={() => changeClass(classItem, 'delete')} />
                          {!['conducted', 'cancelled', 'postponed'].includes(classItem.status) && <ActionIcon action="postpone" title="Postpone class" disabled={busyId !== null} onClick={() => changeClass(classItem, 'postpone')} />}
                        </div>}</td>}
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </Layout>
  )
}

export default BatchModuleTimetable
