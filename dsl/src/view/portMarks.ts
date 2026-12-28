import type { Port } from '../domain/Port'
// Shown after a port's name: … for several arguments, ? for an optional one.
export function portMarks(port: Pick<Port, 'multiple' | 'optional'>): string {
  return `${port.multiple ? '…' : ''}${port.optional ? '?' : ''}`
}
