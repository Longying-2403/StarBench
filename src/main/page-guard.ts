// What the window lets its page do besides showing the app: go to another address, and have what
// a browser asks permission for. The page is the app's own, and what it shows of a model's answers
// it draws itself (links open in the real browser, pictures are fetched only when asked for), so
// both rules can be narrow. Whatever the page may do matters: it holds the whole of the app's
// interface to the main process, saving the MCP servers to start among it.
// Nothing in this file depends on Electron.

/**
 * Whether the window may go to `target`. The page never goes anywhere by itself. While developing
 * it reloads from the development server, on that server's address and no other. Once packaged,
 * the page is a file, and to a file every other file, every `data:` address and every address of
 * the app's own schemes has the same origin as itself ("null"): no origin can be let through
 * there, so nothing is.
 */
export function mayNavigate(target: string, devPageUrl: string | undefined): boolean {
  if (!devPageUrl) return false
  try {
    const dev = new URL(devPageUrl)
    return (dev.protocol === 'http:' || dev.protocol === 'https:') && new URL(target).origin === dev.origin
  } catch {
    return false
  }
}

/**
 * Whether a frame of the window may go to `target`: asked where a navigation is about to start in
 * any frame, and where a server sends one on to another address. The top frame as `mayNavigate`
 * says. A frame inside the page goes nowhere: it shows what the page itself wrote into it
 * (`about:srcdoc`), and is `about:blank` until that is there.
 */
export function mayFrameNavigate(target: string, top: boolean, devPageUrl: string | undefined): boolean {
  if (top) return mayNavigate(target, devPageUrl)
  return target === 'about:srcdoc' || target === 'about:blank'
}

/** What is looked at of a message that arrived from a page: the contents it came from, and the frame in them. */
export interface PageMessage {
  sender: unknown
  /** Null where the frame has gone elsewhere or is gone since. `url`: the address of what the frame shows. */
  senderFrame: { parent: unknown; url?: unknown } | null | undefined
}

/** The window's contents, as far as they are looked at here. */
export interface PageContents {
  isDestroyed(): boolean
}

/** Which page the app loaded into which contents (`pageLoads`). Kept with the contents, and gone with them. */
const loaded = new WeakMap<object, string>()

/**
 * Notes which page the app itself loads into a window's contents: the file of the page once
 * packaged, the address of the development server while developing. Told by whoever makes the
 * window, right where the page is loaded. A message counts as the page's own only where the
 * frame it came from shows that page (`isFromPage`).
 */
export function pageLoads(contents: PageContents, address: string): void {
  loaded.set(contents, address)
}

/**
 * The place of an address as far as it says which page it is: how it is reached, at which host,
 * and the path. What follows a "?" or a "#" is the page's own business. The path is compared as
 * it reads once its escapes are undone, so that two ways of writing one path are one place: the
 * browser and Node do not escape the same characters. A "%" that begins no escape stays as it
 * is: in the name of a folder the browser leaves it, and Node writes its escape. The letter of a
 * drive is made a capital, which the browser does and Node does not. Null where it is no address.
 */
function placeOf(address: unknown): string | null {
  if (typeof address !== 'string') return null
  let url: URL
  try {
    url = new URL(address)
  } catch {
    return null
  }
  let path = url.pathname.replace(/(?:%[0-9A-Fa-f]{2})+/g, (escapes) => {
    try {
      return decodeURIComponent(escapes)
    } catch {
      // Escapes that are no text: compared as they stand.
      return escapes
    }
  })
  if (url.protocol === 'file:') path = path.replace(/^\/[a-z]:/, (drive) => drive.toUpperCase())
  return `${url.protocol}//${url.host}${path}`
}

/** Whether a frame at `address` shows the page that was loaded from `page`: the same place, whatever follows a "?" or a "#". */
export function isSamePage(address: unknown, page: string): boolean {
  const place = placeOf(address)
  return place !== null && place === placeOf(page)
}

/**
 * Whether a message came from the app's own page: from the top frame of the window's contents,
 * while that frame shows the page the app loaded there (`pageLoads`). Not from a frame inside it
 * (the page shows text of a search service in one), not from any other contents, not where the
 * frame it came from cannot be told any more, and not where the top frame shows anything else,
 * however it came to. What only the person can say, such as the answer to a question about a tool
 * call, is taken from there alone.
 *
 * What this does not tell apart: the interface of a plugin is a module of this very frame
 * (PluginUi.tsx), and it reaches what the page reaches, the answer to a question about a tool
 * call and the switches of a connector among it. A plugin is code the person chose to run, in the
 * page as in the main process, and is trusted as the app's own code is; nothing here keeps a
 * plugin from anything. What is kept out is everything else that can send to the main process: a
 * frame inside the page, other contents, and a page the window was brought to.
 */
export function isFromPage(message: PageMessage, page: PageContents | null | undefined): boolean {
  if (!page || page.isDestroyed()) return false
  if (message.sender !== page) return false
  const frame = message.senderFrame
  if (frame === null || frame === undefined || frame.parent !== null) return false
  const address = loaded.get(page)
  return address !== undefined && isSamePage(frame.url, address)
}

/**
 * A handler that is run for the app's own page alone (`isFromPage`): what is asked from anywhere
 * else is turned down before the handler is reached. For what only the person can say by a press
 * in the window, such as letting a connector write or merge; a plugin's interface, which is part
 * of that page, is not told apart from it (see `isFromPage`). `page` is asked when a message
 * comes: the window can be made anew while the app runs.
 */
export function fromPageAlone<Message extends PageMessage, Args extends unknown[], Result>(
  page: () => PageContents | null | undefined,
  listener: (message: Message, ...args: Args) => Result
): (message: Message, ...args: Args) => Result {
  return (message, ...args) => {
    if (!isFromPage(message, page())) throw new Error('This is taken from the page of the app alone.')
    return listener(message, ...args)
  }
}

/** What the page may have of what a browser asks permission for: writing to the clipboard, for the copy buttons. */
const GRANTED: ReadonlySet<string> = new Set(['clipboard-sanitized-write'])

/** Whether the page may have something a browser asks permission for. Unless told otherwise, Electron grants everything. */
export function mayGrant(permission: string): boolean {
  return GRANTED.has(permission)
}

/** The part of an Electron session that `guardSession` sets. */
export interface PermissionSession {
  setPermissionRequestHandler(handler: (contents: unknown, permission: string, grant: (granted: boolean) => void) => void): void
  setPermissionCheckHandler(handler: (contents: unknown, permission: string) => boolean): void
}

/**
 * Gives a session the answers of `mayGrant`, both where a page asks for a permission and where it
 * only checks whether it has one. Electron grants every request that nobody answers, and says yes
 * to every check that nobody answers: a page could then list the fonts of this computer without
 * asking (E10). Every session of the app gets the same answers, the window's and any other.
 */
export function guardSession(session: PermissionSession): void {
  session.setPermissionRequestHandler((_contents, permission, grant) => grant(mayGrant(permission)))
  session.setPermissionCheckHandler((_contents, permission) => mayGrant(permission))
}
