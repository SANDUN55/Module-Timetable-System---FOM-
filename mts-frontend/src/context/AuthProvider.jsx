import { useEffect, useRef, useState } from 'react'
import { AuthContext } from './AuthContext'
import api from '../api/axios'
import { userHasRole, userHasRoleId, hasPermission } from '../utils/auth'


export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const authEpoch = useRef(0)
  const switchingRef = useRef(false)
  const [switchingRole, setSwitchingRole] = useState(false)
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('token')))

  useEffect(() => {
    const token = localStorage.getItem('token')
    if (!token) return

    // Validate the current account before granting access to protected pages.
    fetchCurrentUser()
  }, [])

  async function fetchCurrentUser() {
    if (switchingRef.current) return
    const epoch = ++authEpoch.current
    const token = localStorage.getItem('token')
    try {
      const response = await api.get('/auth/me')

      if (epoch !== authEpoch.current || token !== localStorage.getItem('token')) return
      const currentUser = response.data.data

      setUser(currentUser)
      const serialized = JSON.stringify(currentUser)
      if (localStorage.getItem('user') !== serialized) localStorage.setItem('user', serialized)
    } catch (error) {
      if (epoch !== authEpoch.current || token !== localStorage.getItem('token')) return
      console.error('Failed to load current user:', error)

      localStorage.removeItem('token')
      localStorage.removeItem('user')

      setUser(null)
    } finally {
      // Keep protected routes waiting until the latest account check finishes.
      if (epoch === authEpoch.current) setLoading(false)
    }
  }

  const login = async (username, password, portal) => {
    ++authEpoch.current
    const response = await api.post('/auth/login', {
      username,
      password,
      ...(portal ? { portal } : {}),
    })

    const data = response.data.data

    localStorage.setItem('token', data.token)
    localStorage.setItem(
      'user',
      JSON.stringify(data.user)
    )

    setUser(data.user)
    setLoading(false)

    return data.user
  }

  const switchRole = async (roleId) => {
    const epoch = ++authEpoch.current
    switchingRef.current = true
    setSwitchingRole(true)
    try {
      const response = await api.post('/auth/active-role', { role_id: Number(roleId) })
      if (epoch !== authEpoch.current) return
      setUser(response.data.data)
      localStorage.setItem('user', JSON.stringify(response.data.data))
      return response.data.data
    } finally { switchingRef.current = false; setSwitchingRole(false) }
  }

  useEffect(() => {
    const refresh = () => { if (localStorage.getItem('token')) fetchCurrentUser() }
    const clear = () => { ++authEpoch.current; localStorage.removeItem('token'); localStorage.removeItem('user'); setUser(null); setLoading(false) }
    const storage = (event) => {
      if (event.key !== 'user' && event.key !== 'token') return
      if (localStorage.getItem('token')) refresh()
      else clear()
    }
    window.addEventListener('mts-role-required', refresh)
    window.addEventListener('mts-unauthenticated', clear)
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', storage)
    return () => {
      window.removeEventListener('mts-role-required', refresh)
      window.removeEventListener('mts-unauthenticated', clear)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', storage)
    }
  }, [])

  const logout = async () => {
    ++authEpoch.current
    try {
      await api.post('/auth/logout')
    } catch (error) {
      console.error('Logout request failed:', error)
    } finally {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      setUser(null)
      setLoading(false)
    }
  }

  const hasRole = (...roles) => userHasRole(user, ...roles)
  const hasAnyRole = (...roles) => userHasRole(user, ...roles)
  const hasAnyRoleId = (...roleIds) => userHasRoleId(user, ...roleIds)

  return (
    <AuthContext.Provider
      value={{
        user,
        assignedRoles: user?.roles || [],
        availableRoles: user?.switchable_roles || user?.roles || [],
        activeRole: user?.active_role || null,
        canSwitchRoles: ((user?.switchable_roles || user?.roles)?.length || 0) > 1,
        switchRole,
        switchingRole,
        hasAssignedRole: (...roles) => (user?.roles || []).some((role) => roles.includes(role.name)),
        loading,
        login,
        logout,
        fetchCurrentUser,
        hasRole,
        hasAnyRole,
        hasAnyRoleId,
        hasPermission: (permission) => hasPermission(user, permission),
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

