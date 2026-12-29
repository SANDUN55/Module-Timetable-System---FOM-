import { withPhase } from '../../utils/moduleLabel.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Select from '../../components/ui/Select'
import Table from '../../components/ui/Table'
import EmptyState from '../../components/ui/EmptyState'
import FilterBar from '../../components/ui/FilterBar'
import { LoadingPanel } from '../../components/ui/Skeleton'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { useFeedbackState } from '../../utils/feedback'
import useListFilters from '../../hooks/useListFilters'
import api from '../../api/axios'
import Layout from '../../components/Layout'
import './AssignRepresentatives.css'

const MAX_REPS = 4
const getBatchNumber = (item) => item?.batch?.batch_number ?? item?.batch_number ?? '-'
const getBatchId = (item) => Number(item?.batch_id || item?.batch?.id || 0)
const getModuleName = (item) => withPhase(item?.module?.name || item?.module?.code || (item?.module_id ? 'Module #' + item.module_id : '-'), item?.module)
const getModuleCode = (item) => item?.module?.code || ''
const getStudentNo = (person) => person?.student_id || person?.student_no || person?.student_number || person?.index_no || person?.reg_no || person?.registration_number || person?.studentNo || '-'
const getName = (person) => person?.name || [person?.title, person?.first_name, person?.last_name].filter(Boolean).join(' ') || '-'
const getDepartment = (person) => person?.department?.name || person?.department_name || (typeof person?.department === 'string' ? person.department : '')

