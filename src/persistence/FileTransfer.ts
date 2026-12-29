export type PickedFile = { name: string; text: string }

// Download and upload instead of the File System Access API, so it works in every browser.
export interface FileTransfer {
  download(filename: string, text: string): void
  /** Null when the user cancels the picker. */
  pick(): Promise<PickedFile | null>
}

/** Null when the user cancels the picker. */
export function readTextFile(accept: string): Promise<PickedFile | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.addEventListener('change', () => {
      const file = input.files?.[0]
      if (!file) return resolve(null)
      file.text().then((text) => resolve({ name: file.name, text }), reject)
    })
    // Fires when the picker is dismissed, so the caller's promise does not hang.
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })
}
const REVOKE_DELAY_MS = 10_000
export function downloadText(filename: string, text: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  // The browser reads the URL after click() returns, and Safari and Firefox can drop the download if it is already revoked.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}
export class BrowserFileTransfer implements FileTransfer {
  download(filename: string, text: string): void {
    downloadText(filename, text)
  }
  pick(): Promise<PickedFile | null> {
    return readTextFile('.json,application/json')
  }
}
