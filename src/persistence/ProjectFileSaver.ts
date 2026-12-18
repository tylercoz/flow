import type { FileTransfer } from './FileTransfer'

export type SaveOutcome = 'saved' | 'cancelled'

export interface FileSink {
  /** forcePicker makes a sink that remembers its target ask again (Save As). */
  write(suggestedName: string, text: string, forcePicker: boolean): Promise<SaveOutcome>
  /** Drops any remembered target, so the next write asks again. */
  forget(): void
}

// The subset of the File System Access API this app uses.
export interface WritableHandle {
  createWritable(): Promise<{ write(text: string): Promise<void>; close(): Promise<void> }>
}
export type SaveFilePicker = (options: {
  suggestedName: string
  types: { description: string; accept: Record<string, string[]> }[]
}) => Promise<WritableHandle>

export class PickerFileSink implements FileSink {
  private handle: WritableHandle | null = null
  private readonly pickFile: SaveFilePicker

  constructor(pickFile: SaveFilePicker) {
    this.pickFile = pickFile
  }

  async write(suggestedName: string, text: string, forcePicker: boolean): Promise<SaveOutcome> {
    let handle = forcePicker ? null : this.handle
    if (!handle) {
      try {
        handle = await this.pickFile({
          suggestedName,
          types: [{ description: 'Flow project', accept: { 'application/json': ['.json'] } }],
        })
      } catch (e) {
        // Dismissing the picker is a choice, not a failure.
        if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
        throw e
      }
    }
    const writable = await handle.createWritable()
    await writable.write(text)
    await writable.close()
    // Kept only after a successful write, so a failed pick or write does not pin a bad target.
    this.handle = handle
    return 'saved'
  }

  forget(): void {
    this.handle = null
  }
}

// Browsers cannot report a finished download, so it counts as saved once it starts.
export class DownloadFileSink implements FileSink {
  private readonly files: FileTransfer

  constructor(files: FileTransfer) {
    this.files = files
  }

  write(suggestedName: string, text: string): Promise<SaveOutcome> {
    this.files.download(suggestedName, text)
    return Promise.resolve('saved')
  }

  forget(): void {}
}

export class ProjectFileSaver {
  private readonly picker: FileSink
  private readonly download: FileSink
  private readonly pickerSupported: () => boolean

  constructor(picker: FileSink, download: FileSink, pickerSupported: () => boolean) {
    this.picker = picker
    this.download = download
    this.pickerSupported = pickerSupported
  }

  save(suggestedName: string, text: string, saveAs: boolean): Promise<SaveOutcome> {
    return (this.pickerSupported() ? this.picker : this.download).write(suggestedName, text, saveAs)
  }

  forget(): void {
    this.picker.forget()
  }
}

export function browserFileSaver(files: FileTransfer): ProjectFileSaver {
  const w = window as unknown as { showSaveFilePicker?: SaveFilePicker }
  return new ProjectFileSaver(
    new PickerFileSink((options) => w.showSaveFilePicker!(options)),
    new DownloadFileSink(files),
    () => typeof w.showSaveFilePicker === 'function',
  )
}
