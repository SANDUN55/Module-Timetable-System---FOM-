export default function RecipientSelector({ supported, categories, value, onChange, disabled }) {
  return <div className="notification-recipient-options">
    {supported.map((key) => <label key={key}><input type="checkbox" checked={Boolean(value[key])} disabled={disabled}
      onChange={(event) => onChange({ ...value, [key]: event.target.checked })} /><span>{categories[key] || key}</span></label>)}
  </div>
}
