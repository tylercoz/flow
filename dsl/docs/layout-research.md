# Layout research: clearer left-to-right charts

Built: 2026-12-29 in the commit "DSL: break cycles in text order so charts read left to right"

Built: 2026-12-29 in the commit "DSL: route links and labels so nothing overlaps": every measured handle is an ELK port (`FIXED_POS`), the chart draws ELK's orthogonal routes and label spots for forward links, and a back link's lane clears every node it passes (`e2e/overlap.spec.ts` checks all starter levels).

**Summary:** Today ELK breaks cycles with its default greedy rule, which can reverse the wrong link and scramble the whole row. Setting `elk.layered.cycleBreaking.strategy` to `DFS_NODE_ORDER` fixes the order in every sample, with no other code change.

## 1. How layout works today

Code: `dsl/src/layout/ElkLayoutEngine.ts`, `LayoutGraphBuilder.ts`, `PortCopies.ts`; `dsl/src/view/DiagramProjector.ts` (`sidesFor`), `LinkEdge.tsx`, `LinkMerger.ts`.

ELK options set on the root (`ROOT_OPTIONS`):

| Option | Value |
| --- | --- |
| `elk.algorithm` | `layered` |
| `elk.direction` | `RIGHT` |
| `elk.hierarchyHandling` | `INCLUDE_CHILDREN` |
| `elk.layered.considerModelOrder.strategy` | `NODES_AND_EDGES` |
| `elk.layered.spacing.nodeNodeBetweenLayers` | 90 |
| `elk.spacing.nodeNode` / `componentComponent` | 50 / 60 |

Per node: `elk.layered.layering.layerConstraint` is `FIRST` for the open component's input, environment and configuration ports and `LAST` for output, exception and log ports. A frame gets `elk.padding` and a copy of the two spacings.

Not set, so ELK defaults apply:
- Cycle breaking: `GREEDY`.
- Layering: `NETWORK_SIMPLEX`.
- Node placement: `BRANDES_KOEPF`.
- Crossing minimisation: `LAYER_SWEEP`.
- Edge routing: `ORTHOGONAL`.
- `feedbackEdges`: false.
- No ELK ports. Component ports are drawn by React Flow as handles; ELK sees whole nodes.
- Link labels go to ELK as edge labels, which put each label in its own layer.

How a back link is drawn: **ELK's edge routes are thrown away.** `ElkLayoutEngine.collect` keeps only node boxes. The view draws a Bezier curve from handle to handle (`LinkEdge.tsx`). `sidesFor()` moves a side handle: if the target lies fully left of the source, both ends use the `bottom` handles (the link loops under both nodes). Same-layer links join the facing sides. A link between named ports (`in`/`out`) keeps its right-to-left handles, so a back link between ports is a Bezier that cuts back across the nodes.

Two problems follow:
1. **Wrong edge is reversed.** ELK's greedy cycle breaking picks edges by degree, not by the order of the text. In the sample below the user's flow is Reader, Parser, Binder, Store, Ui. ELK draws Binder, Store, Ui, Reader, Parser. Every link is forward except the one closing link, yet the start of the flow sits in the middle.
2. **The back link is a curve drawn after layout.** ELK reserves no room for it, so it crosses nodes or labels (port-to-port case).

Screenshots of the running app (dev server, 1500x800):
- `C:\Users\Tyler\.kiro\crew\scratch\2dac58e5\today-oneback-app.png` is the one-back-link chart (the six links of sample `oneBack`): scrambled order, back link `next` from Ui to Reader.

## 2. Methods

