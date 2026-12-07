/** Keep list slicing and the displayed range consistent, including "All rows". */
export function paginateItems(items, currentPage, pageSize) {
  const totalItems = items.length
  const totalPages = pageSize === 0 ? 1 : Math.ceil(totalItems / pageSize)
  const safeCurrentPage = Math.min(currentPage, totalPages || 1)
  const startIndex = pageSize === 0 ? 0 : (safeCurrentPage - 1) * pageSize
  const endIndex = pageSize === 0 ? totalItems : startIndex + pageSize

  return {
    totalItems,
    totalPages,
    safeCurrentPage,
    startIndex,
    endIndex,
    paginated: pageSize === 0 ? items : items.slice(startIndex, endIndex),
    firstItem: totalItems === 0 ? 0 : startIndex + 1,
    lastItem: pageSize === 0 ? totalItems : Math.min(endIndex, totalItems),
  }
}

export function pageNumbers(totalPages, currentPage) {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1)

  const pages = [1]
  if (currentPage > 4) pages.push('...')
  for (let page = Math.max(2, currentPage - 1); page <= Math.min(totalPages - 1, currentPage + 1); page++) {
    pages.push(page)
  }
  if (currentPage < totalPages - 3) pages.push('...')
  pages.push(totalPages)
  return pages
}
