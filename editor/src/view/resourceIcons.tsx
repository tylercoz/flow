import type { ReactElement, SVGProps } from 'react'
import type { ResourceKind } from '../domain/ResourceKinds'
import type { ShapeKind } from '../domain/Shape'

const SVG_PROPS: SVGProps<SVGSVGElement> = {
  viewBox: '0 0 24 24',
  width: 16,
  height: 16,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}

// Icons are decorative; the adjacent text names the kind, so they are hidden from assistive tech.
const ICONS: Record<ResourceKind | ShapeKind, ReactElement> = {
  database: (
    <svg {...SVG_PROPS}>
      <ellipse cx="12" cy="5.5" rx="7" ry="2.5" />
      <path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" />
    </svg>
  ),
  // Git branch: a main line with a second branch forking off and merging back.
  repository: (
    <svg {...SVG_PROPS}>
      <circle cx="6" cy="5" r="2.5" />
      <circle cx="6" cy="19" r="2.5" />
      <circle cx="18" cy="8" r="2.5" />
      <path d="M6 7.5v9M18 10.5c0 4-12 2-12 6" />
    </svg>
  ),
  artifact: (
    <svg {...SVG_PROPS}>
      <path d="M6 3h8l4 4v14H6zM14 3v4h4" />
    </svg>
  ),
  // C4 person: round head over a rounded torso.
  user: (
    <svg {...SVG_PROPS}>
      <circle cx="12" cy="7" r="3.5" />
      <path d="M5 21v-3a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v3z" />
    </svg>
  ),
  // C4 component: a box with two port tabs on its left edge.
  component: (
    <svg {...SVG_PROPS}>
      <path d="M7 4h13v16H7zM3 9h8M3 15h8" />
    </svg>
  ),
  // A capital T: serif bar over a stem.
  text: (
    <svg {...SVG_PROPS}>
      <path d="M5 6V4h14v2M12 4v16M9 20h6" />
    </svg>
  ),
  // Folder: a tab on a box.
  directory: (
    <svg {...SVG_PROPS}>
      <path d="M3 6h6l2 2h10v11H3z" />
    </svg>
  ),
  // Books: three spines on a shelf.
  library: (
    <svg {...SVG_PROPS}>
      <path d="M4 4h4v16H4zM10 4h4v16h-4zM16 6l4 1-3 13-4-1z" />
    </svg>
  ),
  // Sliders: two tracks with a knob each.
  configuration: (
    <svg {...SVG_PROPS}>
      <path d="M4 8h16M4 16h16" />
      <circle cx="9" cy="8" r="2" />
      <circle cx="15" cy="16" r="2" />
    </svg>
  ),
  box: (
    <svg {...SVG_PROPS}>
      <path d="M4 6h16v12H4z" />
    </svg>
  ),
  diamond: (
    <svg {...SVG_PROPS}>
      <path d="M12 3l9 9-9 9-9-9z" />
    </svg>
  ),
  frame: (
    <svg {...SVG_PROPS}>
      <path d="M4 4h16v16H4zM4 9h16" />
    </svg>
  ),
  'input-object': (
    <svg {...SVG_PROPS}>
      <path d="M4 5h16v14H4zM8 10h8M8 14h5" />
    </svg>
  ),
}

// Unlike the kind icons this one carries meaning on its own, so it has a title instead of aria-hidden.
export function NoteIcon(): ReactElement {
  return (
    <svg {...SVG_PROPS} aria-hidden={undefined} role="img" width={12} height={12} className="note-icon">
      <title>Has a note</title>
      <path d="M5 3h14v18l-4-3H5zM8 8h8M8 12h6" />
    </svg>
  )
}

export function ResourceIcon({ kind }: { kind: ResourceKind | ShapeKind }): ReactElement {
  return ICONS[kind]
}
