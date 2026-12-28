import { DomainError } from './DomainError'
// Shared by every object of one Workspace. Each mutator checks it before changing anything, so a locked
// Workspace cannot be changed from any caller, not only from the controls a view chooses to show.
export class EditLock {
  private _locked = false
  get locked(): boolean {
    return this._locked
  }
  setLocked(locked: boolean): void {
    this._locked = locked
  }
  assertEditable(): void {
    if (this._locked) throw new DomainError('READ_ONLY', 'This view is read-only. Switch to the Edit view to make changes.')
  }
}
