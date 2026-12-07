import { roleLabel } from '../utils/auth'
import { notify } from '../utils/feedback'
import { useNavigate } from 'react-router-dom'
import useAuth from '../hooks/useAuth'
import Select from './ui/Select'

export default function RoleSwitcher() {
  const { availableRoles, activeRole, canSwitchRoles, switchRole, switchingRole } = useAuth()
  const navigate = useNavigate()
  if (!canSwitchRoles) return null
  return <div className="mts-header-role w-32 sm:w-48">
    <label htmlFor="active-role" className="block text-[10px] font-medium text-slate-500">Working as</label>
    <Select id="active-role" aria-label="Active role" value={activeRole?.id || ''} disabled={switchingRole} searchable={false}
      className="w-full rounded-lg border border-gray-200 bg-white text-xs"
      onValueChange={async (id) => {
        if (!id || Number(id) === Number(activeRole?.id)) return
        try { await switchRole(id); navigate('/dashboard', { replace: true }) }
        catch (err) { notify(Object.values(err.response?.data?.errors || {}).flat().join(' ') || err.response?.data?.message || 'Could not switch role.', 'error') }
      }}>
      {availableRoles.map((role) => <option key={role.id} value={role.id}>{roleLabel(role)}</option>)}
    </Select>
  </div>
}
