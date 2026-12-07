export default function NotificationToggle({ checked, onChange, label, disabled = false }) {
  return <button type="button" role="switch" aria-checked={Boolean(checked)} aria-label={label} disabled={disabled}
    className="notification-toggle" data-checked={Boolean(checked)} onClick={() => onChange(!checked)}>
    <span aria-hidden="true" />
  </button>
}