### Background
- Layered (Sugiyama) drawing: Sugiyama, Tagawa, Toda, "Methods for visual understanding of hierarchical system structures", IEEE SMC 1981. Four steps: cycle removal, layer assignment, crossing minimisation, coordinate assignment (plus edge routing). Gansner, Koutsofios, North, Vo, "A technique for drawing directed graphs", IEEE TSE 1993 (the Graphviz `dot` paper).
- Cycle removal is the feedback arc set problem: find the fewest edges whose reversal makes the graph acyclic. It is NP-hard. Heuristics: Eades, Lin, Smyth, "A fast and effective heuristic for the feedback arc set problem", 1993 (greedy; what ELK `GREEDY` follows); DFS back edges (what `dot` does); sort-based and SCC-based methods.
- Coordinate assignment: Brandes and Köpf, "Fast and simple horizontal coordinate assignment", 2001.
- Ports in layered layout: Schulze, Spönemann, von Hanxleden, "Drawing layered graphs with port constraints", JVLC 2014.
- Model order: von Hanxleden et al., "Model order in Sugiyama layouts" (2023, the basis of ELK's `considerModelOrder` and `*_NODE_ORDER` strategies).
- ELK reference: <https://eclipse.dev/elk/reference.html>, options pages under <https://eclipse.dev/elk/reference/options/>. Page text read: `cycleBreaking.strategy` ("reversed edges will point left if edges usually point right"; values GREEDY, DEPTH_FIRST, INTERACTIVE, MODEL_ORDER, GREEDY_MODEL_ORDER, SCC_CONNECTIVITY, SCC_NODE_TYPE, DFS_NODE_ORDER, BFS_NODE_ORDER), `feedbackEdges` ("highlighted by routing around the nodes"), `considerModelOrder.strategy`.
- Other tools: Graphviz `dot` (DFS cycle removal, back edges drawn through the middle, can set `constraint=false`); dagre (greedy FAS, plus `acyclicer: "greedy"`; its lack of any back-link routing is a known gap); d3-dag (Sugiyama with pluggable decrossing and coordinate steps); yFiles hierarchical layout (back edges routed as "backloops" at the side, a documented option); Mermaid and PlantUML pass the graph to dagre or Graphviz and take its result as it is.

### Ranked methods

**1. Cycle breaking that follows the text order (`DFS_NODE_ORDER`, or `MODEL_ORDER`, `DEPTH_FIRST`).**
- How: ELK walks the graph depth-first from the first nodes in model order, and reverses the edge that closes a cycle. The edge that points "back" in the text is the one drawn right to left.
- Fixes: wrong reversed link, scrambled node order. Result in experiment: order of nodes equals the text order in all samples (inversions 6 to 0, 4 to 0).
- Cost: none seen. Width grows a little (1504 to 1414 on one sample, 1234 to 1386 on another).
- Build: one line in `ROOT_OPTIONS`. Easy.
- Source: ELK `cycleBreaking.strategy` page, model order paper above. The values exist in the installed `elkjs` 0.12.2 (the run succeeded).

**2. Pre-reverse back links ourselves (own DFS in `LayoutGraphBuilder`), then draw them reversed.**
- How: before ELK runs, find back edges with a DFS in text order and feed them to ELK as reversed edges. ELK then sees an acyclic graph. Same result as method 1 in all samples (row `K`).
- Fixes: same as 1, and it lets us choose the rule (for example "an edge into a port marked `in` is never a back edge"). The result does not depend on how ELK versions change.
- Cost: we own more code and a test; the chart must flip the arrow for display (the view already knows source and target).
- Build: medium. Only needed if method 1 proves too coarse.

**3. Route back links around the outside, below the row.**
- How: after layout, every link whose target is left of its source gets a path that leaves the source, drops below all nodes, runs along the bottom and rises into the target. Today `sidesFor` does this only for side handles and with a Bezier.
- Fixes: the back link crossing nodes (the port-to-port case). The row reads left to right and the return path is clearly a "return".
- Cost: needs a lane height under the chart; several back links need separate lanes (offset by index) so they do not overlap. A Bezier with big control points looks loose; a rounded orthogonal path is cleaner.
- Build: medium. Change `LinkEdge.tsx` and `sidesFor` (give back links bottom handles for port links too, or a custom path). ELK can do part of it: with `elk.layered.feedbackEdges = true` and ports, ELK routes feedback edges around. In our run it only lengthened links (row `H`: total length 2193 to 3401), because we use no ELK ports and we discard its routes. Not worth it unless ELK ports are added.
- Sources: yFiles backloop routing; ELK `feedbackEdges`; dot has none.

**4. Style the back link: dashed or coloured, with a "return" label or marker.**
- How: a CSS class on links whose target is left of the source (`LinkEdge` already has `className` for dashed port-less links; add a second class). A different colour or `stroke-dasharray`.
- Fixes: nothing in the layout, but the reader sees at once which links go back. Cheap and works with any method.
- Cost: dashed already means "port-less link" here, so use a colour or a different dash, not the same dash.
- Build: easy.

**5. Port-side tricks: "return" ports on the top or bottom.**
- How: back links attach to top or bottom handles of the nodes (what `sidesFor` does for side handles) instead of the left and right ones.
- Fixes: link leaves and enters away from the forward flow, so no line runs back across the node body.
- Cost: nodes need top and bottom handles for named ports; the DSL port model has only left (in) and right (out). Changing it touches `PlacementNode.tsx`, the compiler's handle ids and the saved shape; old text must still compile.
- Build: hard. Only do it with method 3.

**6. Split a node into two copies.**
- How: a feedback target is drawn twice, once where it belongs and a "ghost" at the right end where the back link ends. Flow already does this for ports of the open component (`PortCopies.ts`).
- Fixes: removes the back link entirely; every link is forward.
- Cost: the same thing appears twice, which confuses readers for a component with many links; copies need a marker.
- Build: medium (the pattern exists, but only for ports).

**7. Other ELK knobs (tested).**
- `elk.edgeRouting = SPLINES`: bends 12 to 72 on the starter chart. Looks worse for boxes with labels. Skip. Since the app discards ELK routes anyway, routing mode does not matter to the picture.
- `layering.strategy = DF_MODEL_ORDER` or `BF_MODEL_ORDER`: no change on samples, and ELK **refuses** it when `layerConstraint` is used (ELK error `UnsupportedGraphException` on the starter chart). Skip.
- `nodePlacement.strategy = NETWORK_SIMPLEX`: slightly shorter links (2193 to 2055 on the starter) but 72 px taller. Neutral.
- Edge bundling (Holten, "Hierarchical edge bundles", 2006; force-directed bundling): helps dense graphs, hides single links. Flow already merges links into one target handle (`LinkMerger`). Skip.
- Compaction and wrapping (`elk.layered.wrapping.strategy`): wrapping breaks a long row into several rows. This makes links go right to left by design. It conflicts with the goal. Skip.

## 3. Experiment

Engine: `elkjs` 0.12.2 from `dsl/node_modules`, run in Node on scratch copies of the options. Script: `C:\Users\Tyler\.kiro\crew\scratch\2dac58e5\exp.js` (and `exp1.js` for sample `oneBack`). Raw numbers: `results.txt`, `results1.txt` in the same folder. Nothing under `dsl/src` was edited.

Inputs: nodes of 170x110 (components) and 100x30 (ports pinned `FIRST`/`LAST`), 90 px layer gap, 50 px node gap, edge labels as the app sizes them, model order `NODES_AND_EDGES` in every variant. Graphs are built by hand to match the DSL charts:
- `starter`: the "DSL app" level of the starter text (5 components, 2 ports, 9 links, 2 back links: `CompileProject -> EditorPane`, `ReadOnlyCanvas -> LayoutScheduler`).
- `oneBack`: Reader, Parser, Binder, Store, Ui, 6 links, one back link `Ui -> Reader` (the chart in the screenshot).
- `twoBack`: `oneBack` plus `Ui -> Binder` "retry" (2 back links).
- `cycle3`: In, A, B, C, Out with `C -> A` closing a 3-node cycle.

Columns: **RTL** = links whose target centre is left of the source centre. **Inv** = pairs of components that sit in the opposite order to their order in the text (0 is best). **Cross** = crossings between ELK's routed links. **Len** = total link length (px, ELK route). **Bends** = bend points. **Size** = width x height (px).

Variants: A today. B `DEPTH_FIRST`. C `MODEL_ORDER`. D `GREEDY_MODEL_ORDER`. E `DFS_NODE_ORDER`. F `BFS_NODE_ORDER`. G `SCC_CONNECTIVITY`. H = E + `feedbackEdges=true`. I = E + `layering.strategy=DF_MODEL_ORDER`. J = E + `nodePlacement.strategy=NETWORK_SIMPLEX`. K = own DFS pre-reverse, default ELK options. L = E + `edgeRouting=SPLINES`.

| Sample | Variant | RTL | Inv | Cross | Len | Bends | Size |
| --- | --- | --- | --- | --- | --- | --- | --- |
| starter | A today | 2 | 4 | 0 | 3698 | 14 | 1234x320 |
| starter | B | 2 | 0 | 0 | 2193 | 12 | 1386x312 |
| starter | C | 2 | 0 | 0 | 2193 | 12 | 1386x312 |
| starter | D | 2 | 4 | 0 | 3790 | 12 | 1234x325 |
| starter | E | 2 | 0 | 0 | 2193 | 12 | 1386x312 |
| starter | F | 2 | 0 | 0 | 2193 | 12 | 1386x312 |
| starter | G | 2 | 0 | 0 | 2193 | 12 | 1386x312 |
| starter | H | 2 | 0 | 0 | 3401 | 16 | 1396x332 |
| starter | I | error | | | | | ELK refuses with layer constraints |
| starter | J | 2 | 0 | 0 | 2055 | 12 | 1386x384 |
| starter | K | 2 | 0 | 0 | 2193 | 12 | 1386x312 |
| starter | L | 2 | 0 | 0 | 2132 | 72 | 1386x348 |
| oneBack | A today | 1 | 6 | 0 | 2588 | 8 | 1504x232 |
| oneBack | B, C, E, F, G, K | 1 | 0 | 0 | 2406 | 8 | 1414x250 |
| oneBack | D | 1 | 6 | 0 | 2588 | 8 | 1504x232 |
| oneBack | H | 1 | 0 | 0 | 2850 | 8 | 1434x250 |
| oneBack | I | 1 | 0 | 0 | 2406 | 8 | 1414x250 |
| oneBack | J | 1 | 0 | 0 | 2388 | 10 | 1414x250 |
| oneBack | L | 1 | 0 | 0 | 2342 | 63 | 1414x288 |
| twoBack | A today | 2 | 0 | 0 | 2905 | 12 | 1414x288 |
| twoBack | B to G, I, K | 2 | 0 | 0 | 2905 | 12 | 1414x288 |
| twoBack | H | 2 | 0 | 0 | 4155 | 12 | 1444x288 |
| twoBack | J | 2 | 0 | 0 | 2809 | 14 | 1414x288 |
| twoBack | L | 2 | 0 | 0 | 2851 | 77 | 1414x318 |
| cycle3 | A to G, I, K | 1 | 0 | 0 | 1207 | 4 | 1274x212 |
| cycle3 | H | 1 | 0 | 0 | 1763 | 4 | 1274x212 |
| cycle3 | J | 1 | 0 | 0 | 1208 | 4 | 1274x212 |
| cycle3 | L | 1 | 0 | 0 | 1207 | 40 | 1274x212 |

What the numbers say:
- **RTL cannot go below the number of independent cycles** (1, 2, 2, 1 here). No ELK option removes it; options only pick which link is reversed and how the nodes line up. Zero right-to-left links needs a different drawing (method 6).
- On `starter` and `oneBack`, today's greedy rule gets order wrong (Inv 4 and 6). Every text-order strategy gets Inv 0, with shorter total length (3698 to 2193, 2588 to 2406).
- `twoBack` and `cycle3` are already fine today. The default only fails on some shapes, which is why it looks random to the user.
- `feedbackEdges` makes links longer without gain. SPLINES multiplies bends.
- No variant has crossings in these samples.

Images (ELK's own routes, not the app's Bezier curves):
- Worst, `oneBack` today: `C:\Users\Tyler\.kiro\crew\scratch\2dac58e5\svg1-oneBack-A.png` (also `svg1-oneBack-A.svg`). Binder, Store, Ui, Reader, Parser; the back link runs over the top of the chart.
- Best, `oneBack` variant E: `C:\Users\Tyler\.kiro\crew\scratch\2dac58e5\svg1-oneBack-E.png`. Reader, Parser, Binder, Store, Ui; the back link runs under the row.
- Starter: `svg-starter-A.png` (today) and `svg-starter-E.png` (E) in the same folder.

Not measured: nested levels (frames inside a component), port copies, and the real Bezier drawing (the app's handles). The experiment graphs have no frames and no copies.

## 4. Recommendation

Step 1 (do now): in `dsl/src/layout/ElkLayoutEngine.ts`, add to `ROOT_OPTIONS`:

```ts
'elk.layered.cycleBreaking.strategy': 'DFS_NODE_ORDER',
```

Keep `considerModelOrder.strategy = NODES_AND_EDGES` (the `*_NODE_ORDER` strategies read model order). `MODEL_ORDER` gave the same result in all samples; prefer `DFS_NODE_ORDER` because it starts from the sources, so a chart whose text begins in the middle of the flow is still read left to right. Do not use `DF_MODEL_ORDER` layering (rejected with layer constraints) and do not turn on `feedbackEdges`.

Step 2 (then): make the back link read as a return.

Built: 2026-12-29 in the commit "DSL: loop port back links under the row and colour every back link" (methods 3 and 4: `--backlink` colour on every back link, and a laned rounded path under the row for port-to-port back links; side-handle back links keep the stepped loop).

- In `sidesFor` and `LinkEdge.tsx`, route a link whose target is left of the source along the bottom (rounded orthogonal path, one lane per back link), also for named-port links.
- Give it a distinct colour (not the dashed style, which means "no port").

Risks:
- **Nested levels:** a frame is laid out by ELK as a child with its own options. Check that the option reaches frames; `ElkLayoutEngine` copies spacing options by hand because ELK does not pass them down. The cycle option applies to "parents", so a frame may need the same line in `toElk`. Test a chart with a frame that contains a back link.
- **Ports:** `FIRST`/`LAST` layer constraints stay. Cycle breaking runs before them, so an in-port that is the target of a back link could still be reversed. Test a link into an `in` port from a later component.
- **Saved text:** nothing in the saved shape or the grammar changes. Positions are not saved. Old text still compiles. Charts will re-flow on load, which is the goal.
- **Stability:** ELK version bumps may change tie-breaks; `layout.test.ts` and `layout.property.test.ts` already pin order for equal input.
- **Layout tests:** existing tests may assert positions; run `npm test` after step 1.

## 5. Next step (build items)

1. Add `elk.layered.cycleBreaking.strategy: DFS_NODE_ORDER` to `ROOT_OPTIONS` and to frames in `toElk`. Add a test in `layout.test.ts` with `Reader, Parser, Binder, Store, Ui` and a back link: assert x increases in text order.
2. Test charts with a back link inside a frame and into an `in` port; fix any scramble.
3. Style back links (colour, marker) in `LinkEdge.tsx` with a class set in `toEdges`.
4. Route back links under the row with one lane per link (rounded orthogonal path), including named-port links; update `sidesFor.test.ts`.
5. Optional: a custom cycle-breaking pass in `LayoutGraphBuilder` (method 2), only if step 1 shows scrambles on real charts.
6. Update `docs/diagrams/` if a layout step is added.
