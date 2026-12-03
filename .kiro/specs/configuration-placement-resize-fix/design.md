# Configuration Placement Resize Fix Bugfix Design

## Overview

A non-component Placement (most visibly Configuration) can be resized below the size its content needs. `PlacementNode` gives `NodeResizer` a fixed 120×48 minimum for these Placements. The body cannot render smaller than its content, because its inline `minWidth`/`minHeight` and the content's own layout win. On release, `setBounds` stores the too-small size, the Diagram is re-projected, and the box snaps back to its content size. The stored size and the visible size then differ.

Component Placements already avoid this: `PlacementNode` measures the box's min-content size when a resize starts (`measureMinSize`) and passes it to `NodeResizer`. The fix applies the same measurement to every non-component Placement. The measurement moves into one reusable hook that both body types use. The domain, persistence, and `ShapeNode` stay unchanged.

## Glossary

- **Bug_Condition (C)**: A resize of a non-component Placement that ends smaller than its content needs, in width or in height.
- **Property (P)**: The resize can't go below the content's needed size, and the released size is both stored and rendered.
- **Preservation**: Behavior for Component Placements, Shapes, Text Placements, never-resized Placements, growth past the stored size, and size persistence, all unchanged.
- **MIN_SIZE**: The 120×48 floor in `src/view/PlacementNode.tsx` for non-component Placements. It stays as the lower bound of the measurement.
- **measureMinSize**: Function in `src/view/PlacementNode.tsx` that lays the box out at min-content size, reads `offsetWidth`/`offsetHeight`, and restores the styles in the same task.
- **content size**: The size the body takes when its stored-size floor is lifted and it is laid out at min-content.
- **Stored size**: `placement.size`, set by `Placement.setBounds`.

## Bug Details

### Bug Condition

The bug manifests when the user resizes a non-component Placement (Configuration, or any Resource with a type or format line, or a wrapping name) so that the dragged width or height is below the content size. `PlacementNode` passes `MIN_SIZE` to `NodeResizer` for these Placements, so the drag is accepted. `measureMinSize` is only called for components.

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type ResizeEnd { placement, releasedSize }
  OUTPUT: boolean

  RETURN NOT isComponent(input.placement)
         AND NOT isText(input.placement)
         AND (input.releasedSize.width  < contentSize(input.placement).width
              OR input.releasedSize.height < contentSize(input.placement).height)
