import type { ChartLayout } from '../codelayout/types'

/** Below this zoom node text is a smudge, so a bigger level is shown at READABLE_ZOOM from its top left instead. */
export const MIN_FIT_ZOOM = 0.35
export const READABLE_ZOOM = 0.7
export const FIT_PADDING = 24
/** A level with fewer nodes than this opens with everything inside, down to FIT_ALL_ZOOM. Bigger ones keep the readable minimum. */
export const FIT_ALL_BELOW = 200
export const FIT_ALL_ZOOM = 0.25

export interface Fit { viewport: { x: number; y: number; zoom: number }; outside: number }

/** The first view of a level: everything inside when that needs zoom >= MIN_FIT_ZOOM, else the top-left cluster. */
export function computeFit(layout: ChartLayout, width: number, height: number, minFit = MIN_FIT_ZOOM): Fit {
  const fit = Math.min((width - 2 * FIT_PADDING) / layout.width, (height - 2 * FIT_PADDING) / layout.height)
  if (!(fit > 0)) return { viewport: { x: FIT_PADDING, y: FIT_PADDING, zoom: 1 }, outside: 0 }
  if (fit >= minFit) {
    const zoom = Math.min(1, fit)
    return { viewport: { x: Math.max(FIT_PADDING, (width - layout.width * zoom) / 2), y: Math.max(FIT_PADDING, (height - layout.height * zoom) / 2), zoom }, outside: 0 }
  }
  const zoom = READABLE_ZOOM
  const [right, bottom] = [(width - FIT_PADDING) / zoom, (height - FIT_PADDING) / zoom]
  return { viewport: { x: FIT_PADDING, y: FIT_PADDING, zoom }, outside: layout.nodes.filter((n) => n.x + n.width > right || n.y + n.height > bottom).length }
}
