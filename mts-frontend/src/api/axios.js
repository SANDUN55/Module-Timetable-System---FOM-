import axios from 'axios'
import { notify } from '../utils/feedback'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api',
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
})

// Automatically attach token if available
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use((response) => {
  if (response.data?.directory_stale && Number(response.config.params?.page || 1) === 1) {
    notify('StaffMed is unavailable. Showing the last synchronized staff list.', 'warning')
  }
  const method = response.config.method?.toLowerCase()
  if (!response.config.silentSuccess && ['post', 'put', 'patch', 'delete'].includes(method) && !response.config.url?.startsWith('/auth/') && response.data?.success !== false) {
    notify(response.data?.message || (method === 'delete' ? 'Removed successfully.' : 'Changes saved successfully.'), 'success', true)
  }
  return response
}, (error) => {
  if (error.response?.data?.code === 'ACTIVE_ROLE_REQUIRED') window.dispatchEvent(new Event('mts-role-required'))
  if (error.response?.data?.code === 'ACCOUNT_INACTIVE') window.dispatchEvent(new Event('mts-unauthenticated'))
  if (error.response?.status === 401 && !error.config?.url?.startsWith('/auth/login')) window.dispatchEvent(new Event('mts-unauthenticated'))
  return Promise.reject(error)
})

export default api
