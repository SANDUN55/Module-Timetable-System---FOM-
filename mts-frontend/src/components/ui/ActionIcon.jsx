import Button from './Button'

const paths = {
  edit: <><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></>,
  delete: <><path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6" /></>,
  postpone: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  cancel: <><circle cx="12" cy="12" r="9" /><path d="m6 6 12 12" /></>,
  restore: <><path d="M3 10a9 9 0 1 1 2 8M3 4v6h6" /></>,
  schedule: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18M8 15h3M8 18h6" /></>,
}

export default function ActionIcon({ action, title, ...props }) {
  const variant = ['delete', 'cancel'].includes(action) ? 'danger' : action === 'postpone' ? 'warning' : 'blue'
  return <Button {...props} size="icon" variant={variant} title={title} aria-label={props['aria-label'] || title}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[action]}</svg>
  </Button>
}
