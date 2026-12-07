import test from 'node:test'
import assert from 'node:assert/strict'
import { paginateItems, pageNumbers } from './pagination.js'

test('list ranges handle empty, partial, shrinking, and all-row pages', () => {
  const items = Array.from({ length: 23 }, (_, index) => index + 1)
  assert.deepEqual(paginateItems(items, 3, 10), {
    totalItems: 23, totalPages: 3, safeCurrentPage: 3, startIndex: 20, endIndex: 30,
    paginated: [21, 22, 23], firstItem: 21, lastItem: 23,
  })
  assert.equal(paginateItems(items, 10, 10).safeCurrentPage, 3)
  const empty = paginateItems([], 8, 10)
  assert.deepEqual([empty.totalPages, empty.safeCurrentPage, empty.firstItem, empty.lastItem, empty.paginated], [0, 1, 0, 0, []])
  const all = paginateItems(items, 3, 0)
  assert.equal(all.paginated, items)
  assert.deepEqual([all.totalPages, all.safeCurrentPage, all.firstItem, all.lastItem], [1, 1, 1, 23])
})

test('page navigation preserves existing ellipsis positions', () => {
  assert.deepEqual(pageNumbers(0, 1), [])
  assert.deepEqual(pageNumbers(7, 4), [1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(pageNumbers(12, 1), [1, 2, '...', 12])
  assert.deepEqual(pageNumbers(12, 6), [1, '...', 5, 6, 7, '...', 12])
  assert.deepEqual(pageNumbers(12, 12), [1, '...', 11, 12])
})
