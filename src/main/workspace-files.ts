// The files an answer points to: pictures that the page shows in the conversation, and files a
// link in it opens. Only what lies in the folder of the conversation is ever read or opened,
// like everything the tools do. The one other file that is opened is one the person put with a
// message of their own, pressed in the conversation (`openAttached`): they chose it themselves.
// Nothing in this file depends on Electron.

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { lineOf, writtenAddress } from '../shared/links.ts'
import type { FileProblem, ImagePreview, OpenOutcome } from '../shared/types.ts'
import { textOf } from './attachments.ts'
import { LOOKED_AT_BYTES, notTextKind } from './not-text.ts'
import { hostOf } from './real-path.ts'
import { strays } from './shell-path.ts'
import { OutsideWorkspace, StrayedWorkspace, wholePath } from './tools.ts'

/** The kinds of picture the page can draw, with the type each is handed over as. */
const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  avif: 'image/avif'
}

/** A picture goes to the page whole, in one message: beyond this size it is opened outside the app instead. */
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024

/**
 * Kinds of file that the program the system opens them with shows or plays. Every other kind is
 * pointed out in its folder and not opened: a link in an answer that says "open the report" may
 * lead to a script, and opening that would run it. Nothing that is a shortcut to something else.
 * Office documents and RTF are pointed out too: the files of a cloned repository or an unpacked
 * folder carry no mark of the web, so Office opens them outside its Protected View, and these
 * formats have long been a way in for attacks. So are web pages and SVG pictures, which run
 * scripts in the browser; the page shows an SVG picture itself, without running anything.
 */
const SHOWN_WHEN_OPENED = new Set([
  ...['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif', 'tif', 'tiff', 'heic'],
  ...['pdf', 'txt', 'md', 'markdown', 'log', 'csv', 'tsv', 'json', 'xml', 'yaml', 'yml', 'toml', 'ini'],
  ...['mp3', 'wav', 'ogg', 'flac', 'm4a', 'mp4', 'webm', 'mov', 'mkv', 'avi']
])

const extension = (file: string): string => path.extname(file).slice(1).toLowerCase()

