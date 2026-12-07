import { forwardRef } from 'react'

const visualClass = /^(?:(?:hover|active|focus|focus-visible|disabled|sm|md|lg):)*(?:bg-|text-(?:white|black|gray-|slate-|red-|green-|blue-|amber-|orange-|emerald-|purple-|\[)|rounded|border(?:-|$)|shadow|font-|px-|py-|p-\d|h-|w-(?:8|9|10|11|12)$|transition|duration-|ring|outline)/

const Button = forwardRef(function Button({ as: Component = 'button', variant, size, className = '', children, disabled, ...props }, ref) {
  const icon = size === 'icon' || (!size && (/ui-icon-button/.test(className) || /(?:^|\s)w-(?:8|9|10)(?:\s|$)/.test(className)) && !/w-full/.test(className))
  const primary = /ui-button-primary/.test(className) || (/(?:bg|from)-\[#(?:7A0019|7a0019|73172b|641326)\]/.test(className) && /text-white/.test(className))
  const selected = props['aria-pressed'] === true
  const tone = variant || (/text-white\//.test(className) && !/bg-/.test(className) ? 'ghost' : primary || selected ? 'primary' : /text-red-|bg-red-/.test(className) ? 'danger' : /text-green-|text-emerald-|bg-green-|bg-emerald-/.test(className) ? 'success' : /text-blue-|bg-blue-/.test(className) ? 'blue' : /text-amber-|text-orange-|bg-amber-|bg-orange-/.test(className) ? 'warning' : 'secondary')
  const layout = className.split(/\s+/).filter((token) => !visualClass.test(token) && !/^ui-(?:button|icon-button)/.test(token)).join(' ')
  return <Component ref={ref} disabled={disabled} {...props} className={`ui-control ui-control-${tone} ${icon ? 'ui-control-icon' : size === 'compact' ? 'ui-control-compact' : 'ui-control-label'} ${layout}`}>
    {children}
  </Component>
})

export default Button
