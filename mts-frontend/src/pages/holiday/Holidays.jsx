import Select from '../../components/ui/Select'
import FilterPanel from '../../components/ui/FilterPanel'
import Table from '../../components/ui/Table'
import EmptyState from '../../components/ui/EmptyState'
import ActionIcon from '../../components/ui/ActionIcon'
import FilterBar from '../../components/ui/FilterBar'
import Pagination from '../../components/ui/Pagination'
import { LoadingPanel } from '../../components/ui/Skeleton'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { useFeedbackState, confirmAction } from '../../utils/feedback'
import { useEffect, useRef, useState } from 'react'
import api from '../../api/axios'
import Layout from '../../components/Layout'
import useAuth from '../../hooks/useAuth'
import readXlsxFile from 'read-excel-file/browser'
import Papa from 'papaparse'
import './Holidays.css'

const pad = (value) => String(value).padStart(2, '0')

const normalizeHolidayDate = (value) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`
  }

  if (typeof value === 'number') {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30) + value * 86400000)
    return `${excelEpoch.getUTCFullYear()}-${pad(excelEpoch.getUTCMonth() + 1)}-${pad(excelEpoch.getUTCDate())}`
  }

  const text = String(value || '').trim()
  const isoDate = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  if (isoDate) return `${isoDate[1]}-${pad(isoDate[2])}-${pad(isoDate[3])}`

  const parsed = new Date(text)
  if (Number.isNaN(parsed.getTime())) return ''
  return `${parsed.getUTCFullYear()}-${pad(parsed.getUTCMonth() + 1)}-${pad(parsed.getUTCDate())}`
}

const normalizeColumn = (value) => String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '')

const holidayDateParts = (value) => {
  const key = String(value).slice(0, 10)
  const date = new Date(`${key}T12:00:00Z`)
  const format = (options) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(date)
  return { key, day: key.slice(8), year: key.slice(0, 4), month: format({ month: 'short' }), weekday: format({ weekday: 'long' }), label: format({ dateStyle: 'full' }) }
}

function Holidays() {
  const { hasRole } = useAuth()
  const canManageHolidays = hasRole('System Admin', 'Super Admin', 'Timetable Manager')
  const [holidays, setHolidays] = useState([])
  const [sync, setSync] = useState(null)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [yearFilter, setYearFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const filteredHolidays = holidays.filter((holiday) => (typeFilter === 'all' || holiday.type === typeFilter) && (yearFilter === 'all' || String(holiday.holiday_date).slice(0, 4) === yearFilter) && [holiday.title, holiday.description, holiday.holiday_date].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => String(a.holiday_date).localeCompare(String(b.holiday_date)))
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filteredHolidays.length / pageSize)))
  const paginatedHolidays = filteredHolidays.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const changeSearch = (value) => { setSearch(value); setPage(1) }
  const resetFilters = () => { setSearch(''); setTypeFilter('all'); setYearFilter('all'); setPage(1) }
  const [loading, setLoading] = useState(true)
  const [, setError] = useFeedbackState('error')
  const [, setMessage] = useFeedbackState('success')

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({
    title: '',
    holiday_date: '',
    type: 'public',
    description: '',
  })
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  const [, setImportSummary] = useFeedbackState('success')
  const fileInputRef = useRef(null)

  const loadData = (showLoading = true) => {
    if (showLoading) setLoading(true)
    api.get('/holidays')
      .then((res) => { setHolidays(res.data.data || []); setSync(res.data.sync || null) })
      .catch((err) => setError(err.response?.data?.message || 'Failed to load'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    let active = true

    api.get('/holidays')
      .then((response) => {
        if (active) { setHolidays(response.data?.data || []); setSync(response.data.sync || null) }
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Failed to load')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [setError])

  const openCreate = () => {
    setEditing(null)
    setForm({ title: '', holiday_date: '', type: 'public', description: '' })
    setShowForm(true)
  }

  const openEdit = (h) => {
    setEditing(h)
    setForm({
      title: h.title || '',
      holiday_date: String(h.holiday_date).substring(0, 10),
      type: h.type || 'public',
      description: h.description || '',
    })
    setShowForm(true)
  }

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      if (editing) {
        await api.put(`/holidays/${editing.id}`, form)
        setMessage('Holiday updated')
      } else {
        await api.post('/holidays', form)
        setMessage('Holiday created')
      }
      setShowForm(false)
      loadData()
    } catch (err) {
      setError(err.response?.data?.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async ({ id, title }) => {
    if (!await confirmAction(title, { title: 'Delete holiday?', action: 'Delete', icon: 'trash' })) return
    try {
      await api.delete(`/holidays/${id}`)
      setMessage('Holiday deleted')
      loadData()
    } catch (err) {
      setError(err.response?.data?.message || 'Delete failed')
    }
  }

  const handleImport = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    setError('')
    setMessage('')
    setImportSummary('')
    setImporting(true)

    try {
      let rows
      if (file.name.toLowerCase().endsWith('.csv')) {
        const parsed = Papa.parse(await file.text(), { header: true, skipEmptyLines: true })
        if (parsed.errors.length) throw new Error(parsed.errors[0].message)
        rows = parsed.data
      } else {
        const sheetRows = await readXlsxFile(file)
        if (!sheetRows.length) throw new Error('The spreadsheet does not contain a worksheet.')
        const headers = sheetRows[0].map(normalizeColumn)
        rows = sheetRows.slice(1)
          .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
          .map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])))
      }

      if (!rows.length) throw new Error('The first worksheet has no holiday rows.')

      const holidaysToImport = rows.map((row, index) => {
        const columns = Object.fromEntries(Object.entries(row).map(([key, value]) => [normalizeColumn(key), value]))
        const title = String(columns.title ?? columns.holiday ?? columns.name ?? '').trim()
        const holidayDate = normalizeHolidayDate(columns.holidaydate ?? columns.date)
        const typeValue = String(columns.type || 'public').trim().toLowerCase()
        const type = typeValue === 'faculty' ? 'faculty' : typeValue === 'public' ? 'public' : null

        if (!title || !holidayDate || !type) {
          throw new Error(`Row ${index + 2}: provide a title, valid date, and type of public or faculty.`)
        }

        return {
          title,
          holiday_date: holidayDate,
          type,
          description: String(columns.description || '').trim(),
        }
      })
      if (!holidaysToImport.length) throw new Error('The first worksheet has no holiday rows.')

      const response = await api.post('/holidays/import', { holidays: holidaysToImport })
      setImportSummary(response.data?.message || 'Holiday list imported.')
      loadData()
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to import holiday list.')
    } finally {
      setImporting(false)
      event.target.value = ''
    }
  }

  const downloadTemplate = () => {
    const template = 'title,holiday_date,type,description\nNew Year Holiday,2026-01-01,public,Optional notes\n'
    const url = URL.createObjectURL(new Blob([template], { type: 'text/csv;charset=utf-8' }))
    const downloadLink = document.createElement('a')
    downloadLink.href = url
    downloadLink.download = 'holiday-list-template.csv'
    downloadLink.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Layout>
      <div className="holidays-page min-h-full bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <header className="holiday-page-header mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#7A0019]">Academic calendar</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">Holidays</h1>
              <p className="mt-1 text-sm text-slate-500">Maintain dates observed by the faculty and university.</p>
            </div>
            {canManageHolidays && (
              <Button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#7A0019] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#620015]"
              >
                <span aria-hidden="true" className="text-lg leading-none">+</span>
                Add holiday
              </Button>
            )}
          </header>

          {sync?.enabled && <Card as="section" className="holiday-sync mb-5 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:px-5" aria-label="Automatic holiday sync">
            <span className={`holiday-sync-badge${sync.needs_retry ? ' holiday-sync-retry' : ''}`}>{sync.needs_retry ? 'Retrying' : 'Daily sync'}</span>
            <h2 className="text-sm font-semibold text-slate-800">Automatic public holidays</h2>
            <p className="mt-1 text-sm text-slate-600">{sync.label} from Google Calendar.</p>
            <p className="mt-2 text-xs text-slate-500" role="status">{sync.last_success_at ? `Last synced: ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Colombo' }).format(new Date(sync.last_success_at))} (Sri Lanka time).` : 'Waiting for the first automatic sync.'} {sync.needs_retry && 'Google Calendar could not be refreshed. Saved holidays remain available; the system will retry automatically.'}</p>
            <details className="holiday-sync-details"><summary>About automatic sync</summary><p className="mt-2 text-xs leading-5 text-slate-500">Holidays refresh daily for this year and next year as Google publishes dates. Faculty holidays can be added separately.</p></details>
            {sync.last_success_at && !sync.available_years?.includes(sync.current_year + 1) && <p className="mt-1 text-xs text-slate-500">Next year’s dates will appear when Google publishes them.</p>}
          </Card>}

          {canManageHolidays && <Card as="details" className="holiday-import mb-5">
            <summary>Import holiday list<span>CSV or Excel</span></summary>
            <div className="holiday-import-content flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-800">Import holiday list</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Upload an .xlsx or .csv file with columns: title, holiday_date, type, description.</p>
            </div>
            <div className="holiday-import-actions flex shrink-0 flex-wrap gap-2">
              <Button type="button" onClick={downloadTemplate} className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-gray-50">Download template</Button>
              <input ref={fileInputRef} type="file" accept=".xlsx,.csv" onChange={handleImport} className="sr-only" aria-label="Upload holiday spreadsheet" />
              <Button type="button" onClick={() => fileInputRef.current?.click()} disabled={importing} className="rounded-lg border border-[#7A0019] bg-[#7A0019] px-3 py-2 text-xs font-semibold text-white hover:bg-[#620015] disabled:opacity-60">
                {importing ? 'Importing...' : 'Choose spreadsheet'}
              </Button>
            </div>
            </div>
          </Card>}

          
          
          {loading && <LoadingPanel />}

        {!loading && (
          <><FilterPanel><FilterBar pageSize={pageSize} onPageSizeChange={(size) => { setPageSize(size); setPage(1) }} search={search} onSearchChange={changeSearch} placeholder="Search holiday or date..." onReset={resetFilters} filters={[
                { label: 'Type', value: typeFilter, onChange: (value) => { setTypeFilter(value); setPage(1) }, options: [{ value: 'all', label: 'All types' }, { value: 'public', label: 'Public' }, { value: 'faculty', label: 'Faculty' }] },
                { label: 'Year', value: yearFilter, onChange: (value) => { setYearFilter(value); setPage(1) }, options: [{ value: 'all', label: 'All years' }, ...[...new Set(holidays.map((holiday) => String(holiday.holiday_date).slice(0, 4)))].sort().reverse().map((year) => ({ value: year, label: year }))] },
              ]} /></FilterPanel><Card className="holiday-results overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-gray-200 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-800">Holiday dates</h2>
              <p className="mt-1 text-xs text-slate-500">{filteredHolidays.length} of {holidays.length} dates</p>
              
            </div>
            <div className="holiday-mobile-list" role="list" aria-label="Holiday dates">
              {filteredHolidays.length === 0 ? <div className="px-4 py-8 text-center"><EmptyState>{holidays.length ? 'No holidays match these filters.' : 'No holidays added yet.'}</EmptyState></div> : paginatedHolidays.map((h) => {
                const date = holidayDateParts(h.holiday_date)
                return <article key={h.id} role="listitem" className="holiday-mobile-card" aria-labelledby={`holiday-mobile-${h.id}`}>
                  <div className="holiday-card-main">
                    <time dateTime={date.key} aria-label={date.label} className="holiday-date-tile"><span>{date.month}</span><strong>{date.day}</strong></time>
                    <div className="holiday-card-content">
                      <p className="holiday-card-weekday">{date.weekday} <span aria-hidden="true">·</span> {date.year}</p>
                      <h3 id={`holiday-mobile-${h.id}`}>{h.title}</h3>
                      <div className="holiday-card-tags"><span className={`holiday-type holiday-type-${h.type}`}>{h.type === 'public' ? 'Public holiday' : 'Faculty holiday'}</span>{h.google_calendar_id && <span className="holiday-google-source">Google Calendar</span>}</div>
                      {h.description && h.description.trim().toLowerCase() !== 'public holiday' && <p className="holiday-card-description">{h.description}</p>}
                    </div>
                  </div>
                  {canManageHolidays && !h.google_calendar_id && <div className="holiday-card-actions"><Button type="button" onClick={() => openEdit(h)} aria-label={`Edit ${h.title}`}>Edit holiday</Button><Button type="button" variant="danger" onClick={() => handleDelete(h)} aria-label={`Delete ${h.title}`}>Delete holiday</Button></div>}
                </article>
              })}
            </div>
            <div className="holiday-desktop-table overflow-x-auto">
            <Table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b bg-gray-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Date</th>
                  <th className="px-5 py-3 font-semibold">Holiday</th>
                  <th className="px-5 py-3 font-semibold">Type</th>
                  {canManageHolidays && <th className="px-5 py-3 text-right font-semibold">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredHolidays.length === 0 ? (
                  <tr>
                    <td colSpan={canManageHolidays ? 4 : 3} className="px-5 py-12 text-center text-sm text-slate-500"><EmptyState>{holidays.length ? 'No holidays match these filters.' : 'No holidays added yet.'}</EmptyState></td></tr>
                ) : (
                  paginatedHolidays.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-5 py-3.5 font-medium text-slate-700">{String(h.holiday_date).substring(0, 10)}</td>
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-800">{h.title}</p>
                        {h.google_calendar_id && <span className="text-xs font-medium text-[#7A0019]">Google Calendar · Automatic</span>}
                        {h.description && <p className="mt-0.5 max-w-md truncate text-xs text-slate-500">{h.description}</p>}
                      </td>
                      <td className="px-5 py-3.5"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium capitalize text-slate-700">{h.type}</span></td>
                      {canManageHolidays && (
                        <td className="px-5 py-3.5 text-right">
                          {h.google_calendar_id ? <span className="text-xs text-slate-500">Synced automatically</span> : <div className="flex items-center justify-end gap-2">
                            <ActionIcon action="edit" onClick={() => openEdit(h)} title="Edit holiday" />
                            <ActionIcon action="delete" onClick={() => handleDelete(h)} title="Delete holiday" />
                          </div>}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
            </div>
            <div className="holiday-pagination"><Pagination total={filteredHolidays.length} page={currentPage} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1) }} /></div>
          </Card></>
        )}

        {showForm && (
          <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
            <Card role="dialog" aria-modal="true" aria-labelledby="holiday-form-title" className="holiday-form bg-white rounded-xl w-full max-w-md p-6 shadow-xl">
              <h2 id="holiday-form-title" className="text-lg font-bold mb-4">
                {editing ? 'Edit Holiday' : 'Add Holiday'}
              </h2>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="holiday-title" className="block text-sm font-medium mb-1">Title *</label>
                  <input
                    id="holiday-title"
                    name="title"
                    value={form.title}
                    onChange={handleChange}
                    required
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
                  />
                </div>
                <div>
                  <label htmlFor="holiday-date" className="block text-sm font-medium mb-1">Date *</label>
                  <input
                    id="holiday-date"
                    type="date"
                    name="holiday_date"
                    value={form.holiday_date}
                    onChange={handleChange}
                    required
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
                  />
                </div>
                <div>
                  <label htmlFor="holiday-type" className="block text-sm font-medium mb-1">Type *</label>
                  <Select
                    id="holiday-type"
                    name="type"
                    value={form.type}
                    onChange={handleChange}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
                  >
                    <option value="public">Public</option>
                    <option value="faculty">Faculty</option>
                  </Select>
                </div>
                <div>
                  <label htmlFor="holiday-description" className="block text-sm font-medium mb-1">Description</label>
                  <textarea
                    id="holiday-description"
                    name="description"
                    value={form.description}
                    onChange={handleChange}
                    rows="2"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
                  />
                </div>
                <div className="flex gap-2 justify-end">
                  <Button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 border rounded-lg">
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 bg-[#7A0019] text-white rounded-lg disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : editing ? 'Update' : 'Create'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}
        </div>
      </div>
    </Layout>
  )
}

export default Holidays
