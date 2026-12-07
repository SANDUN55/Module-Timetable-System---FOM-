export default function Card({ as: Component = 'div', artwork = false, className = '', children, ...props }) {
  const layout = className.split(/\s+/).filter((token) => !/^(?:sm:|md:|lg:)?(?:rounded|shadow|bg-|border(?:-|$))/.test(token)).join(' ')
  return <Component {...props} className={`ui-card ${artwork ? 'ui-card-stat' : ''} ${layout}`}>
    {artwork && <svg aria-hidden="true" className="ui-card-art" viewBox="0 0 160 140" fill="none"><circle cx="114" cy="46" r="65" /><circle cx="114" cy="46" r="43" /><circle cx="114" cy="46" r="21" /><path d="M18 132 146 4M48 146 160 34M-4 104 112-12" /><circle cx="56" cy="104" r="7" fill="currentColor" stroke="none" /></svg>}
    {artwork && <span aria-hidden="true" className="ui-stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M8 16v-4m4 4V8m4 8v-6" strokeLinecap="round" /></svg></span>}
    {children}
  </Component>
}
