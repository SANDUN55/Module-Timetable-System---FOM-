import StaffAvatar from '../components/StaffAvatar'
import Table from '../components/ui/Table'
import Pagination from '../components/ui/Pagination'
import usePagination from '../hooks/usePagination'
import useListFilters from '../hooks/useListFilters'
import Select from '../components/ui/Select'
import { LoadingPanel } from '../components/ui/Skeleton'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import { useFeedbackState } from '../utils/feedback'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import Layout from '../components/Layout'
import useAuth from '../hooks/useAuth'
import './Staff.css'

function DirectoryIcon({ name = 'search', ...props }) {
  const paths = {
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></>,
    people: <><circle cx="9" cy="8" r="3" /><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v3" /></>,
    building: <><path d="M4 21V5l8-2v18M12 9h8v12M2 21h20M8 7v2m0 3v2m0 3v1m8-5h1m-1 4h1" /></>,
    badge: <><rect x="5" y="4" width="14" height="17" rx="3" /><path d="M9 3v3m6-3v3M9 16h6" /><circle cx="12" cy="11" r="2" /></>,
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
    mail: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m3 7 9 6 9-6" /></>,
  }
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" {...props}>{paths[name]}</svg>
}

const getName = (staff) =>
  [staff.title, staff.first_name, staff.last_name].filter(Boolean).join(' ')

