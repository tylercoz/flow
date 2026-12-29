import { useRef, useState, type RefObject } from 'react'

export interface Size {
  width: number
  height: number
}

// Lays the box out at its min-content size, reads it, and restores it in the same task, so nothing is painted.
// offsetWidth/offsetHeight ignore the viewport's zoom transform, so the result is already in flow units.
// The stored-size floor is lifted too, or the result would be the current size rather than the content's.
export function measureMinSize(el: HTMLElement, floor: Size): Size {
  const { flex, width, height, minWidth, minHeight } = el.style
  Object.assign(el.style, { flex: 'none', width: 'min-content', height: 'min-content', minWidth: '0', minHeight: '0' })
  const size = { width: Math.max(floor.width, el.offsetWidth), height: Math.max(floor.height, el.offsetHeight) }
  Object.assign(el.style, { flex, width, height, minWidth, minHeight })
  return size
}

// The smallest box that still fits its content. Measured on demand, because content changes between
// resizes and a fixed minimum would let the user shrink the box past it.
export function useMinContentSize(floor: Size): { ref: RefObject<HTMLDivElement | null>; minSize: Size; measure: () => void } {
  const ref = useRef<HTMLDivElement>(null)
  const [minSize, setMinSize] = useState(floor)
  const measure = () => {
    if (ref.current) setMinSize(measureMinSize(ref.current, floor))
  }
  return { ref, minSize, measure }
}
