import Button from '../../../components/ui/Button'
import { LoadingPanel } from '../../../components/ui/Skeleton'

export function ResourceState({ resource, children, empty = false, emptyText = 'No results found.' }) {
  if (resource.loading && !resource.data) return <LoadingPanel label="Loading notifications" compact />
  if (resource.error) return <div className="notification-empty" role="alert"><p>{resource.error}</p><Button onClick={resource.reload}>Try again</Button></div>
  if (empty) return <div className="notification-empty"><p>{emptyText}</p></div>
  return children
}
export function PageControls({ data, loading, page, setPage }) {
  return <div className="notification-pagination"><span>{data?.total || 0} results · Page {data?.current_page || page} of {data?.last_page || 1}</span>
    <div><Button size="compact" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
      <Button size="compact" disabled={loading || page >= (data?.last_page || 1)} onClick={() => setPage(page + 1)}>Next</Button></div></div>
}
