import { roleLabel } from '../utils/auth'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import useAuth from '../hooks/useAuth'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'

export default function SelectRole() {
  const { user, availableRoles, switchRole, switchingRole, logout } = useAuth()
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const select = async (id) => {
    setError('')
    try { await switchRole(id); navigate('/dashboard', { replace: true }) }
    catch (err) { setError(Object.values(err.response?.data?.errors || {}).flat().join(' ') || err.response?.data?.message || 'Could not activate this role.') }
  }
  return <main className="flex min-h-screen items-center justify-center bg-gray-50 p-5">
    <Card className="w-full max-w-lg space-y-5 rounded-2xl bg-white p-6 shadow-xl sm:p-8">
      <img src="/logo.png" alt="Faculty of Medicine" className="mx-auto h-16 w-16" />
      <div><h1 className="text-2xl font-bold text-[#7A0019]">Choose your role</h1><p className="mt-2 text-sm text-slate-600">Welcome, {user.name}. Choose which responsibilities to use. You can switch roles from the header anytime.</p></div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {availableRoles.length ? <div className="grid gap-3">{availableRoles.map((role) => <Button key={role.id} disabled={switchingRole} onClick={() => select(role.id)} className="w-full rounded-xl border border-gray-200 px-4 py-4 text-left font-semibold text-[#7A0019] hover:bg-rose-50">{roleLabel(role)}</Button>)}</div> : <p role="alert" className="text-sm text-slate-600">No valid system role is assigned. Please contact your administrator.</p>}
      <Button disabled={switchingRole} onClick={async () => { await logout(); navigate('/login', { replace: true }) }}>Sign out</Button>
    </Card>
  </main>
}
