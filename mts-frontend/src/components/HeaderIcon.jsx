export default function HeaderIcon({ name }) {
  const paths = {
    menu: <><path d="M4 6h16M4 12h12M4 18h16" /></>,
    collapse: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16m7-11-3 3 3 3" /></>,
    expand: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16m4-11 3 3-3 3" /></>,
    home: <><path d="m3 10 7.7-6.4a2 2 0 0 1 2.6 0L21 10" /><path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M9 21v-7h6v7" /></>,
    settings: <><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="3" /></>,
    logout: <><path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M13 8l4 4-4 4M8 12h13" /></>,
  }
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="mts-header-icon">{paths[name] || paths.menu}</svg>
}
