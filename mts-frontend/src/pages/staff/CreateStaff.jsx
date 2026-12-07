import Select from '../../components/ui/Select'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../../api/axios'
import Layout from '../../components/Layout'
import { NavGlyph } from '../../components/AppSidebar'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { useFeedbackState } from '../../utils/feedback'
import './CreateStaff.css'

function StaffField({ label, name, errors, required = false, hint, children }) {
  return <div className="staff-create-field"><label htmlFor={`staff-${name}`}>{label}{required && <span aria-hidden="true"> *</span>}</label>{children}{hint && <p id={`staff-${name}-hint`} className="staff-field-hint">{hint}</p>}{errors[name] && <p id={`staff-${name}-error`} className="staff-field-error">{errors[name][0]}</p>}</div>
}

function CreateStaff() {
  const navigate = useNavigate()
  const [, setError] = useFeedbackState('error')
  const [departments, setDepartments] = useState([])
  const [departmentLoading, setDepartmentLoading] = useState(true)
  const [departmentError, setDepartmentError] = useState(false)
  const [departmentAttempt, setDepartmentAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState({})
  const [form, setForm] = useState({ staff_code: '', title: '', first_name: '', last_name: '', email: '', department_id: '', staff_type: 'permanent' })

  useEffect(() => {
    const controller = new AbortController()
    api.get('/departments', { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setDepartments(Array.isArray(data?.data) ? data.data : [])
    }).catch(() => {
      if (!controller.signal.aborted) setDepartmentError(true)
    }).finally(() => {
      if (!controller.signal.aborted) setDepartmentLoading(false)
    })
    return () => controller.abort()
  }, [departmentAttempt])

  const onChange = ({ target: { name, value } }) => {
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => { const next = { ...current }; delete next[name]; return next })
  }
  const inputProps = (name, hint = false) => ({
    id: `staff-${name}`, name, value: form[name], onChange,
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': [errors[name] && `staff-${name}-error`, hint && `staff-${name}-hint`].filter(Boolean).join(' ') || undefined,
  })

  const submit = async (event) => {
    event.preventDefault()
    if (saving) return
    const invalid = {}
    if (!form.first_name.trim()) invalid.first_name = ['Enter a first name.']
    if (!form.last_name.trim()) invalid.last_name = ['Enter a last name.']
    if (Object.keys(invalid).length) {
      setErrors(invalid)
      document.getElementById(`staff-${Object.keys(invalid)[0]}`)?.focus()
      return
    }
    setSaving(true)
    setErrors({})
    setError('')
    try {
      await api.post('/staff', {
        title: form.title.trim() || null, staff_code: form.staff_code.trim() || null,
        first_name: form.first_name.trim(), last_name: form.last_name.trim(),
        email: form.email.trim() || null,
        department_id: form.department_id ? Number(form.department_id) : null,
        staff_type: form.staff_type, is_active: true,
      })
      navigate('/staff', { replace: true })
    } catch (error) {
      const fieldErrors = error.response?.data?.errors || {}
      setErrors(fieldErrors)
      setError(error.response?.data?.message || 'Could not save this staff member. Please try again.')
      setSaving(false)
      const firstField = Object.keys(fieldErrors)[0]
      if (firstField) requestAnimationFrame(() => document.getElementById(`staff-${firstField}`)?.focus())
    }
  }

  const name = [form.title, form.first_name, form.last_name].map((value) => value.trim()).filter(Boolean).join(' ')
  const initials = [form.first_name.trim(), form.last_name.trim()].filter(Boolean).map((value) => value[0]).join('').toUpperCase()
  const departmentName = departments.find((department) => String(department.id) === form.department_id)?.name

  return <Layout><div className="staff-create-page">
    <Link className="staff-create-back" to="/staff"><NavGlyph name="collapse" />Staff directory</Link>
    <header className="staff-create-heading"><p>PEOPLE DIRECTORY</p><h1>Add staff member</h1><span>Create a staff profile for teaching and module assignments.</span></header>
    <div className="staff-create-grid">
      <Card as="form" onSubmit={submit} className="staff-create-form">
        <fieldset disabled={saving}>
          <div className="staff-create-section"><h2><NavGlyph name="staff" />Personal details</h2><p>Fields marked with * are required.</p>
            <div className="staff-create-fields">
              <StaffField label="Title" name="title" errors={errors}><Select {...inputProps('title')} autoComplete="honorific-prefix"><option value="">Select title (optional)</option>{['Prof.', 'Dr.', 'Mr.', 'Mrs.', 'Ms.'].map((title) => <option key={title} value={title}>{title}</option>)}</Select></StaffField>
              <StaffField label="Staff code" name="staff_code" errors={errors} hint="Optional. Each staff code must be unique."><input {...inputProps('staff_code', true)} maxLength={30} placeholder="e.g. MED-033" /></StaffField>
              <StaffField label="First name" name="first_name" errors={errors} required><input {...inputProps('first_name')} required maxLength={100} autoComplete="given-name" placeholder="First name" /></StaffField>
              <StaffField label="Last name" name="last_name" errors={errors} required><input {...inputProps('last_name')} required maxLength={100} autoComplete="family-name" placeholder="Last name" /></StaffField>
            </div>
          </div>
          <div className="staff-create-section"><h2><NavGlyph name="layers" />Contact &amp; appointment</h2><p>Add contact information and the staff member’s appointment.</p>
            <div className="staff-create-fields">
              <StaffField label="Email address" name="email" errors={errors}><input {...inputProps('email')} type="email" maxLength={150} autoComplete="email" placeholder="name@university.ac.lk" /></StaffField>
              <StaffField label="Staff type" name="staff_type" errors={errors} required><Select {...inputProps('staff_type')} required><option value="permanent">Permanent</option><option value="visiting">Visiting</option><option value="temporary">Temporary</option></Select></StaffField>
              <div className="staff-create-full"><StaffField label="Department" name="department_id" errors={errors}><Select {...inputProps('department_id')} disabled={saving || departmentLoading}><option value="">{departmentLoading ? 'Loading departments…' : 'No department selected'}</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</Select></StaffField>
                {departmentError && <div className="staff-department-error" role="status"><span>Departments could not be loaded. You can leave this blank.</span><button type="button" disabled={saving} onClick={() => { setDepartmentError(false); setDepartmentLoading(true); setDepartmentAttempt((value) => value + 1) }}>Retry</button></div>}
              </div>
            </div>
          </div>
          <div className="staff-create-actions"><Button type="button" disabled={saving} onClick={() => navigate('/staff')}>Cancel</Button><Button type="submit" variant="primary" disabled={saving}><NavGlyph name="check" />{saving ? 'Saving…' : 'Add staff member'}</Button></div>
        </fieldset>
      </Card>
      <aside className="staff-create-preview" aria-label="Staff profile preview"><Card className="staff-preview-card"><p className="staff-preview-label">PROFILE PREVIEW</p><span className="staff-preview-avatar" aria-hidden="true">{initials || <NavGlyph name="staff" />}</span><h2>{name || 'New staff member'}</h2><p className="staff-preview-department">{departmentName || 'Department not selected'}</p><span className="staff-preview-type">{form.staff_type}</span><div className="staff-preview-meta"><p><span>Staff code</span><strong>{form.staff_code.trim() || 'Not provided'}</strong></p><p><span>Email</span><strong>{form.email.trim() || 'Not provided'}</strong></p></div></Card><div className="staff-create-note"><h3>Ready for assignments</h3><p>This profile can be used in classes and module assignments. To give this person sign-in access, create a linked account in <Link to="/users">Users</Link>.</p></div></aside>
    </div>
  </div></Layout>
}

export default CreateStaff
