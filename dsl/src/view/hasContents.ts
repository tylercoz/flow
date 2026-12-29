// The chart is read-only and the text defines the contents, so an empty component has nothing to open into.
// A `box` or `frame` in an inside block is a Shape, not a Placement, yet it is drawn on the level, so it counts.
export const hasContents = (inner: { placements: readonly unknown[]; shapes: readonly unknown[] }): boolean =>
  inner.placements.length > 0 || inner.shapes.length > 0
