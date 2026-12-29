export function withPhase(label, module) {
  const phase = module?.phase?.name || module?.phase?.code
  return phase && label ? `${label} · ${phase}` : label
}

export function moduleLabel(module) {
  const label = [module.code, module.name].filter(Boolean).join(' – ')
  return withPhase(label || `Module #${module.id}`, module)
}
