import Select from './Select'
import Button from './Button'

export default function FilterBar({ search, onSearchChange, onSearch, placeholder = 'Search...', filters = [], onReset, pageSize, onPageSizeChange, rowOptions = [10, 20, 50], children }) {
  const active = Boolean(search) || filters.some((filter) => filter.value !== (filter.defaultValue ?? 'all'))
  const Container = onSearch ? 'form' : 'div'
  return (
    <Container className="ui-filter-bar" onSubmit={onSearch ? (event) => { event.preventDefault(); onSearch() } : undefined}>
      <div className="ui-filter-search">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
        <input type="search" aria-label={placeholder} placeholder={placeholder} value={search} onChange={(event) => onSearchChange(event.target.value)} />
      </div>
      {onSearch && <Button type="submit" variant="primary">Search</Button>}
      <div className="ui-filter-controls">
        {filters.map((filter) => (
          <label key={filter.label} className="ui-filter-select">
            <span className="sr-only">{filter.label}</span>
            <Select aria-label={filter.label} value={filter.value} onChange={(event) => filter.onChange(event.target.value)}>
              {filter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </Select>
          </label>
        ))}
        {children}
        {onPageSizeChange && <label className="ui-filter-select ui-filter-rows"><span className="sr-only">Rows per page</span><Select aria-label="Rows per page" value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}>{rowOptions.map((size) => <option key={size} value={size}>{size === 0 ? 'All rows' : `${size} rows`}</option>)}</Select></label>}
        {onReset && active && <Button onClick={onReset} type="button">Clear filters</Button>}
      </div>
    </Container>
  )
}
