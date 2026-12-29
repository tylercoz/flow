export type PickedFile = { name: string; text: string }
// Download and upload instead of the File System Access API, so it works in every browser.
export interface TextFiles {
  download(fileName: string, text: string): void
  /** Empty when the user cancels the picker. */
  pick(): Promise<PickedFile[]>
}
const REVOKE_DELAY_MS = 10_000
export class BrowserTextFiles implements TextFiles {
  // Project file names already exclude what a file system rejects.
  download(fileName: string, text: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    link.click()
    // The browser reads the URL after click() returns, and Safari and Firefox can drop the download if it is already revoked.
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
  }
  pick(): Promise<PickedFile[]> {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.multiple = true
      input.accept = '.flow,.txt,text/plain'
      input.addEventListener('change', () => {
        const files = [...(input.files ?? [])]
        Promise.all(files.map(async (file) => ({ name: file.name, text: await file.text() }))).then(resolve, reject)
      })
      // Fires when the picker is dismissed, so the caller's promise does not hang.
      input.addEventListener('cancel', () => resolve([]))
      input.click()
    })
  }
}
