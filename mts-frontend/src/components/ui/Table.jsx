import { useLayoutEffect, useRef } from 'react'

export default function Table({ className = '', children, responsive = true, stackOnOverflow = true, ...props }) {
  const tableRef = useRef(null)
  const regionRef = useRef(null)

  useLayoutEffect(() => {
    const table = tableRef.current
    const region = regionRef.current
    const headings = [...(table.tHead?.rows[0]?.cells || [])].map((heading) => {
      heading.scope = 'col'
      return heading.textContent.trim().replace(/\s+/g, ' ') || heading.querySelector('[aria-label]')?.getAttribute('aria-label') || ''
    })

    for (const group of table.tBodies) {
      group.setAttribute('role', 'rowgroup')
      for (const row of group.rows) {
        row.setAttribute('role', 'row')
        let column = 0
        for (const cell of row.cells) {
          const label = headings[column] || (column === headings.length - 1 && cell.querySelector('button, a') ? 'Actions' : '')
          cell.setAttribute('role', 'cell')
          cell.dataset.label = cell.colSpan > 1 ? '' : label
          cell.dataset.cell = cell.colSpan > 1 ? 'full' : /^actions?$/.test(label.toLowerCase()) ? 'actions'
            : /^(class(?: \/ module)?|topic|name|group name|module name|batch module|lecturer|roles|confirmation|notification event)$/i.test(label.replace(/\s*\*$/, '')) ? 'primary' : 'detail'
          column += cell.colSpan
        }
      }
    }

    let lastWidth = -1
    const measure = () => {
      const width = region.clientWidth
      if (!width) return
      lastWidth = width
      // Measure the original columns before choosing the layout, so resizing in
      // either direction can restore the table when there is enough space.
      delete table.dataset.layout
      if (responsive && (width < 640 || (stackOnOverflow && table.scrollWidth > width + 1))) table.dataset.layout = 'stacked'
    }
    measure()
    const observer = new ResizeObserver(() => {
      if (region.clientWidth !== lastWidth) measure()
    })
    observer.observe(region)
    return () => observer.disconnect()
  }, [children, className, responsive, stackOnOverflow])

  const scrollable = !responsive || !stackOnOverflow
  return <div ref={regionRef} className={`ui-table-region${scrollable ? ' overflow-x-auto' : ''}`}
    role={scrollable ? 'region' : undefined} aria-label={scrollable ? props['aria-label'] || 'Scrollable table' : undefined} tabIndex={scrollable ? 0 : undefined}>
    <table {...props} ref={tableRef} role={props.role || 'table'} className={`ui-data-table ${className}`}>{children}</table>
  </div>
}
