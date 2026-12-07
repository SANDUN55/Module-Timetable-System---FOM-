import { useState } from 'react'

export default function usePagination(items, filterKey = '') {
  const [position, setPosition] = useState({ key: filterKey, page: 1 })
  const [pageSize, setPageSize] = useState(10)
  if (position.key !== filterKey) {
    setPosition({ key: filterKey, page: 1 })
  }
  const page = Math.min(position.key === filterKey ? position.page : 1, Math.max(1, Math.ceil(items.length / pageSize)))
  return {
    paginated: items.slice((page - 1) * pageSize, page * pageSize),
    controls: { total: items.length, page, pageSize,
      onPageChange: (next) => setPosition({ key: filterKey, page: next }),
      onPageSizeChange: (size) => { setPageSize(size); setPosition({ key: filterKey, page: 1 }) },
    },
  }
}
