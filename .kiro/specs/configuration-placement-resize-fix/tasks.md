# Implementation Plan

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Non-component resize minimum ignores content
  - **CRITICAL**: This test MUST FAIL on unfixed code. Failure confirms the bug exists.
  - **DO NOT attempt to fix the test or the code when it fails**
  - **GOAL**: Surface counterexamples showing the measurement cannot serve non-component Placements
  - **Scoped PBT Approach**: The project has no jsdom or React test renderer and only runs `src/**/*.test.ts`, so test the pure measuring logic with a fake element (`style` object plus stubbed `offsetWidth`/`offsetHeight`). Do not add a test dependency.
  - Add `src/view/useMinContentSize.property.test.ts`. First add `export` to `measureMinSize` in `src/view/PlacementNode.tsx` so the unfixed function can be imported
  - Property: for any floor and any element size, `measureMinSize(el, floor)` returns `max(floor, element size)` per axis. This is expectedBehavior from design, with `isBugCondition` content larger than `MIN_SIZE`
  - On unfixed code `measureMinSize` takes no floor and always floors at `NODE_SIZE`, so a floor of `MIN_SIZE` with small content fails
  - Run `npm test` on UNFIXED code
  - **EXPECTED OUTCOME**: Test FAILS (this proves the bug exists)
  - Document counterexamples (for example `floor = 120×48`, element 10×10: returns `NODE_SIZE`, not 120×48)
  - Mark complete when the test is written, run, and the failure is documented
  - _Requirements: 1.1, 1.2, 2.1, 2.2_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Component minimum, size round trip, content floor
  - **IMPORTANT**: Follow observation-first methodology
  - Observe on UNFIXED code: `measureMinSize(el)` returns `max(NODE_SIZE, element size)` per axis and restores `flex`, `width`, `height`, `minWidth`, `minHeight`
  - Write property-based tests in `src/view/useMinContentSize.property.test.ts` for the component case (floor `NODE_SIZE`, one-argument call on unfixed code): result is `max(NODE_SIZE, measured)` per axis, and the five inline styles are restored
  - Extend `src/persistence/roundTrip.property.test.ts` only if it does not already cover it: for any `setBounds` size, serialize then load keeps the size (3.6)
  - Run tests on UNFIXED code
  - **EXPECTED OUTCOME**: Tests PASS (baseline behavior to preserve)
  - Mark complete when the tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.4, 3.5, 3.6_

- [x] 3. Fix for non-component Placement resizing below its content

  - [x] 3.1 Build `useMinContentSize` and `measureMinSize(el, floor)`
    - Create `src/view/useMinContentSize.ts` and move `measureMinSize` from `PlacementNode.tsx` into it, replacing the hard-coded `NODE_SIZE` floor with the `floor` parameter
    - Keep the comments about restoring styles in the same task and about `offsetWidth` ignoring zoom
    - Export `useMinContentSize(floor): { ref, minSize, measure }`. `minSize` starts at `floor`, and `measure()` sets it from `measureMinSize(ref.current, floor)`
    - Remove the temporary `export` added in task 1 and update the task 1 and 2 tests to import from the new file
    - _Bug_Condition: isBugCondition(input) where a non-component, non-text Placement is released below contentSize_
    - _Expected_Behavior: minimum given to NodeResizer >= contentSize per axis_
    - _Preservation: Component minimum stays measured from ports and name, never below NODE_SIZE_
    - _Requirements: 2.1, 2.2, 3.2_

  - [x] 3.2 Wire `PlacementNode` and `ResourceBody` to the hook
    - In `PlacementNode`, replace the local `useRef`, `useState(NODE_SIZE)` and `minSize` with `useMinContentSize(base)`, where `base` is `isComponent ? NODE_SIZE : MIN_SIZE`
    - `onResizeStart` calls `measure()` for every kind
    - Pass `ref` to `ComponentBody` (replacing its local ref) and add the same `box` prop to `ResourceBody`, attached to its root `div`
    - Leave `ShapeNode`, the domain and persistence unchanged
    - _Bug_Condition: isBugCondition(input) from design_
    - _Expected_Behavior: expectedBehavior(result) from design_
    - _Preservation: Preservation Requirements from design (3.1 to 3.8)_
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4, 3.5, 3.7, 3.8_

  - [x] 3.3 Update `docs/diagrams/system-architecture.mmd`
    - Add the node `useMinContentSize["useMinContentSize: measures min-content size when a resize starts"]` to the View subgraph
    - Add the edges `PlacementNode -->|"resize start: measure min-content size, floor per kind"| useMinContentSize` and `useMinContentSize -->|"component floor"| nodeSize`. Add a `nodeSize` node to the View subgraph if the diagram has none
    - `docs/diagrams/README.md` needs no change
    - _Requirements: 2.1, 2.2, 3.2_

  - [x] 3.4 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Non-component resize minimum tracks content
    - **IMPORTANT**: Re-run the SAME test from task 1. Do NOT write a new test.
    - Run `npm test`
    - **EXPECTED OUTCOME**: Test PASSES (confirms the bug is fixed)
    - _Requirements: 2.1, 2.2_

  - [x] 3.5 Verify preservation tests still pass
    - **Property 2: Preservation** - Component minimum, size round trip, content floor
    - **IMPORTANT**: Re-run the SAME tests from task 2. Do NOT write new tests.
    - Run `npm test`
    - **EXPECTED OUTCOME**: Tests PASS (no regressions)
    - _Requirements: 3.1, 3.2, 3.4, 3.5, 3.6_

- [x] 4. Checkpoint - Build, test, lint and browser check
  - Run `npm run build`, `npm test` and `npm run lint`. All must pass.
  - In a browser (`npm run dev`, started by the user), check the integration cases from the design: Configuration bottom handle stops at content height with no snap on release; size holds after save, reload, undo and redo; adding entries grows the box; Component, Shape and Text Placements behave as before; top-left resize moves the origin
  - Confirm `docs/diagrams/system-architecture.mmd` matches the code
  - Ask the user if questions arise.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8_
