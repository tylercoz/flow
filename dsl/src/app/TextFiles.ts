export type PickedFile = { name: string; text: string }
// Download and upload instead of the File System Access API, so it works in every browser.
export interface TextFiles {
  download(name: string, text: string): void
  /** Null when the user cancels the picker. */
  pick(): Promise<PickedFile | null>
}
export class BrowserTextFiles implements TextFiles {
  // The project name makes a file name; characters a file system rejects become dashes.
  download(name: string, text: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'flow'}.flow`
    link.click()
    URL.revokeObjectURL(url)
  }
  pick(): Promise<PickedFile | null> {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.flow,.txt,text/plain'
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
}
