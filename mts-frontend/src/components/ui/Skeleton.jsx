export function Skeleton({ className = '' }) {
  return <div aria-hidden="true" className={`ui-skeleton ${className}`} />
}

export function LoadingPanel({ label = 'Loading...', rows = 4, compact = false }) {
  return <div role="status" aria-busy="true" className={`ui-loading-panel ${compact ? 'ui-loading-compact' : ''}`}><span className="sr-only">{label}</span><div className="ui-skeleton-toolbar"><Skeleton className="h-5 w-36" /><Skeleton className="h-9 w-28" /></div>{Array.from({ length: rows }, (_, index) => <div key={index} className="ui-skeleton-row"><Skeleton className="h-9 w-9 shrink-0" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-2/3" /><Skeleton className="h-3 w-1/3" /></div><Skeleton className="h-7 w-14" /></div>)}</div>
}

export function PageSkeleton({ label = 'Loading page...' }) {
  return <div className="ui-page-skeleton" role="status" aria-busy="true"><span className="sr-only">{label}</span><div className="mb-6 space-y-3"><Skeleton className="h-8 w-56 max-w-full" /><Skeleton className="h-4 w-80 max-w-full" /></div><div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">{[0, 1, 2].map((item) => <div key={item} className="ui-card p-5"><Skeleton className="h-3 w-24" /><Skeleton className="mt-4 h-9 w-16" /></div>)}</div><div className="ui-card overflow-hidden"><LoadingPanel /></div></div>
}
