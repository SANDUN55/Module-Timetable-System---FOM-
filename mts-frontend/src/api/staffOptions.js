import api from './axios'

// Academic selectors receive only the public selection fields, across every page.
export async function getStaffOptions(path = '/staff-options', config = {}) {
  const people = []
  let response
  for (let page = 1; page <= 100; page += 1) {
    response = await api.get(path, { ...config, params: { ...config.params, page } })
    people.push(...(response.data.data || []))
    if (!response.data.has_more) return { ...response, data: { ...response.data, data: people } }
  }
  throw new Error('Staff selection has too many results. Narrow the selection and retry.')
}
