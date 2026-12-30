import type { FactList, LanguageProfile } from './types'

/** Returns one message per broken rule; an empty array means the list is valid. */
export function validateFactList(list: FactList, profile: LanguageProfile): string[] {
  const errors: string[] = []
  const byId = new Map<string, (typeof list.nodes)[number]>()
  for (const n of list.nodes) {
    if (byId.has(n.id)) errors.push(`duplicate id: ${n.id}`)
    byId.set(n.id, n)
  }
  if (list.language !== profile.language) errors.push(`language ${list.language} is not ${profile.language}`)
  if (byId.get(list.root)?.kind !== profile.rootKind) errors.push(`root ${list.root} is missing or not a ${profile.rootKind}`)
  for (const n of list.nodes) {
    if (n.file.includes('\\')) errors.push(`file of ${n.id} must use '/'`)
    if (!(n.kind in profile.kinds)) {
      errors.push(`unknown kind ${n.kind} on ${n.id}`)
      continue
    }
    if (n.parent === null) {
      if (n.id !== list.root && n.kind !== profile.externalKind) errors.push(`${n.id} has no parent`)
      continue
    }
    const parent = byId.get(n.parent)
    if (!parent) errors.push(`parent ${n.parent} of ${n.id} does not exist`)
    else if (!profile.kinds[parent.kind]?.contains.includes(n.kind)) errors.push(`${parent.kind} ${parent.id} cannot contain ${n.kind} ${n.id}`)
  }
  for (const l of list.links) {
    if (!byId.has(l.from)) errors.push(`link from ${l.from} does not exist`)
    if (!byId.has(l.to)) errors.push(`link to ${l.to} does not exist`)
    if (!profile.linkKinds.includes(l.kind)) errors.push(`unknown link kind ${l.kind}`)
  }
  return errors
}
