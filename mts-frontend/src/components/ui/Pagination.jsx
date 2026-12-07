import Button from './Button'

export default function Pagination({ total, page, pageSize, onPageChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const current = Math.min(page, pages)
  return <div className="flex flex-col gap-3 border-t border-slate-200 px-5 py-4 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between"><p aria-live="polite">Showing {total ? (current - 1) * pageSize + 1 : 0}–{Math.min(current * pageSize, total)} of {total}</p><div className="flex flex-wrap items-center gap-3"><Button type="button" disabled={current <= 1} onClick={() => onPageChange(current - 1)}>Previous</Button><span>Page {current} of {pages}</span><Button type="button" disabled={current >= pages} onClick={() => onPageChange(current + 1)}>Next</Button></div></div>
}