END FUNCTION
```

### Examples

- A Configuration with a name and 5 entries is about 150px tall. Dragging its bottom handle to 60px stores 60, then the box renders at 150. Expected: the drag stops at 150.
- A Resource with a type line and a format line is resized to 120×48. Expected: the drag stops at the content size.
- A Configuration is resized to 120×48, saved, and reloaded. Today the box renders at the content size and the stored 48 is dead data. Expected: the stored size is never below the content size at the time of the resize.
- Edge: a Configuration resized to exactly its content size keeps that size (no change from today).
- Edge: a Component Placement resized to its measured minimum is unaffected.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Resizing at or above the content size stores and renders the released size (3.1).
- Component Placements keep the measured minimum from ports and name (3.2).
- Shapes (box and diamond) keep their own fixed minimums in `ShapeNode` (3.3).
- A never-resized Placement fits its content, with no stored size (3.4).
- Content growth after a resize still grows the box past the stored size (3.5).
- Save, load, copy, paste, move into a component, undo, and redo carry size and position unchanged (3.6).
- Text Placements resize without a border or handles (3.7).
- A top or left resize still stores the moved origin with the new size (3.8).

**Scope:**
All inputs where the released size is at or above the content size, and all Component, Shape and Text Placements, are unaffected. Only the minimum passed to `NodeResizer` for non-component, non-text Placements changes.

## Hypothesized Root Cause

1. **Fixed minimum for non-components (confirmed by code reading)**: `minSize = isComponent ? measured : MIN_SIZE`. Content larger than 120×48 is never accounted for.
   - `onResizeStart` only measures when `isComponent`.
   - The only `ref` to the box is attached in `ComponentBody`, so `ResourceBody` can't be measured today.
2. **Stored size is a floor, not a clamp**: `floor` uses `Math.max(base, stored)`, so a too-small stored size silently loses to the content. That hides the mismatch instead of preventing it, and it is correct for 3.5. It must stay.
3. **Rejected causes**: persistence, serialization, copy, and undo were checked and carry the size correctly. `NodeBounds` and `Placement.setBounds` store whatever they are given, so the clamp belongs in the view.

## Correctness Properties

Property 1: Bug Condition - Resize stops at content size

_For any_ resize of a non-component, non-text Placement where the bug condition holds (isBugCondition returns true), the fixed `PlacementNode` SHALL give `NodeResizer` a minimum at least the content size, so the released size is not below the content size, and the stored size equals the rendered size. The resize frame and the visible box stay the same size throughout the drag.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

Property 2: Preservation - Other resizes and size persistence

_For any_ input where the bug condition does NOT hold (isBugCondition returns false), the fixed `PlacementNode` SHALL produce the same result as the original: the released size is stored and rendered, Component and Shape minimums are unchanged, content growth still grows the box, and save, load, copy, and undo carry the size unchanged.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8**

## Fix Implementation

### Components

All changes are in `src/view/`. No domain or persistence code changes.

| Component | Responsibility | Public interface | Collaborators | Requirements |
| --- | --- | --- | --- | --- |
| `useMinContentSize` (new hook, `src/view/useMinContentSize.ts`) | Own the box ref and the measured minimum. Measure at min-content when a resize starts, never below a given floor. | `useMinContentSize(floor: Size): { ref: RefObject<HTMLDivElement>; minSize: Size; measure(): void }` | `NODE_SIZE`, `MIN_SIZE` (floors passed in), `NodeResizer` (consumer) | 2.1, 2.2, 2.3, 3.2 |
| `measureMinSize` (moved from `PlacementNode.tsx` into the hook file, floor becomes a parameter) | Lay out at min-content, lift the stored-size floor, read size, restore styles | `measureMinSize(el: HTMLElement, floor: Size): Size` | DOM only | 2.1, 2.2, 3.2 |
| `PlacementNode` | Pick the floor per kind (`NODE_SIZE` for components, `MIN_SIZE` otherwise), call `measure()` from `onResizeStart` for every kind, hand `ref` to the body, pass `minSize` to `NodeResizer` | existing | `useMinContentSize`, `ComponentBody`, `ResourceBody` | 2.1, 2.2, 3.2 |
| `ResourceBody` | Attach the shared `ref` to its root `div`. It has no other change. | adds `box` prop, same shape as `ComponentBody` | `PlacementNode` | 2.1, 2.2 |
| `ComponentBody` | Unchanged except it receives `ref` from the hook instead of a local `useRef` | existing `box` prop | `PlacementNode` | 3.2 |

Reuse: Component and non-component bodies share one measuring path. `ShapeNode` is not changed, since a Shape's content is fixed text in a fixed-minimum box and is outside the bug condition (3.3). If a later change wants Shapes to measure, they can adopt the same hook.

### Specific Changes

**File**: `src/view/PlacementNode.tsx`

1. **Floor per kind**: replace `minSize = isComponent ? measured : MIN_SIZE` with the hook's `minSize`, created with `useMinContentSize(base)` where `base` is already `isComponent ? NODE_SIZE : MIN_SIZE`.
2. **Measure for all kinds**: `onResizeStart` calls `measure()` unconditionally. Text Placements have no handles and never start a resize (3.7), so this adds no cost for them.
3. **Ref on `ResourceBody`**: root `div` gets `ref={box}`.
4. **Initial state**: the hook starts at its floor, as `useState(NODE_SIZE)` does today.

**File**: `src/view/useMinContentSize.ts` (new)

5. **Hook and helper**: move `measureMinSize` here, replacing its hard-coded `NODE_SIZE` floor with the `floor` parameter. Keep the existing comments about restoring styles in the same task and about `offsetWidth` ignoring zoom.

**File**: `docs/diagrams/system-architecture.mmd`

6. Add a `useMinContentSize` node, with edges `PlacementNode --> useMinContentSize` ("measures min-content size when a resize starts") and `useMinContentSize --> nodeSize`. `docs/diagrams/README.md` needs no change (it describes the file, not each node).

**Behavior notes**

- **Width**: `.placement-entries` cuts long values on one line, so min-content width stays small for Configurations. Height is the real constraint, and it is measured at min-content width, which makes it a conservative minimum (the tallest the content can be). This is the same trade-off the Component measurement already makes.
- **Old saved data**: a stored size already below the content size stays in the file. It keeps rendering at the content size through the existing `Math.max` floor, which satisfies 2.4. The next resize replaces it. No `schemaVersion` bump or migration is needed.

## Testing Strategy

### Validation Approach

Surface the bug on unfixed code, then confirm the fix and preservation. jsdom has no layout, so `offsetWidth` and `offsetHeight` are 0 and the measurement can't be checked there. The tests split accordingly: pure logic in Vitest, layout behavior in a browser check.

### Exploratory Bug Condition Checking

**Goal**: Confirm that the minimum given to `NodeResizer` for a Configuration is the fixed `MIN_SIZE` regardless of content. If the observed minimum already tracks content, the root cause is wrong and must be re-hypothesized.

**Test Plan**: The project has no jsdom or React test renderer, and Vitest only runs `src/**/*.test.ts`. Test `measureMinSize` directly with a fake element (a `style` object plus stubbed `offsetWidth`/`offsetHeight`) and a `MIN_SIZE` floor. On the UNFIXED code the function has no floor parameter and always floors at `NODE_SIZE`, so the property fails. The wiring in `PlacementNode` is covered by the browser check.

**Test Cases**:
1. **Configuration with entries**: stubbed content 150px tall; after resize start the minimum height is 48 (will fail on unfixed code).
2. **Resource with type and format line**: the minimum is 120×48 despite taller content (will fail on unfixed code).
3. **Wrapping name**: the same (will fail on unfixed code).
4. **Content exactly at MIN_SIZE**: the minimum is 120×48 (passes on both).

**Expected Counterexamples**:
- `NodeResizer` receives 120×48 for any non-component content.
- Cause: `onResizeStart` skips measurement for non-components, and `ResourceBody` has no ref.

### Fix Checking

**Goal**: For all resizes where the bug condition holds, the minimum passed to `NodeResizer` is at least the content size.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  min := nodeResizerMin_fixed(input.placement)
  ASSERT min.width  >= contentSize(input.placement).width
     AND min.height >= contentSize(input.placement).height
END FOR
```

