import { useEffect, useRef, useState } from 'react'

export default function AnimatedNumber({ value, as: Component = 'p', className = '', ...props }) {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : null
  const [display, setDisplay] = useState(number === null ? value : 0)
  const previous = useRef(0)
  useEffect(() => {
    if (number === null) return
    const from = previous.current
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame
    const start = performance.now()
    const animate = (now) => {
      const progress = reduced ? 1 : Math.min(1, (now - start) / 650)
      const current = Math.round(from + (number - from) * (1 - (1 - progress) ** 3))
      previous.current = current
      setDisplay(current)
      if (progress < 1) frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [number])
  return <Component {...props} className={`ui-stat-value ${className}`}><span className="sr-only">{value}</span><span aria-hidden="true">{number === null ? value : display}</span></Component>
}
