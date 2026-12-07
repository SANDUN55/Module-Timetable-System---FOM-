import Button from '../components/ui/Button'
import './Login.css'
import { useFeedbackState } from '../utils/feedback'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import useAuth from '../hooks/useAuth'

function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedPortal = searchParams.get('portal')
  const portal = requestedPortal === 'conveyor' ? 'convener' : ['staff', 'student', 'convener'].includes(requestedPortal) ? requestedPortal : 'convener'
  const staffLogin = portal === 'staff'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useFeedbackState('error')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)

    try {
      const account = await login(username, password, ['staff', 'student', 'convener', 'conveyor'].includes(portal) ? portal : undefined)
      navigate(account.active_role ? '/dashboard' : '/select-role', { replace: true })
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.response?.data?.error ||
        'Invalid username or password'
      )
    } finally {
      setLoading(false)
    }
  }

  const portalLabel = staffLogin ? 'Staff login' : portal === 'student' ? 'Student login' : portal === 'convener' || portal === 'conveyor' ? 'Convener login' : 'Account login'

  return <main className="mts-login">
    <Link to="/" className="mts-login-back"><span aria-hidden="true">&larr;</span> Public timetable</Link>
    <div className="mts-login-shell">
      <section className="mts-login-form-panel" aria-labelledby="login-title">
        <div className="mts-login-brand"><img src="/logo.png" alt="University of Kelaniya crest" /><h1 id="login-title">Module Timetable System</h1><span>Faculty of Medicine<strong>University of Kelaniya</strong></span></div>
        <span className="mts-login-portal"><span aria-hidden="true" />{portalLabel}</span>
        <p className="mts-login-intro">{staffLogin ? 'Sign in to your teaching timetable and classes.' : portal === 'student' ? 'Sign in to your batch timetable and class confirmations.' : 'Sign in to your Module Timetable System workspace.'}</p>
        <form onSubmit={handleSubmit} className="mts-login-form" aria-busy={loading}>
          <fieldset className="mts-login-portals" disabled={loading}>
            <legend>Sign in as</legend>
            <div><span className="mts-login-portal-indicator" aria-hidden="true" style={{ transform: `translate3d(${['staff', 'student', 'convener'].indexOf(portal) * 100}%, 0, 0)` }} />{[{ id: 'staff', label: 'Staff' }, { id: 'student', label: 'Student' }, { id: 'convener', label: 'Convener' }].map((option) => <label key={option.id} className={portal === option.id ? 'is-selected' : ''}>
              <input type="radio" name="portal" value={option.id} checked={portal === option.id} onChange={() => { const next = new URLSearchParams(searchParams); next.set('portal', option.id); setSearchParams(next, { replace: true }); setError(''); setShowPassword(false) }} />
              <span>{option.label}</span>
            </label>)}</div>
          </fieldset>
          {error && <div className="mts-login-error" role="alert">{error}</div>}
          <div><label htmlFor="username">Username</label><div className="mts-login-input"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="8" r="3.5" /><path d="M4.5 21a7.5 7.5 0 0 1 15 0" /></svg><input id="username" name="username" type="text" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Enter your username" autoComplete="username" autoCapitalize="none" spellCheck={false} disabled={loading} required /></div></div>
          <div><label htmlFor="password">Password</label><div className="mts-login-input"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><input id="password" name="password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" autoComplete="current-password" disabled={loading} required /><button type="button" className="mts-login-show" disabled={loading} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{showPassword ? <><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.5 5.3A11.7 11.7 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3.1 3.8M6.2 6.2A18 18 0 0 0 2 12s4 7 10 7a11 11 0 0 0 5.8-1.8" /></> : <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>}</svg></button></div></div>
          <Button type="submit" variant="primary" disabled={loading} className="mts-login-submit">{loading ? <><span className="mts-login-spinner" aria-hidden="true" />Signing in...</> : <>Sign in<span aria-hidden="true">&rarr;</span></>}</Button>
        </form>
        <p className="mts-login-help">Need help signing in?<br /><span>Contact your system administrator.</span></p>
        <div className="mts-login-form-footer"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" /><path d="m8 12 3 3 5-6" /></svg>Secure access to your academic workspace.</div>
      </section>
    </div>
    <p className="mts-login-footer">University of Kelaniya &middot; Faculty of Medicine</p>
  </main>
}

export default Login
