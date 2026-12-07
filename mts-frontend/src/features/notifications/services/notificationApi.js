import api from '../../../api/axios'

export const notificationApi = {
  global: (is_enabled) => api.put('/notification-settings/global', { is_enabled }),
  event: (key, data) => api.put('/notification-settings/events/' + key, data),
  user: (id, data) => api.put('/notification-settings/users/' + id, data),
  template: (key, data) => api.put('/notification-templates/' + key, data),
  preview: (key, data) => api.post('/notification-templates/' + key + '/preview', data, { silentSuccess: true }),
  restore: (key) => api.post('/notification-templates/' + key + '/restore'),
  retry: (id) => api.post('/notification-logs/' + id + '/retry'),
  test: (email) => api.post('/notification-test-email', { email }),
}
export const errorMessage = (error) => Object.values(error.response?.data?.errors || {}).flat().join(' ') || error.response?.data?.message || 'The request could not be completed. Please try again.'
export const notificationTime = (value) => value ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Colombo' }) : 'No activity yet'
