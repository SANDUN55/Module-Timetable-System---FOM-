import { useRef, useState } from 'react'
import api from '../../api/axios'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import { LoadingPanel } from '../../components/ui/Skeleton'
import { apiErrorMessage } from '../../utils/apiErrors'
import { useProgrammeRequest, useProgrammes } from './data'
import { Choice, Field, Notice, PageHeading, Pager, ProgrammeModal } from './ui'
import Assignments from './Assignments'

const definitions = {
  programmes: { title: 'Degree programmes', singular: 'programme', path: '/degree-programs', code: 'code', name: 'name', nameLabel: 'Programme name' },
  modules: { title: 'Programme modules', singular: 'module', path: '/program-modules', code: 'module_code', name: 'module_name', nameLabel: 'Module name' },
  batches: { title: 'Programme batches', singular: 'batch', path: '/program-batches', code: 'batch_code', name: 'academic_year', nameLabel: 'Academic year' },
}
export default function Catalog({ kind }) {
  const definition = definitions[kind]
  const { options, reloadOptions } = useProgrammes()
  const [search, setSearch] = useState(''), [program, setProgram] = useState(''), [page, setPage] = useState(1)
  const [modal, setModal] = useState(null), [form, setForm] = useState({}), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const pending = useRef(false)
  const list = useProgrammeRequest(definition.path, { search, degree_program_id: program, page })
  const canManage = kind === 'programmes' ? options.capabilities.catalog_manage : options.capabilities.create
  const canEdit = (item) => kind === 'programmes' ? options.capabilities.catalog_manage : options.capabilities.catalog_manage || options.capabilities.manager_program_ids.includes(Number(item.degree_program_id))
  const open = (item = null) => {
    setError(''); setModal({ item }); setForm(item || { degree_program_id: program, [definition.code]: '', [definition.name]: '', description: '', is_active: true, allocation_rule: 'full_per_lecturer' })
  }
  const save = async (event) => {
    event.preventDefault(); if (pending.current) return
    pending.current = true; setBusy(true); setError('')
    try {
      if (modal.item) await api.put(`${definition.path}/${modal.item.id}`, form)
      else await api.post(definition.path, form)
      setModal(null); list.reload(); reloadOptions()
    } catch (failure) { setError(apiErrorMessage(failure, 'Could not save this record.')) }
    finally { pending.current = false; setBusy(false) }
  }
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const programOptions = options.programmes.filter((item) => !item.is_mbbs && (options.capabilities.catalog_manage || options.capabilities.manager_program_ids.includes(Number(item.id))))
  return <>
    <PageHeading title={definition.title} description="Manage programme records while retaining historical teaching and reports.">{canManage && <Button variant="primary" onClick={() => open()}>+ Add {definition.singular}</Button>}</PageHeading>
    <Card className="programme-section">
      <div className="programme-filters"><Field label={`Search ${definition.title.toLowerCase()}`}><input type="search" placeholder="Search code or name…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} /></Field>
        {kind !== 'programmes' && <Choice label="Programme" value={program} onChange={(value) => { setProgram(value); setPage(1) }} options={options.programmes} />}
      </div>
      <Notice>{list.error}</Notice>
      {list.loading ? <LoadingPanel /> : <Table><thead><tr>{kind !== 'programmes' && <th>Programme</th>}<th>Code</th><th>{definition.nameLabel}</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {(list.data?.data || []).map((item) => <tr key={item.id}>{kind !== 'programmes' && <td>{item.program?.code}</td>}<td><strong>{item[definition.code]}</strong></td><td>{item[definition.name]}{item.is_mbbs && <p className="programme-muted">Existing MBBS timetable</p>}</td><td><span className={`programme-status programme-status-${item.is_active ? 'approved' : 'cancelled'}`}>{item.is_active ? 'Active' : 'Inactive'}</span></td><td>{canEdit(item) ? <Button size="compact" onClick={() => open(item)}>Edit</Button> : 'View only'}</td></tr>)}
        {!list.data?.data?.length && <tr><td colSpan={kind === 'programmes' ? 4 : 5}>No matching records.</td></tr>}
      </tbody></Table>}
      <Pager pagination={list.data} onPage={setPage} page={page} />
    </Card>
    {kind === 'programmes' && options.capabilities.assign && <Assignments />}
    {modal && <ProgrammeModal title={`${modal.item ? 'Edit' : 'Add'} ${definition.singular}`} busy={busy} onClose={() => setModal(null)}><form onSubmit={save} className="programme-modal-form">
      <Notice>{error}</Notice>
      {kind !== 'programmes' && <Choice label="Programme *" value={form.degree_program_id} onChange={(value) => update('degree_program_id', value)} required disabled={busy || Boolean(modal.item)} empty="Select programme" options={programOptions} />}
      <Field label="Code *"><input required maxLength={30} value={form[definition.code]} onChange={(event) => update(definition.code, event.target.value)} disabled={busy || (kind === 'programmes' && form.is_mbbs)} /></Field>
      <Field label={`${definition.nameLabel} *`}><input required maxLength={kind === 'batches' ? 30 : 150} value={form[definition.name]} onChange={(event) => update(definition.name, event.target.value)} disabled={busy} /></Field>
      {kind !== 'batches' && <Field label="Description"><textarea maxLength={5000} value={form.description || ''} onChange={(event) => update('description', event.target.value)} disabled={busy} rows={3} /></Field>}
      {kind === 'programmes' && !form.is_mbbs && <p>Each assigned lecturer receives the full session duration, without a break deduction.</p>}
      <label className="programme-check"><input type="checkbox" checked={form.is_active} onChange={(event) => update('is_active', event.target.checked)} disabled={busy} />Active</label>
      <footer><Button type="button" disabled={busy} onClick={() => setModal(null)}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save record'}</Button></footer>
    </form></ProgrammeModal>}
  </>
}
