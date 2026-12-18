# Clearing saved data

Flow keeps its data in the browser's `localStorage` under two keys:

| Key | Holds |
| --- | --- |
| `flow.workspace` | The saved workspace (autosaved). |
| `flow.clipboard` | The copy/paste clipboard. The app removes it itself if it is unreadable. |

The current `schemaVersion` is 18. Saves with `schemaVersion` 17 and 16 still load and are migrated on load, so you do not need to clear them. A 16 save loads without the port nodes that have no Links.

Version 18 changed the saved shape: `typeId` on ports and entries became the list `typeIds` (the migration converts it), and new optional fields were added. Fields missing from an older save load as empty.

Saves with `schemaVersion` 15 or lower predate this policy and cannot be read, and neither can project files saved with them. The app shows "Saved data could not be read. Starting empty; changes will not be saved." and does not overwrite the old data. Back up the old save if you want to keep it, then clear it.

Run these in the browser devtools console on the app's page. Reload the page afterwards.

## Workspace

Back up (optional). Copies the saved JSON to the clipboard so you can paste it into a file:

```js
copy(localStorage.getItem('flow.workspace'))
```

Clear. The app then starts with an empty workspace and autosave resumes:

```js
localStorage.removeItem('flow.workspace')
```

## Clipboard

Back up (optional):

```js
copy(localStorage.getItem('flow.clipboard'))
```

Clear:

```js
localStorage.removeItem('flow.clipboard')
```
