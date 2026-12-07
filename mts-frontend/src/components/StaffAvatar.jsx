import { useState } from 'react'

export default function StaffAvatar({ staff, className = 'h-11 w-11' }) {
  const [failedUrl, setFailedUrl] = useState(null)
  const initials = [staff.first_name, staff.last_name].filter(Boolean).map((part) => part[0]).join('').toUpperCase()
  return <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-50 font-semibold text-[#7A0019] ring-1 ring-slate-200 ${className}`}>
    {staff.photo_url && failedUrl !== staff.photo_url
      ? <img src={staff.photo_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedUrl(staff.photo_url)} className="h-full w-full object-cover object-top" />
      : <span aria-hidden="true">{initials || '?'}</span>}
  </span>
}
