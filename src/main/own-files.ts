// Which of the app's own files cannot be read for now, and which were broken: told by whoever reads
// each of them (json-file.ts), and told to the page (shared/own-files.ts).
// Nothing in this file depends on Electron.

import type { BrokenFile, OwnFile, OwnFilesState } from '../shared/own-files.ts'

export class OwnFiles {
  private readonly changed: (state: OwnFilesState) => void
  private readonly unsaved = new Map<string, string>()
  private readonly unread = new Set<OwnFile>()
  private readonly broken: BrokenFile[] = []
  private sessions: OwnFilesState['sessions'] = 0

  /** `changed` is called with how it stands whenever that has changed. */
  constructor(changed: (state: OwnFilesState) => void) {
    this.changed = changed
  }

  state(): OwnFilesState {
    return {
      unread: [...this.unread], sessions: this.sessions, broken: [...this.broken],
      ...(this.unsaved.size ? { unsaved: [...this.unsaved].map(([id, title]) => ({ id, title })) } : {})
    }
  }

  /** Checkpoints settle in the store's per-conversation queue. Clear only this conversation after a successful write. */
  async checkpoint(id: string, title: string, written: Promise<void>): Promise<void> {
    try {
      await written
    } catch (err) {
      if (this.unsaved.get(id) !== title) {
        this.unsaved.set(id, title)
        this.changed(this.state())
      }
      throw err
    }
    this.clearCheckpoint(id)
  }

  clearCheckpoint(id: string): void {
    if (this.unsaved.delete(id)) this.changed(this.state())
  }

  /** Says of a file that it cannot be read for now, or that it could be after all. */
  setUnread(file: OwnFile, on: boolean): void {
    if (this.unread.has(file) === on) return
    if (on) this.unread.add(file)
    else this.unread.delete(file)
    this.changed(this.state())
  }

  /** What is told of a file that was found broken, and with which it can be told (`KeptFileOptions`). */
  of(file: BrokenFile['file']): { unread(on: boolean): void; broken(kept: string, restored?: boolean): void } {
    return {
      unread: (on) => this.setUnread(file, on),
      broken: (kept, restored) => {
        // Told again each time it is tried to put the file right.
        if (this.keeps(kept)) return
        this.broken.push({ file, kept, ...(restored ? { restored: true as const } : {}) })
        this.changed(this.state())
      }
    }
  }

  /** How many conversations cannot be read for the list. */
  missing(sessions: OwnFilesState['sessions']): void {
    if (sessions === this.sessions) return
    this.sessions = sessions
    this.changed(this.state())
  }

  /** Whether something of a broken file was kept there. */
  keeps(kept: unknown): kept is string {
    return this.broken.some((one) => one.kept === kept)
  }
}

/** What the main process's IPC needs of `ipcMain`. */
interface Handles {
  handle(channel: string, listener: (event: unknown, ...args: any[]) => unknown): void
}

/** The page's way to it (`OwnFilesApi`). `show` points a file out in its folder. Only what is kept of a broken file can be pointed out. */
export function registerOwnFilesIpc(ipc: Handles, own: OwnFiles, deps: { show(file: string): void; openFolder(): Promise<void> }): void {
  ipc.handle('own:state', () => own.state())
  ipc.handle('own:show', (_e, kept: unknown) => {
    if (own.keeps(kept)) deps.show(kept)
  })
  ipc.handle('own:folder', () => deps.openFolder())
}
