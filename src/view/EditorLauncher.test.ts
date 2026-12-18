import { describe, expect, it, vi } from 'vitest'
import { EditorLauncher } from './EditorLauncher'
describe('EditorLauncher', () => {
  it('starts closed', () => {
    expect(new EditorLauncher().current).toBeNull()
  })
  it('opens a definition and entries editor and notifies', () => {
    const launcher = new EditorLauncher()
    const listener = vi.fn()
    launcher.subscribe(listener)
    launcher.openDefinition('a')
    expect(launcher.current).toEqual({ kind: 'definition', resourceId: 'a' })
    launcher.openEntries('b')
    expect(launcher.current).toEqual({ kind: 'entries', resourceId: 'b' })
    expect(listener).toHaveBeenCalledTimes(2)
  })
  it('opens a members editor', () => {
    const launcher = new EditorLauncher()
    launcher.openMembers('d')
    expect(launcher.current).toEqual({ kind: 'members', resourceId: 'd' })
  })
  it('close clears the editor and is silent when already closed', () => {
    const launcher = new EditorLauncher()
    const listener = vi.fn()
    launcher.openDefinition('a')
    launcher.subscribe(listener)
    launcher.close()
    launcher.close()
    expect(launcher.current).toBeNull()
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
