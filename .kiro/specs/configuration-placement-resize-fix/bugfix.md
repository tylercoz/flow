# Bugfix Requirements Document

## Introduction

A Placement of a non-component Resource can be resized smaller than its own content. This is most visible on a Configuration Placement, which shows a name, an optional type and format line, and up to five key/value rows plus a "+N more" row. The resize handles allow a fixed minimum of 120×48, but the box cannot render smaller than its content. When the user releases the handle, the dragged size is stored as the Placement size, the Diagram is rebuilt, and the box snaps back to its content size. The saved size therefore disagrees with what the user sees, and the resize appears not to stick.

Investigation found that the size is stored, saved, loaded, copied and restored by undo correctly for every Placement and Shape. The defect is in the view's minimum size for non-component Placements, so the same symptom occurs for any non-component Placement whose content is larger than 120×48. Examples are a Resource with a type or format line, or a name that wraps over several lines. Configuration is the worst case because its content is tallest.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a Configuration Placement is resized to a height or width smaller than its rendered content (name, type/format line, key/value rows) THEN the system accepts the drag, stores that smaller size, and then renders the box at its content size, so the box snaps back and does not keep the size the user dragged.

1.2 WHEN a non-component Placement (such as a Resource with a type or format line, or a name that wraps onto several lines) is resized smaller than its rendered content THEN the system stores the smaller size and renders the box at its content size, so the stored size and the visible size differ.

1.3 WHEN a Configuration Placement is resized smaller than its content during the drag THEN the system shows the resize frame at the dragged size while the box overflows that frame at its content size.

1.4 WHEN a Configuration Placement whose stored size is smaller than its content is saved and reloaded, or restored by undo or redo THEN the system renders the box at its content size instead of the stored size, so the reloaded size differs from the size the user last saw being applied.

### Expected Behavior (Correct)

2.1 WHEN a Configuration Placement is resized THEN the system SHALL NOT allow the drag to go below the size needed to show its current content, and SHALL keep the released size as both the stored size and the rendered size.

2.2 WHEN a non-component Placement is resized THEN the system SHALL NOT allow the drag to go below the size needed to show its current content, and SHALL keep the released size as both the stored size and the rendered size.

2.3 WHEN a Configuration Placement is being resized THEN the system SHALL keep the resize frame and the visible box at the same size throughout the drag.

2.4 WHEN a Configuration Placement with a stored size is saved and reloaded, or restored by undo or redo THEN the system SHALL render the box at the stored size, or at its content size only when the content has grown larger since the resize.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a Configuration or other non-component Placement is resized to a size at or above its content size THEN the system SHALL CONTINUE TO store that size and render the box at it.

3.2 WHEN a Component Placement is resized THEN the system SHALL CONTINUE TO enforce a minimum measured from its ports and name, and keep the released size.

3.3 WHEN a Shape (box or diamond) is resized THEN the system SHALL CONTINUE TO store and render the released size.

3.4 WHEN a Placement has never been resized THEN the system SHALL CONTINUE TO size the box to fit its content, with no stored size.

3.5 WHEN a Placement's content grows after it was resized (for example more entries, a longer name, or added ports) THEN the system SHALL CONTINUE TO let the box grow past the stored size.

3.6 WHEN a Placement's size is saved, loaded, copied, pasted, moved into a component, or restored by undo or redo THEN the system SHALL CONTINUE TO carry the stored size and position unchanged.

3.7 WHEN a Resource is a Text Placement THEN the system SHALL CONTINUE TO resize with no visible border and no handles.

3.8 WHEN a resize starts from the top or left edge THEN the system SHALL CONTINUE TO store the moved origin together with the new size.
