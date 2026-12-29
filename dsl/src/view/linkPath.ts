import { Position as RfPosition } from '@xyflow/react'
// A link loops under its nodes when both ends sit on a bottom handle (a back link, see sidesFor).
export function loopsUnder(source: RfPosition, target: RfPosition): boolean {
  return source === RfPosition.Bottom && target === RfPosition.Bottom
}
