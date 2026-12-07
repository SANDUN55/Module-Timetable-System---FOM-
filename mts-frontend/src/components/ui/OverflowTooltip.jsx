import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const selector = '.truncate, [class*="line-clamp-"], .shared-select-trigger > span, .representative-module p, .representative-person-chip, .public-calendar-scope h1, .public-calendar-scope p, .dashboard-student-next-module, .hours-module-label strong, .hours-module-label > div > span, .timetable-calendar-title, [style*="text-overflow"]'
const clipped = (element) => element.getClientRects().length > 0
  && (element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1)

export default function OverflowTooltip() {
  const id = useId()
  const [tooltip, setTooltip] = useState(null)
  const tooltipRef = useRef(null)
  const hideRef = useRef(() => {})
  const timerRef = useRef(null)

  useEffect(() => {
    let anchor = null, originalTitle = null, frame
    const managed = new Set()
    const cancelHide = () => window.clearTimeout(timerRef.current)
    const hide = () => {
      cancelHide()
      if (anchor) {
        const describedBy = (anchor.getAttribute('aria-describedby') || '').split(' ').filter((value) => value && value !== id).join(' ')
        if (describedBy) anchor.setAttribute('aria-describedby', describedBy)
        else anchor.removeAttribute('aria-describedby')
        if (originalTitle !== null) anchor.setAttribute('title', originalTitle)
      }
      anchor = null
      originalTitle = null
      setTooltip(null)
    }
    hideRef.current = hide
    const scheduleHide = () => { cancelHide(); timerRef.current = window.setTimeout(hide, 150) }
    const findText = (target) => {
      if (!(target instanceof Element)) return null
      const candidates = [target.closest(selector), ...(target.matches('a, button, [tabindex]') ? target.querySelectorAll(selector) : [])]
      return candidates.find((element) => element && clipped(element) && element.textContent.trim())
    }
    const show = (event) => {
      if (tooltipRef.current?.contains(event.target)) { cancelHide(); return }
      const element = findText(event.target)
      if (!element) { scheduleHide(); return }
      cancelHide()
      if (anchor === element) return
      hide()
      anchor = element
      originalTitle = element.getAttribute('title')
      element.removeAttribute('title')
      element.setAttribute('aria-describedby', [element.getAttribute('aria-describedby'), id].filter(Boolean).join(' '))
      setTooltip({ text: element.textContent.trim(), rect: element.getBoundingClientRect() })
    }
    const leave = (event) => {
      if (anchor?.contains(event.relatedTarget) || tooltipRef.current?.contains(event.relatedTarget)) return
      scheduleHide()
    }
    const scroll = (event) => {
      if (tooltipRef.current?.contains(event.target)) return
      if (anchor && (anchor === document.activeElement || document.activeElement?.contains(anchor))) {
        setTooltip({ text: anchor.textContent.trim(), rect: anchor.getBoundingClientRect() })
      } else hide()
    }
    const key = (event) => { if (event.key === 'Escape' || event.key === 'Enter') hide() }
    const refresh = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        for (const element of managed) {
          if (!element.isConnected || !clipped(element)) {
            if (element.getAttribute('tabindex') === '0') element.removeAttribute('tabindex')
            managed.delete(element)
          }
        }
        for (const element of document.querySelectorAll(selector)) {
          if (clipped(element) && !element.hasAttribute('tabindex') && !element.closest('a, button, input, select, textarea, [tabindex], [contenteditable="true"]')) {
            element.tabIndex = 0
            managed.add(element)
          }
        }
        if (anchor && (!anchor.isConnected || !clipped(anchor))) hide()
      })
    }
    const observer = new MutationObserver(refresh)
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'data-layout'] })
    document.addEventListener('pointerover', show)
    document.addEventListener('pointerout', leave)
    document.addEventListener('focusin', show)
    document.addEventListener('focusout', leave)
    document.addEventListener('pointerdown', hide)
    document.addEventListener('keydown', key)
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', refresh)
    refresh()
    return () => {
      cancelHide()
      cancelAnimationFrame(frame)
      observer.disconnect()
      document.removeEventListener('pointerover', show)
      document.removeEventListener('pointerout', leave)
      document.removeEventListener('focusin', show)
      document.removeEventListener('focusout', leave)
      document.removeEventListener('pointerdown', hide)
      document.removeEventListener('keydown', key)
      window.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', refresh)
      for (const element of managed) if (element.getAttribute('tabindex') === '0') element.removeAttribute('tabindex')
    }
  }, [id])

  useLayoutEffect(() => {
    const element = tooltipRef.current
    if (!element || !tooltip) return
    if (!element.matches(':popover-open')) element.showPopover?.()
    const { width, height } = element.getBoundingClientRect()
    const { rect } = tooltip
    element.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))}px`
    element.style.top = `${Math.max(12, rect.bottom + height + 8 <= window.innerHeight - 12 ? rect.bottom + 8 : rect.top - height - 8)}px`
  }, [tooltip])

  return tooltip && createPortal(
    <div ref={tooltipRef} id={id} role="tooltip" popover="manual" className="ui-overflow-tooltip"
      onPointerEnter={() => window.clearTimeout(timerRef.current)} onPointerLeave={() => hideRef.current()}>
      {tooltip.text}
    </div>, document.body)
}
