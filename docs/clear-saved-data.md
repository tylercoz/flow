# Clearing saved data

Flow keeps the workspace in the browser's `localStorage` under the key `flow.workspace`.

Changes after `schemaVersion` 16 keep older saves readable, and fields missing from an old save load as empty. Saves from `schemaVersion` 15 or lower predate that policy, so the app cannot read them. It shows "Saved data could not be read. Starting empty; changes will not be saved." and does not overwrite the old data.

The current `schemaVersion` is 17 (ports start hidden inside a component). A save with `schemaVersion` 16 still loads, without the port nodes that have no Links. Saves with `schemaVersion` 15 or lower cannot be read, and neither can project files saved with them. Back up the old save if you want to keep it, then clear it.

Run these in the browser devtools console on the app's page.

## Back up the old workspace first (optional)

Copies the saved JSON to the clipboard so you can paste it into a file.

```js
copy(localStorage.getItem('flow.workspace'))
```

## Clear it

Reload the page afterwards. The app then starts with an empty workspace and autosave resumes.

```js
localStorage.removeItem('flow.workspace')
```