/** The paths an address in an answer may stand for, the likeliest first. */
export function pathsNamed(address: string): string[] {
  const written = writtenAddress(address)
  // "report.html#summary" names report.html, unless a file is really called that.
  const forms = [written, written.split('#')[0], written.split(/[?#]/)[0], address]
  const asPath = (form: string): string => {
    if (!/^file:/i.test(form)) return form
    try {
      return fileURLToPath(form)
    } catch {
      return ''
    }
  }
  return [...new Set(forms.map(asPath).filter(Boolean))]
}

export interface NamedFile {
  /** Where the file really is, seen from the workspace as it was opened: what is read or opened. No name below the workspace is a short one (`wholePath`). */
  full: string
  /**
   * The same place as the system itself writes it. What a press on a link to the file does hangs on
   * this alone (`howToOpen`): a link called `report.txt` can lead to a script, and a short name that
   * ends with `.TXT` can stand for one that ends with more than these three letters.
   */
  real: string
  /** What the address calls it. */
  name: string
  directory: boolean
  size: number
}

/**
 * The file or folder in the workspace that an address in an answer names: `outside` when none of
 * the paths it may stand for lies in the workspace, `missing` when none of those that do is there,
 * `moved` when the workspace itself leads somewhere else than to `place` (`HeldFolder`).
 */
export async function findNamed(workspace: string, address: string, place: string = workspace): Promise<NamedFile | FileProblem> {
  // Without a folder of its own a path would be read against wherever the app happens to run.
  if (!workspace || !path.isAbsolute(workspace)) return 'outside'
  let inside = false
  for (const candidate of pathsNamed(address)) {
    let found: { full: string; real: string }
    try {
      // Followed through links as well: a link in the workspace may lead anywhere.
      found = await wholePath(workspace, candidate, place)
    } catch (err) {
      if (err instanceof StrayedWorkspace) return 'moved'
      // Whatever else goes wrong leaves a file that is missing: the folder itself is gone, or there
      // is a colon in the name, as in `src/index.ts:42`, which is how answers often name a line.
      if (!(err instanceof OutsideWorkspace)) inside = true
      continue
    }
    inside = true
    const stat = await fs.stat(found.full).catch(() => null)
    if (stat) return { ...found, name: path.basename(path.resolve(workspace, candidate)), directory: stat.isDirectory(), size: stat.size }
  }
  return inside ? 'missing' : 'outside'
}

/** A picture in the workspace as an address the page can draw, or why there is none to show. `place` is as for `findNamed`. */
export async function readImage(workspace: string, address: string, place: string = workspace): Promise<ImagePreview> {
  const found = await findNamed(workspace, address, place)
  if (typeof found === 'string') return { ok: false, reason: found }
  // Told from its own name for a link as well: a picture is only read and drawn.
  const type = found.directory ? undefined : IMAGE_TYPES[extension(found.name)]
  if (!type) return { ok: false, reason: 'not-image' }
  if (found.size > MAX_IMAGE_BYTES) return { ok: false, reason: 'too-large' }
  const data = await fs.readFile(found.full)
  return { ok: true, url: `data:${type};base64,${data.toString('base64')}` }
}

/**
 * What a press on a link to a file does: `open` it with the program the system has for it, or
 * `reveal` it in its folder and leave the opening to the person. A folder is opened, unless its
 * name has an extension: on a Mac such a folder may be an application. Told from where the file
 * really is, which is also what is opened.
 */
export function howToOpen(file: Pick<NamedFile, 'real' | 'directory'>): 'open' | 'reveal' {
  const kind = extension(file.real)
  if (file.directory) return kind ? 'reveal' : 'open'
  return SHOWN_WHEN_OPENED.has(kind) ? 'open' : 'reveal'
}

/** What hands a path to the system, as Electron's `shell` does. */
export interface Shell {
  /** Resolves with what went wrong, and with nothing where the system opened it. */
  openPath(full: string): Promise<string>
  showItemInFolder(full: string): void
}

/** The most of a file that the app's own window shows at a line (D11). A larger one is opened as any other file. */
export const MAX_SHOWN_BYTES = 2 * 1024 * 1024

/**
 * The words of a file that a link names at a line of it, to be shown in the app's own window (D11),
 * or null where that is not done: a file too large, or one that is no text (not-text.ts, and the
 * way an attached file is told to be one, `textOf`). Read from where the file was looked at and
 * nowhere else. Showing it runs nothing.
 */
async function textToShow(found: NamedFile): Promise<string | null> {
  if (found.directory || found.size > MAX_SHOWN_BYTES) return null
  const bytes = await fs.readFile(found.full).catch(() => null)
  if (!bytes || bytes.byteLength > MAX_SHOWN_BYTES || notTextKind(bytes.subarray(0, LOOKED_AT_BYTES))) return null
  return textOf(bytes)
}

/**
 * Does what a press on a link to a file does (`howToOpen`), and on a picture. Nothing is done where
 * the system would go to something else by the path (`strays`): that was not looked at here, and
 * can be a program, or lie on another computer. `place` is as for `findNamed`.
 *
 * A link that names a line at its end (`lineOf`, D11) has it taken off before the file is looked
 * for, and is checked as any other. A text file is then shown in the app's own window at that line
 * (`shown`); any other is opened or pointed out as it would be without the line, which is handed to
 * nothing outside the app.
 */
export async function openNamed(shell: Shell, workspace: string, address: string, place: string = workspace): Promise<OpenOutcome> {
  const at = lineOf(address)
  const found = await findNamed(workspace, at ? at.address : address, place)
  if (typeof found === 'string') return { ok: false, reason: found }
  const stray = await strays(found)
  if (stray) return { ok: false, ...stray }
  if (at) {
    const text = await textToShow(found)
    if (text !== null) return { ok: true, how: 'shown', name: path.basename(found.real), text, line: at.line }
  }
  if (howToOpen(found) === 'reveal') {
    shell.showItemInFolder(found.full)
    return { ok: true, how: 'revealed' }
  }
  const error = await shell.openPath(found.full)
  return error ? { ok: false, reason: 'failed', detail: error } : { ok: true, how: 'opened' }
}

/**
 * Whether the person put the file that lay at `place` with a message of theirs among `messages`:
 * a file whose content did not go with it, or a PDF. Only such a place is opened for a press in the
 * conversation (`openAttached`); the page's word alone opens nothing.
 */
export function attachedIn(messages: readonly { role: string; attachments?: readonly { kind: string; path?: string }[] }[], place: string): boolean {
  return place !== '' && messages.some((message) => message.role === 'user' && (message.attachments ?? []).some((file) => (file.kind === 'file' || file.kind === 'pdf') && file.path === place))
}

/**
 * Does what a press on a file the person put with a message of theirs does, as for a link to a file
 * (`howToOpen`): the program the system has for it opens it where it only shows what is in it, and
 * any other is pointed out in its folder. It may lie anywhere on this computer. What is looked at,
 * and opened, is where it really is, as the system writes it, links followed. Nothing is done where
 * it is no file there any more; where it, or what it leads to, is on another computer (`remote`),
 * which the system would go to; or where the shell would go to something else by its path (`strays`).
 */
export async function openAttached(shell: Shell, place: string): Promise<OpenOutcome> {
  if (!path.isAbsolute(place)) return { ok: false, reason: 'missing' }
  if (hostOf(place) !== null) return { ok: false, reason: 'remote' }
  // The promise form of realpath is the system's own: it writes out short names and follows every link.
  const real = await fs.realpath(place).catch(() => null)
  if (real === null) return { ok: false, reason: 'missing' }
  if (hostOf(real) !== null) return { ok: false, reason: 'remote' }
  const stat = await fs.stat(real).catch(() => null)
  if (!stat?.isFile()) return { ok: false, reason: 'missing' }
  const found = { full: real, real, directory: false }
  const stray = await strays(found)
  if (stray) return { ok: false, ...stray }
  if (howToOpen(found) === 'reveal') {
    shell.showItemInFolder(real)
    return { ok: true, how: 'revealed' }
  }
  const error = await shell.openPath(real)
  return error ? { ok: false, reason: 'failed', detail: error } : { ok: true, how: 'opened' }
}
