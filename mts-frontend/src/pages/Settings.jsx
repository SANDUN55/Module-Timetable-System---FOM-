import { useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import api from '../api/axios'
import Layout from '../components/Layout'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import useAuth from '../hooks/useAuth'
import './Settings.css'

const EMPTY_PASSWORDS = { current_password: '', password: '', password_confirmation: '' }
const FIELDS = [
  { name: 'current_password', label: 'Current password', autoComplete: 'off' },
  { name: 'password', label: 'New password', autoComplete: 'new-password' },
  { name: 'password_confirmation', label: 'Confirm new password', autoComplete: 'new-password' },
]

function VisibilityIcon({ visible }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {visible ? <><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.5 5.3A11.7 11.7 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3.1 3.8M6.2 6.2A18 18 0 0 0 2 12s4 7 10 7a11 11 0 0 0 5.8-1.8" /></> : <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>}
  </svg>
}

export default function Settings() {
  const { user } = useAuth()
  const [passwords, setPasswords] = useState(EMPTY_PASSWORDS)
  const [visible, setVisible] = useState({})
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState('')
  const [saving, setSaving] = useState(false)
  const inputs = useRef({})
  const inFlight = useRef(false)

  if (user?.user_auth !== 'm') return <Navigate to="/dashboard" replace />

  const showErrors = (next) => {
    setErrors(next)
    const first = FIELDS.find(({ name }) => next[name])
    if (first) requestAnimationFrame(() => inputs.current[first.name]?.focus())
  }

  const submit = async (event) => {
    event.preventDefault()
    if (inFlight.current) return
    setMessage('')
    setSuccess('')
    const validation = {}
    if (!passwords.current_password) validation.current_password = 'Enter your current password.'
    if (passwords.password.length < 8) validation.password = 'Use at least 8 characters.'
    else if (passwords.password === passwords.current_password) validation.password = 'Choose a different password from your current one.'
    if (!passwords.password_confirmation) validation.password_confirmation = 'Confirm your new password.'
    else if (passwords.password !== passwords.password_confirmation) validation.password_confirmation = 'The new passwords do not match.'
    showErrors(validation)
    if (Object.keys(validation).length) return

    inFlight.current = true
    setSaving(true)
    try {
      const response = await api.put('/auth/password', passwords)
      setPasswords(EMPTY_PASSWORDS)
      setVisible({})
      setSuccess(response.data.message || 'Your password has been updated.')
    } catch (error) {
      const serverErrors = error.response?.data?.errors || {}
      const fieldErrors = Object.fromEntries(FIELDS.filter(({ name }) => serverErrors[name])
        .map(({ name }) => [name, Array.isArray(serverErrors[name]) ? serverErrors[name][0] : serverErrors[name]]))
      showErrors(fieldErrors)
      if (!Object.keys(fieldErrors).length) setMessage(error.response?.status === 429
        ? 'Too many attempts. Please wait a minute and try again.'
        : error.response?.data?.message || 'Could not update your password. Please try again.')
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return <Layout>
    <section className="account-settings" aria-labelledby="account-settings-title">
      <header className="account-settings-heading">
        <h1 id="account-settings-title">Settings</h1>
        <p>Manage your local account password.</p>
      </header>
      <Card as="section" className="password-settings" aria-labelledby="password-settings-title">
        <div className="password-settings-heading">
          <span className="password-settings-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></svg></span>
          <div><h2 id="password-settings-title">Change password</h2><p>Signed in as <strong>{user.username}</strong></p></div>
        </div>
        <form onSubmit={submit} noValidate autoComplete="off" aria-busy={saving} className="password-settings-form">
          <input type="text" name="username" autoComplete="username" value={user.username} readOnly className="sr-only" tabIndex={-1} aria-label="Username" />
          <div className="password-settings-notices" aria-live="polite" aria-atomic="true">
            {success && <p className="password-settings-success" role="status">{success}</p>}
            {message && <p className="password-settings-error" role="alert">{message}</p>}
          </div>
          {FIELDS.map(({ name, label, autoComplete }) => <div className="password-settings-field" key={name}>
            <label htmlFor={`settings-${name}`}>{label}</label>
            <div className={`password-settings-input${errors[name] ? ' has-error' : ''}`}>
              <input id={`settings-${name}`} name={name} ref={(node) => { inputs.current[name] = node }}
                type={visible[name] ? 'text' : 'password'} autoComplete={autoComplete} required maxLength={255}
                placeholder={name === 'current_password' ? 'Enter your current password' : undefined}
                minLength={name === 'current_password' ? undefined : 8} value={passwords[name]} disabled={saving}
                aria-invalid={errors[name] ? true : undefined}
                aria-describedby={errors[name] ? `settings-${name}-error` : name === 'password' ? 'settings-password-hint' : undefined}
                onChange={(event) => { setPasswords((current) => ({ ...current, [name]: event.target.value })); setErrors((current) => ({ ...current, [name]: '' })); setSuccess(''); setMessage('') }} />
              <button type="button" disabled={saving} aria-label={`${visible[name] ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-pressed={Boolean(visible[name])}
                onClick={() => setVisible((current) => ({ ...current, [name]: !current[name] }))}>
                <VisibilityIcon visible={visible[name]} />
              </button>
            </div>
            {name === 'password' && !errors[name] && <p id="settings-password-hint" className="password-settings-hint">At least 8 characters.</p>}
            {errors[name] && <p id={`settings-${name}-error`} className="password-settings-field-error" role="alert">{errors[name]}</p>}
          </div>)}
          <div className="password-settings-footer"><Button type="submit" variant="primary" disabled={saving} className="password-settings-submit">{saving ? 'Updating...' : 'Update password'}</Button></div>
        </form>
      </Card>
    </section>
  </Layout>
}
