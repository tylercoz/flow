import type { LanguageProfile } from '../facts/types'
import type { HideSettings } from '../hiding/applyHiding'
import { setDepth, setFocusCount, toggleCollapsed, toggleKind } from './chartLevel'

export function HidingPanel({ settings, profile, names, onChange }: {
  settings: HideSettings
  profile: LanguageProfile
  names: ReadonlyMap<string, string>
  onChange: (s: HideSettings) => void
}) {
  const all = Object.keys(profile.kinds)
  const flag = (label: string, key: 'hidePrivate' | 'hideTests' | 'hideApproximate') => (
    <label className="cc-check">
      <input type="checkbox" checked={settings[key]} onChange={(e) => onChange({ ...settings, [key]: e.target.checked })} />
      {label}
    </label>
  )
  return (
    <section className="cc-panel cc-hiding" aria-label="Hiding">
      <strong>Hiding</strong>
      <fieldset>
        <legend>Kinds</legend>
        {all.map((k) => (
          <label key={k} className="cc-check">
            <input type="checkbox" checked={settings.kinds === null || settings.kinds.includes(k)} onChange={() => onChange(toggleKind(settings, k, all))} />
            {profile.kinds[k].label}
          </label>
        ))}
      </fieldset>
      <label className="cc-check">
        Depth
        <input type="number" min={0} aria-label="Depth" placeholder="all" value={settings.depth ?? ''} onChange={(e) => onChange(setDepth(settings, e.target.value))} />
      </label>
      {flag('Hide private', 'hidePrivate')}
      {flag('Hide tests', 'hideTests')}
      {flag('Hide approximate links', 'hideApproximate')}
      <div>
        Collapsed: {settings.collapsed.length === 0 && <span className="cc-none">none</span>}
        {settings.collapsed.map((id) => (
          <button key={id} type="button" onClick={() => onChange(toggleCollapsed(settings, id))}>{names.get(id) ?? id} x</button>
        ))}
      </div>
      <div>
        Neighbours: {settings.focus === null && <span className="cc-none">none</span>}
        {settings.focus && (
          <>
            {names.get(settings.focus.id) ?? settings.focus.id}, steps{' '}
            <input type="number" min={0} aria-label="Neighbour steps" value={settings.focus.n} onChange={(e) => onChange(setFocusCount(settings, Number.parseInt(e.target.value, 10) || 0))} />
            <button type="button" onClick={() => onChange({ ...settings, focus: null })}>Clear</button>
          </>
        )}
      </div>
    </section>
  )
}
