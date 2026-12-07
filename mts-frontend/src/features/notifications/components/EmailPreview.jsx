export default function EmailPreview({ preview, loading }) {
  return <section className="notification-preview" aria-label="Email preview">
    <header><strong>Email preview</strong>{preview && <p>{preview.subject}</p>}</header>
    {loading ? <p role="status" className="notification-empty">Preparing preview…</p> : preview
      ? <iframe title="Notification email preview" sandbox="" srcDoc={preview.html} />
      : <p className="notification-empty">Preview the template to see how the email will look.</p>}
  </section>
}