function Staff() {
  const { hasAnyRoleId } = useAuth()
  const canCreateStaff = hasAnyRoleId(1, 2)
  const [staff, setStaff] = useState([])
  const [directoryManaged, setDirectoryManaged] = useState(false)
  const [loading, setLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [, setError] = useFeedbackState('error')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [searchRevision, setSearchRevision] = useState(0)
  const { listFilters, matchesList, resetListFilters } = useListFilters(staff, 'staff')
  const [typeFilter, setTypeFilter] = useState('all')

  useEffect(() => {
    const controller = new AbortController()
    api.get('/staff', { params: { meta_only: 1 }, signal: controller.signal })
      .then((response) => { if (!controller.signal.aborted) setDirectoryManaged(Boolean(response.data?.directory_managed)) })
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Failed to load staff directory settings') })
    return () => controller.abort()
  }, [setError])

  useEffect(() => {
    const term = search.trim()
    if (!term) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      try {
        const response = await api.get('/staff', { params: { search: term, page }, signal: controller.signal })
        if (!controller.signal.aborted) {
          const records = response.data?.data || []
          setStaff((current) => page === 1 ? records : [...current, ...records])
          setHasMore(Boolean(response.data?.has_more))
          setDirectoryManaged(Boolean(response.data?.directory_managed))
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.response?.data?.message || 'Failed to search staff')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [search, page, searchRevision, setError])

  const changeSearch = (value) => {
    const term = value.trim()
    setSearch(term)
    setSearchRevision((current) => current + 1)
    setPage(1)
    setHasMore(false)
    setStaff([])
    setLoading(Boolean(value.trim()))
  }

  const clearSearch = () => {
    setSearchInput('')
    changeSearch('')
  }

  const resetFilters = () => {
    setTypeFilter('all')
    resetListFilters()
  }

  const staffTypes = [...new Set(staff.map((member) => member.staff_type).filter(Boolean))]
  const filteredStaff = staff.filter((member) => {
    if (!matchesList(member)) return false
    const type = String(member.staff_type || '').toLowerCase()
    const query = [
      getName(member),
      member.staff_code,
      member.email,
      member.department?.name,
      member.designation,
      member.staff_type,
    ].filter(Boolean).join(' ').toLowerCase()
    return (typeFilter === 'all' || type === typeFilter) && query.includes(search.trim().toLowerCase())
  })

  const pagination = usePagination(filteredStaff, JSON.stringify([search, typeFilter, ...listFilters.map((filter) => filter.value)]))
  const hasFilters = typeFilter !== 'all' || listFilters.some((filter) => filter.value !== 'all')
  return (
    <Layout>
      <div className="staff-directory">
        <header className="staff-page-header">
          <div>
            <p className="staff-eyebrow">PEOPLE & CONTACTS</p>
            <h1>Staff directory<span>.</span></h1>
            <p>Find the right people. Stay connected across departments.</p>
          </div>
          {canCreateStaff && !directoryManaged && (
            <Button as={Link} to="/staff/create" variant="primary">
              <span aria-hidden="true">+</span> Add staff member
            </Button>
          )}
        </header>

        <section className="staff-search-card" aria-labelledby="staff-search-heading">
          <div className="staff-search-intro">
            <span className="staff-feature-icon"><DirectoryIcon name="people" /></span>
            <div><h2 id="staff-search-heading">Who are you looking for?</h2><p>Search by name, department, staff code, email or designation.</p></div>
            <span className="staff-directory-label"><span /> People directory</span>
          </div>
          <form className="staff-search-form" role="search" onSubmit={(event) => { event.preventDefault(); resetFilters(); changeSearch(searchInput) }}>
            <div className="staff-search-field">
              <DirectoryIcon />
              <input id="staff-search" type="search" aria-label="Search the staff directory" placeholder="Enter a name, department or keyword..." value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
            </div>
            <Button type="submit" variant="primary" disabled={!searchInput.trim()} className="staff-search-button">Search staff<DirectoryIcon name="arrow" /></Button>
          </form>
          <div className="staff-search-hint"><span>Find someone by their name or explore a department.</span><span className="staff-enter-hint"><kbd>↵</kbd> Enter to search</span></div>
        </section>

        <Card as="section" className="staff-results" aria-labelledby="staff-results-heading" aria-busy={loading}>
          <div className="staff-results-header">
            <div>
              <div className="staff-results-title"><h2 id="staff-results-heading">{search ? 'Search results' : 'Explore your directory'}</h2>{search && <span className="staff-count">{filteredStaff.length}{hasMore ? '+' : ''}</span>}</div>
              <p aria-live="polite">{loading ? 'Finding matching staff members…' : search ? <>Results for <strong>“{search}”</strong> · {staff.length} staff loaded</> : 'Your search results will appear here.'}</p>
            </div>
            {search && <Button type="button" size="compact" onClick={() => { clearSearch(); resetFilters() }}>Clear search</Button>}
          </div>
          {search && (
            <div className="staff-results-toolbar">
              <div className="staff-result-filters">
                {[...listFilters, { label: 'Staff type', value: typeFilter, onChange: setTypeFilter, options: [{ value: 'all', label: 'All staff types' }, ...staffTypes.map((type) => ({ value: type.toLowerCase(), label: type }))] }].map((filter) => (
                  <label key={filter.label}><span>{filter.label}</span><Select aria-label={filter.label} value={filter.value} onChange={(event) => filter.onChange(event.target.value)}>{filter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></label>
                ))}
                {hasFilters && <Button type="button" size="compact" onClick={resetFilters}>Reset filters</Button>}
              </div>
              <label className="staff-row-count"><span>Show</span><Select aria-label="Rows per page" value={pagination.controls.pageSize} onChange={(event) => pagination.controls.onPageSizeChange(Number(event.target.value))}>{[10, 20, 50].map((size) => <option key={size} value={size}>{size} rows</option>)}</Select></label>
            </div>
          )}

          {loading && staff.length === 0 ? <LoadingPanel /> : filteredStaff.length === 0 ? (
            <div className="staff-empty">
              <div className="staff-empty-illustration"><span /><span /><div><DirectoryIcon name={search ? 'search' : 'people'} /></div></div>
              <span className="staff-eyebrow">{search ? 'LET’S TRY AGAIN' : 'YOUR PEOPLE, ONE SEARCH AWAY'}</span>
              <h3>{search ? 'No matching staff found' : 'A little search goes a long way'}</h3>
              <p>{search ? 'Try a different name or keyword, or adjust your filters to find the person you need.' : 'Looking for a colleague or a department contact? Enter a name or keyword above to get started.'}</p>
              {hasFilters ? <Button type="button" onClick={resetFilters}>Reset filters</Button> : <Button type="button" onClick={() => document.getElementById('staff-search')?.focus()}>{search ? 'Try another search' : 'Find a staff member'}<DirectoryIcon name="arrow" /></Button>}
              {!search && <div className="staff-search-examples"><span><DirectoryIcon name="badge" /> Name or staff code</span><span><DirectoryIcon name="building" /> Department</span><span><DirectoryIcon name="mail" /> Email address</span></div>}
            </div>
          ) : (
            <div className="staff-table-content">
                <Table className="w-full min-w-[760px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-5 py-3 font-semibold">Staff member</th>
                      <th className="px-5 py-3 font-semibold">Staff code</th>
                      <th className="px-5 py-3 font-semibold">Type</th>
                      <th className="px-5 py-3 font-semibold">Department</th>
                      <th className="px-5 py-3 font-semibold">Designation</th>
                      <th className="px-5 py-3 font-semibold">Email</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {pagination.paginated.map((member) => (
                      <tr key={member.id} className="transition hover:bg-gray-50/80">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3 text-left">
                            <StaffAvatar staff={member} />
                            <span className="min-w-0"><span className="block font-semibold text-slate-800">{getName(member) || 'Unnamed staff member'}</span><span className="mt-1 block text-xs text-slate-500">{member.designation || member.department?.name || 'Staff member'}</span></span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-600">{member.staff_code || '-'}</td>
                        <td className="px-5 py-3.5">
                          {member.staff_type ? <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium capitalize text-slate-700">{member.staff_type}</span> : <span className="text-slate-400">-</span>}
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">{member.department?.name || '-'}</td>
                        <td className="px-5 py-3.5 text-slate-600">{member.designation || '-'}</td>
                        <td className="px-5 py-3.5">
                          {member.email ? <a href={`mailto:${member.email}`} className="text-slate-600 hover:text-[#7A0019] hover:underline">{member.email}</a> : <span className="text-slate-400">-</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              
              <div className="staff-results-footer">
                <Pagination {...pagination.controls} />
                {hasMore && <Button type="button" disabled={loading} onClick={() => setPage((current) => current + 1)}>{loading ? 'Loading…' : 'Load more staff'}<DirectoryIcon name="arrow" /></Button>}
              </div>
            </div>
          )}
        </Card>
        <p className="staff-page-note"><DirectoryIcon name="people" /> Connecting people across the faculty.</p>
      </div>
    </Layout>
  )
}

export default Staff