### Preservation Checking

**Goal**: For all inputs where the bug condition does not hold, behavior matches the original.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT original(input) = fixed(input)
END FOR
```

**Testing Approach**: Property-based testing, because it generates many content and size combinations and catches boundary cases around the floor.

**Test Plan**: Observe the unfixed minimums for Component, Shape, and Text Placements and for non-component content at or below MIN_SIZE, then assert they are unchanged.

**Test Cases**:
1. **Component minimum**: measured from ports and name, never below `NODE_SIZE`.
2. **Small non-component content**: the minimum stays 120×48 (the floor).
3. **Shape minimums**: `ShapeNode` is untouched.
4. **Size round trip**: `setBounds`, serialize, load, copy, and undo keep size (existing persistence and `Diagram` tests).

### Unit Tests

- `measureMinSize(el, floor)`: never returns below the floor, returns the element's size above it, and restores all five inline styles.
- `useMinContentSize`: the initial `minSize` equals the floor, and `measure()` updates it.
- `PlacementNode`: the minimum for a non-component updates after resize start, and the Component minimum is unchanged.
- Text Placement: no `NodeResizer` handles (existing behavior).

### Property-Based Tests

- For any floor and any measured element size (fast-check, with `offsetWidth`/`offsetHeight` stubbed), `measureMinSize` returns `max(floor, measured)` per axis.
- For any non-component content size, the minimum given to `NodeResizer` is `max(MIN_SIZE, content)` per axis.
- For any size, `setBounds`, serialize, and load keep the size (extends the existing round-trip property).

### Integration Tests

Run in a real browser with `npm run dev`, since jsdom can't lay out:
- Select a Configuration with 5 entries and drag the bottom handle up. The frame stops at the content height and the box doesn't snap on release.
- Resize a Configuration larger, save, reload, and undo and redo. The size holds.
- Add entries after a resize. The box grows past the stored size.
- Resize a Component, a Shape and a Text Placement. Their behavior is unchanged.
- Resize from the top-left handle. The origin moves and the size holds.