function Icon({ name }) {
  const paths = {
    plus: <path d="M12 5v14M5 12h14" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    refresh: <><path d="M20 11a8 8 0 0 0-15-3M4 4v4h4M4 13a8 8 0 0 0 15 3m1 4v-4h-4" /></>,
    previous: <path d="m15 18-6-6 6-6" />,
    next: <path d="m9 18 6-6-6-6" />,
  }
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

function AssignedPeople({ people }) {
  if (!people.length) return <span className="representative-none">No representatives assigned</span>
  return <div className="representative-people">
    {people.map((person) => <span key={person.id} className="representative-person-chip" title={getName(person) + ' · ' + getStudentNo(person)}>{getName(person)}</span>)}
    <span className="representative-count" aria-label={people.length + ' of ' + MAX_REPS + ' representatives'}>{people.length}/{MAX_REPS}</span>
  </div>
}

function AssignRepresentatives() {
  const [batchModules, setBatchModules] = useState([])
  const [assignmentsMap, setAssignmentsMap] = useState({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [itemsPerPage, setItemsPerPage] = useState(10)
  const [currentPage, setCurrentPage] = useState(1)
  const { listFilters, matchesList, resetListFilters } = useListFilters(batchModules, 'assignments', () => setCurrentPage(1))
  const [, setMessage] = useFeedbackState('success')

  const [showModal, setShowModal] = useState(false)
  const [modalBatchModuleId, setModalBatchModuleId] = useState('')
  const [modalReps, setModalReps] = useState([])
  const [saving, setSaving] = useState(false)
  const [dialogError, setDialogError] = useState('')
  const [rosterVersion, setRosterVersion] = useState(0)
  const [roster, setRoster] = useState({ key: '', people: [], error: '' })
  const dialogRef = useRef(null)

  const loadData = useCallback(async (signal) => {
    setLoading(true)
    setLoadError('')
    try {
      const response = await api.get('/batch-modules', { params: { representative_assignments: true }, signal })
      if (signal?.aborted) return
      const modules = response.data?.data || (Array.isArray(response.data) ? response.data : [])
      setBatchModules(modules)
      setAssignmentsMap(Object.fromEntries(modules.map((module) => [module.id, (module.representatives || []).slice(0, MAX_REPS)])))
    } catch (error) {
      if (!signal?.aborted) setLoadError(error.response?.data?.message || 'Could not load representative assignments. Please retry.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadData(controller.signal)
    return () => controller.abort()
  }, [loadData])

  const filteredModules = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    return batchModules.filter((module) => {
      if (!matchesList(module)) return false
      const people = assignmentsMap[module.id] || []
      return !keyword || [getBatchNumber(module), module.batch?.code, getModuleCode(module), getModuleName(module),
        ...people.map((person) => getStudentNo(person) + ' ' + getName(person) + ' ' + getDepartment(person))]
        .join(' ').toLowerCase().includes(keyword)
    })
  }, [batchModules, assignmentsMap, search, matchesList])

  const totalItems = filteredModules.length
  const totalPages = itemsPerPage === 0 ? 1 : Math.max(1, Math.ceil(totalItems / itemsPerPage))
  const page = Math.min(currentPage, totalPages)
  const start = itemsPerPage === 0 ? 0 : (page - 1) * itemsPerPage
  const visibleModules = itemsPerPage === 0 ? filteredModules : filteredModules.slice(start, start + itemsPerPage)
  const assignedCount = batchModules.filter((module) => (assignmentsMap[module.id] || []).length > 0).length
  const selectedModule = batchModules.find((module) => String(module.id) === modalBatchModuleId)
  const selectedBatchId = getBatchId(selectedModule)
  const rosterKey = selectedBatchId + ':' + rosterVersion
  const repsLoading = Boolean(showModal && selectedBatchId && roster.key !== rosterKey)
  const rosterError = roster.key === rosterKey ? roster.error : ''

  useEffect(() => {
    if (!showModal || !selectedBatchId) return undefined
    const controller = new AbortController()
    api.get('/batch-representatives', { params: { batch_id: selectedBatchId, picker: true }, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setRoster({ key: rosterKey, people: data.data || [], error: '' })
      })
      .catch((error) => {
        if (!controller.signal.aborted) setRoster({ key: rosterKey, people: [], error: error.response?.data?.message || 'Could not load representatives.' })
      })
    return () => controller.abort()
  }, [showModal, selectedBatchId, rosterKey])

  const availableReps = useMemo(() => {
    if (!selectedModule || repsLoading || rosterError) return []
    const selected = new Set(modalReps.map((person) => Number(person.id)))
    return roster.people.filter((person) => (!getBatchId(person) || getBatchId(person) === selectedBatchId) && !selected.has(Number(person.id)))
  }, [selectedModule, repsLoading, rosterError, roster.people, modalReps, selectedBatchId])

  const openManageModal = (module = null) => {
    setModalBatchModuleId(module ? String(module.id) : '')
    setModalReps(module ? [...(assignmentsMap[module.id] || [])] : [])
    setDialogError('')
    setRosterVersion((version) => version + 1)
    setShowModal(true)
  }
  const closeModal = useCallback(() => {
    if (!saving) {
      setShowModal(false)
      setDialogError('')
    }
  }, [saving])

  useEffect(() => {
    if (!showModal) return undefined
    const opener = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = requestAnimationFrame(() => dialogRef.current?.querySelector('[aria-label="Close representative assignment"]')?.focus())
    return () => {
      cancelAnimationFrame(frame)
      document.body.style.overflow = previousOverflow
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [showModal])

  useEffect(() => {
    if (!showModal) return undefined
    const onKey = (event) => { if (event.key === 'Escape' && !event.defaultPrevented) closeModal() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showModal, closeModal])

  const containFocus = (event) => {
    if (event.key !== 'Tab') return
    const controls = [...dialogRef.current.querySelectorAll('button:not([disabled]), input:not([disabled]):not([aria-hidden="true"]), [tabindex="0"]')]
      .filter((element) => element.getClientRects().length > 0)
    if (!controls.length) { event.preventDefault(); return }
    const first = controls[0], last = controls.at(-1)
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }

  const changeModule = (value) => {
    setModalBatchModuleId(value)
    setModalReps([...(assignmentsMap[Number(value)] || [])])
    setDialogError('')
  }
  const addRepresentative = (value) => {
    if (saving || modalReps.length >= MAX_REPS) return
    const person = availableReps.find((item) => String(item.id) === value)
    if (person) {
      setModalReps((previous) => [...previous, person])
      setDialogError('')
    }
  }
  const handleSave = async (event) => {
    event.preventDefault()
    if (saving) return
    if (!selectedModule) { setDialogError('Choose a batch module first.'); return }
    const ids = modalReps.map((person) => Number(person.id))
    if (ids.length > MAX_REPS || new Set(ids).size !== ids.length) {
      setDialogError('Choose up to four different representatives.')
      return
    }
    setSaving(true)
    setDialogError('')
    try {
      await api.post('/batch-modules/' + modalBatchModuleId + '/representatives', { representative_ids: ids })
      setAssignmentsMap((previous) => ({ ...previous, [modalBatchModuleId]: [...modalReps] }))
      setShowModal(false)
      setMessage(ids.length ? 'Representatives saved successfully.' : 'Representatives cleared successfully.')
    } catch (error) {
      const validationMessage = Object.values(error.response?.data?.errors || {}).flat()[0]
      setDialogError(validationMessage || error.response?.data?.message || 'Could not save representatives. Please retry.')
    } finally {
      setSaving(false)
    }
  }

  const manageButton = (module) => <Button size="compact" onClick={() => openManageModal(module)}
    aria-label={'Manage representatives for ' + getModuleCode(module) + ', Batch ' + getBatchNumber(module)}>
    {(assignmentsMap[module.id] || []).length ? 'Manage' : 'Assign'}
  </Button>

  return <Layout>
    <div className="representative-page">
      <header className="representative-header">
        <div className="representative-heading"><h1>Assign representatives</h1><p>Choose up to four student representatives for each module.</p></div>
        <div className="representative-actions">
          <Button size="icon" onClick={() => loadData()} disabled={loading} aria-label="Refresh representative assignments"><Icon name="refresh" /></Button>
          <Button size="compact" variant="primary" onClick={() => openManageModal()} disabled={loading || !batchModules.length}><Icon name="plus" />Assign representatives</Button>
        </div>
      </header>
      {!loading && !loadError && <div className="representative-summary" aria-label="Assignment summary">
        <span><strong>{batchModules.length}</strong> modules</span>
        <span><i className="representative-summary-dot" aria-hidden="true" /><strong>{assignedCount}</strong> with representatives</span>
        <span><strong>{batchModules.length - assignedCount}</strong> unassigned</span>
      </div>}

      <Card className="representative-list-card">
        <div className="representative-filters"><FilterBar search={search} onSearchChange={(value) => { setSearch(value); setCurrentPage(1) }}
          placeholder="Search modules or representatives" filters={listFilters} onReset={() => { setSearch(''); resetListFilters() }} /></div>
        {loading ? <LoadingPanel /> : loadError ? <div className="representative-load-error"><p role="alert">{loadError}</p><Button size="compact" onClick={() => loadData()}>Retry</Button></div>
          : !visibleModules.length ? <EmptyState title={batchModules.length ? 'No matching modules' : 'No modules available'} description={batchModules.length ? 'Try another search or clear the filters.' : 'Batch modules will appear here when they are available.'} />
            : <>
              <div className="representative-table"><Table>
                <thead><tr><th>Batch module</th><th>Representatives</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{visibleModules.map((module) => <tr key={module.id}>
                  <td><div className="representative-module"><div><strong>{getModuleCode(module) || getModuleName(module)}</strong><span>Batch {getBatchNumber(module)}</span></div><p title={getModuleName(module)}>{getModuleName(module)}</p></div></td>
                  <td><AssignedPeople people={assignmentsMap[module.id] || []} /></td>
                  <td className="representative-row-action">{manageButton(module)}</td>
                </tr>)}</tbody>
              </Table></div>
              <div className="representative-mobile-list">{visibleModules.map((module) => <article key={module.id}>
                <header><div className="representative-module"><div><strong>{getModuleCode(module) || getModuleName(module)}</strong><span>Batch {getBatchNumber(module)}</span></div><p>{getModuleName(module)}</p></div>{manageButton(module)}</header>
                <AssignedPeople people={assignmentsMap[module.id] || []} />
              </article>)}</div>
            </>}
        {!loading && !loadError && totalItems > 0 && <footer className="representative-pagination">
          <p>{start + 1}–{Math.min(start + visibleModules.length, totalItems)} of {totalItems} modules</p>
          <div><Select id="representative-page-size" aria-label="Rows per page" searchable={false} value={itemsPerPage} onValueChange={(value) => { setItemsPerPage(Number(value)); setCurrentPage(1) }}>
            {[10, 20, 50, 100, 0].map((size) => <option key={size} value={size}>{size ? size + ' rows' : 'All rows'}</option>)}
          </Select><span className="representative-page-number">{page} / {totalPages}</span>
            <Button size="icon" disabled={page <= 1} onClick={() => setCurrentPage(page - 1)} aria-label="Previous page"><Icon name="previous" /></Button>
            <Button size="icon" disabled={page >= totalPages} onClick={() => setCurrentPage(page + 1)} aria-label="Next page"><Icon name="next" /></Button>
          </div>
        </footer>}
      </Card>

      {showModal && <div className="representative-backdrop" onClick={(event) => { if (event.target === event.currentTarget) closeModal() }}>
        <Card ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="representative-dialog-title" className="representative-dialog" onKeyDown={containFocus}>
          <header className="representative-dialog-header"><h2 id="representative-dialog-title">Assign representatives</h2>
            <Button size="icon" onClick={closeModal} disabled={saving} aria-label="Close representative assignment"><Icon name="close" /></Button>
          </header>
          <form onSubmit={handleSave}>
            <div className="representative-dialog-body">
              <div className="representative-field"><label htmlFor="assignment-module">Batch module</label>
                <Select id="assignment-module" required value={modalBatchModuleId} disabled={saving} onValueChange={changeModule} searchPlaceholder="Find a batch or module...">
                  <option value="">Choose a batch module</option>
                  {batchModules.map((module) => <option key={module.id} value={module.id}>{'Batch ' + getBatchNumber(module) + ' · ' + (getModuleCode(module) ? getModuleCode(module) + ' — ' : '') + getModuleName(module)}</option>)}
                </Select>
              </div>
              <div className="representative-field">
                <div className="representative-field-label"><label htmlFor="assignment-representative">Representatives</label><span aria-live="polite">{modalReps.length} of {MAX_REPS} selected</span></div>
                <Select id="assignment-representative" value="" disabled={saving || !selectedModule || repsLoading || Boolean(rosterError) || modalReps.length >= MAX_REPS}
                  aria-label="Add representative" searchPlaceholder="Search student number or name..."
                  emptyMessage="No more representatives available for this batch" onValueChange={addRepresentative}>
                  <option value="">{!selectedModule ? 'Choose a module first' : repsLoading ? 'Loading representatives...' : modalReps.length >= MAX_REPS ? 'All four places are filled' : 'Select a representative'}</option>
                  {availableReps.map((person) => <option key={person.id} value={person.id}>{getStudentNo(person) + ' · ' + getName(person)}</option>)}
                </Select>
                {selectedModule && !rosterError && <p className="representative-help">Representatives from Batch {getBatchNumber(selectedModule)}.</p>}
                {rosterError && <div className="representative-roster-error"><p role="alert">{rosterError}</p><Button size="compact" type="button" disabled={saving} onClick={() => setRosterVersion((version) => version + 1)}>Retry</Button></div>}
              </div>
              {modalReps.length > 0 && <ul className="representative-selection" aria-label="Selected representatives">
                {modalReps.map((person) => <li key={person.id}>
                  <div><strong>{getName(person)}</strong><span>{getStudentNo(person)}</span></div>
                  <Button type="button" size="icon" disabled={saving} aria-label={'Remove ' + getName(person)}
                    onClick={() => { setModalReps((previous) => previous.filter((item) => Number(item.id) !== Number(person.id))); setDialogError('') }}><Icon name="close" /></Button>
                </li>)}
              </ul>}
              {dialogError && <p className="representative-dialog-error" role="alert">{dialogError}</p>}
            </div>
            <footer className="representative-dialog-footer">
              <Button type="button" size="compact" onClick={closeModal} disabled={saving}>Cancel</Button>
              <Button type="submit" size="compact" variant="primary" disabled={saving || !selectedModule}>{saving ? 'Saving...' : 'Save changes'}</Button>
            </footer>
          </form>
        </Card>
      </div>}
    </div>
  </Layout>
}

export default AssignRepresentatives
