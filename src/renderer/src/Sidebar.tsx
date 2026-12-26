import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { DragEvent, KeyboardEvent, MouseEvent, PointerEvent, ReactNode, RefObject } from 'react'
import { ABOUT } from '../../shared/about.ts'
import { CATEGORY_NAME_LIMIT, categoriesOf, categoryOf, cleanCategoryName, groupByCategory } from '../../shared/archive-categories.ts'
import { WORKSPACE_NAME_LIMIT, cleanWorkspaceName, folderKey, folderName, groupByWorkspace, workspaceName } from '../../shared/folders.ts'
import type { WorkspaceGroup } from '../../shared/folders.ts'
import { NOT_LISTED } from '../../shared/own-files.ts'
import { SHORTCUTS, keysLabel } from '../../shared/shortcuts.ts'
import { SESSION_ICONS } from '../../shared/types.ts'
import type { ListedWorkspace, SessionHit, SessionIcon, SessionSummary } from '../../shared/types.ts'
import { DEFAULT_UI_LANGUAGE } from '../../shared/ui-language.ts'
import type { UiLanguage } from '../../shared/ui-language.ts'
import { ui } from '../../shared/ui-text.ts'
import { whenExact, whenText } from '../../shared/when.ts'
import { projectFolder } from '../../shared/worktree.ts'
import {
  AppIcon,
  ArchiveIcon,
  BranchIcon,
  CheckIcon,
  ChevronDownIcon,
  CloudDownloadIcon,
  ComposeIcon,
  FoldIcon,
  FolderIcon,
  HandIcon,
  MoreIcon,
  PluginIcon,
  PlusIcon,
  QuillIcon,
  ResetIcon,
  SearchIcon,
  SettingsIcon,
  TagIcon,
  TrashIcon,
  UnfoldIcon
} from './icons.tsx'
import { MemoryNavButton } from './MemoryPage.tsx'
import { NewsDot, newsOn, useNews } from './News.tsx'
import { useOwnFiles } from './OwnFiles.tsx'
import { NoMarkIcon, SessionMark, markLabel } from './SessionIcons.tsx'
import { SETTINGS_TEXT } from './settings-text.ts'
import { errorText, isMac, isWindows, useNow, useOutsidePress, useShortcut } from './util.ts'

const COLLAPSED_KEY = 'collapsedWorkspaces'

function readCollapsed(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
}

const ARCHIVE_FOLDED_KEY = 'foldedArchiveCategories'

/** Which parts of the archived conversations were left folded: the categories by their names, and those that stand in none. */
interface ArchiveFolded {
  names: string[]
  rest: boolean
}

function readArchiveFolded(): ArchiveFolded {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(ARCHIVE_FOLDED_KEY) ?? '{}')
    const kept = typeof stored === 'object' && stored !== null ? (stored as { names?: unknown; rest?: unknown }) : {}
    return { names: Array.isArray(kept.names) ? kept.names.filter((n): n is string => typeof n === 'string') : [], rest: kept.rest === true }
  } catch {
    return { names: [], rest: false }
  }
}

const FOLDED_KEY = 'sidebarFolded'

/** Whether the sidebar was left folded away to its strip. */
function readFolded(): boolean {
  try {
    return localStorage.getItem(FOLDED_KEY) === '1'
  } catch {
    return false
  }
}

const WIDTH_KEY = 'sidebarWidth'
/** The sidebar's width in pixels: what it starts with, and how far its edge can be dragged. */
const WIDTH = { initial: 240, min: 180, max: 480 } as const
/** What the chat beside the sidebar always keeps. The stylesheet's `--sidebar` holds to the same numbers. */
const CHAT_MIN = 420

/** The widest the sidebar can be in the window as it is now. */
const widestNow = (): number => Math.max(WIDTH.min, Math.min(WIDTH.max, window.innerWidth - CHAT_MIN))
const fitWidth = (px: number): number => Math.round(Math.min(widestNow(), Math.max(WIDTH.min, px)))

function readWidth(): number {
  try {
    const stored = Number(localStorage.getItem(WIDTH_KEY))
    return stored >= WIDTH.min && stored <= WIDTH.max ? Math.round(stored) : WIDTH.initial
  } catch {
    return WIDTH.initial
  }
}

/**
 * The sidebar's right edge. Dragging it makes the sidebar wider or narrower, a double click puts
 * the usual width back, and the arrow keys move it without a mouse. The width is remembered.
 */
function Resizer() {
  /** The width that was chosen. A small window may show the sidebar narrower; see `--sidebar`. */
  const [width, setWidth] = useState(readWidth)
  /** Where the drag under way started: the pointer's place, and the width the sidebar had. */
  const drag = useRef<{ x: number; width: number; moved: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)

  // The stylesheet lays the window out from this number. Set before the first paint, so the
  // sidebar does not start at the usual width and jump.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--sidebar-width', `${width}px`)
  }, [width])

  const keep = (px: number): void => {
    const next = fitWidth(px)
    setWidth(next)
    try {
      localStorage.setItem(WIDTH_KEY, String(next))
    } catch {
      // Remembering the width is a convenience; the sidebar works without it.
    }
  }

  /** The width the sidebar has on screen, which is where a change starts from. */
  const shown = (handle: HTMLElement): number => handle.parentElement?.getBoundingClientRect().width ?? width

  const onPointerDown = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    // Keeps the press from selecting text.
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, width: shown(e.currentTarget), moved: false }
    setDragging(true)
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>): void => {
    const from = drag.current
    if (!from || (!from.moved && e.clientX === from.x)) return
    from.moved = true
    setWidth(fitWidth(from.width + e.clientX - from.x))
  }

  const finish = (e: PointerEvent<HTMLDivElement>, commit: boolean): void => {
    const from = drag.current
    if (!from) return
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    drag.current = null
    setDragging(false)
    // A press without a drag changes nothing: it may be the first half of a double click.
    if (commit && from.moved) keep(from.width + e.clientX - from.x)
    else setWidth(readWidth())
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const steps: Record<string, number> = { ArrowLeft: -16, ArrowRight: 16 }
    let next: number
    if (e.key in steps) next = shown(e.currentTarget) + steps[e.key]
    else if (e.key === 'Home') next = WIDTH.min
    else if (e.key === 'End') next = WIDTH.max
    else if (e.key === 'Enter') next = WIDTH.initial
    else return
    e.preventDefault()
    keep(next)
  }

  return (
    <div
      className="sidebar-resizer"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={ui('侧边栏宽度')}
      aria-valuemin={WIDTH.min}
      aria-valuemax={WIDTH.max}
      aria-valuenow={width}
      data-tip={ui('拖动调整侧边栏宽度，双击恢复默认')}
      data-dragging={dragging ? '' : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finish(e, true)}
      onPointerCancel={(e) => finish(e, false)}
      onDoubleClick={() => keep(WIDTH.initial)}
      onKeyDown={onKeyDown}
    />
  )
}

interface Actions {
  onOpen: (id: string) => void
  onRename: (id: string, title: string) => Promise<void>
  /** Archived with a `category`, it stands in that one among the archived (shared/archive-categories.ts); with none, in no category. */
  onArchive: (id: string, archived: boolean, category?: string | null) => Promise<void>
  /** Null takes the mark away. */
  onIcon: (id: string, icon: SessionIcon | null) => Promise<void>
  onDelete: (id: string) => Promise<void>
  /** Moves a session into the workspace of `folder`: it goes on there, in that folder. */
  onMove: (id: string, folder: string) => Promise<void>
}

/** What a session's row carries while it is dragged to another workspace: its id, under a type of the app's own, which nothing else takes. */
const SESSION_DRAG = 'application/x-starbench-session'

/** What can be done to a workspace as a whole. The folder itself is never touched. */
interface WorkspaceActions {
  /** An empty name gives the workspace back the name of its folder. */
  onRenameWorkspace: (folder: string, name: string) => Promise<void>
  /** Archives the sessions the list shows under the workspace. */
  onArchiveWorkspace: (folder: string) => Promise<void>
  /** Deletes `sessions`, which are the ones the person was shown and said yes to, and takes the workspace out of the list. */
  onRemoveWorkspace: (folder: string, sessions: string[]) => Promise<void>
}

/**
 * The size the session menu takes on screen, for keeping it inside the window. `.menu.session-menu`
 * has the width. Its list of workspaces for 移到… is held to as much (`.move-list`), and so is its
 * list of categories with the entry for a new one under it (`.file-list`).
 */
const MENU = { width: 188, height: 272 }
/** The menu of a workspace is as wide, and has its three entries without the marks above them. */
const GROUP_MENU = { width: MENU.width, height: 108 }
/** That of a category of the archived conversations has two. */
const CATEGORY_MENU = { width: MENU.width, height: 76 }
/** How many marks the menu shows in a row; `.icon-grid` has as many columns. */
const MARK_COLUMNS = 6

/**
 * The menu of a row of the list: of a session, or of a workspace. It opens under the row's button
 * for more, or where the row was right-clicked, in window coordinates, so that the scrolling list
 * cannot cut it off. A press elsewhere closes it, and so does the list scrolling. Both menus end
 * in an entry that deletes and takes a second press: `confirming` says that the first was made.
 */
function useRowMenu(rowRef: RefObject<HTMLElement | null>, moreRef: RefObject<HTMLElement | null>, size: { width: number; height: number }) {
  /** Where the menu is shown, in window coordinates; null while it is closed. */
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number } | null>(null)
  const [confirming, setConfirming] = useState(false)

  const close = (refocus: boolean): void => {
    setPlace(null)
    setConfirming(false)
    if (refocus) moreRef.current?.focus()
  }
  useOutsidePress(place !== null, rowRef, () => close(false))

  // The menu is placed in window coordinates, so it would stay behind if the list scrolled. A list
  // inside the menu itself (the workspaces of 移到…, the categories of 归档到…) scrolls without that.
  useEffect(() => {
    if (!place) return
    const onScroll = (e: Event): void => {
      if (e.target instanceof Element && e.target.closest('.menu') && rowRef.current?.contains(e.target)) return
      close(false)
    }
    window.addEventListener('scroll', onScroll, true)
    return () => window.removeEventListener('scroll', onScroll, true)
  })

  useEffect(() => {
    if (place) rowRef.current?.querySelector<HTMLElement>('.menu-item')?.focus({ preventScroll: true })
  }, [place, rowRef])

  /** Opens the menu at a point, turned upwards when it would run off the bottom of the window. */
  const openAt = (x: number, top: number, bottomOfAnchor: number): void => {
    const left = Math.max(8, Math.min(x, window.innerWidth - size.width - 8))
    const roomBelow = window.innerHeight - bottomOfAnchor
    setConfirming(false)
    setPlace(roomBelow >= size.height + 12 ? { left, top: bottomOfAnchor + 4 } : { left, bottom: window.innerHeight - top + 4 })
  }

  /** The button for more opens the menu under itself, and closes the open one. */
  const toggle = (): void => {
    if (place) return close(false)
    const rect = moreRef.current?.getBoundingClientRect()
    if (rect) openAt(rect.left, rect.top, rect.bottom)
  }

  /** A right-click on the row opens the menu where the pointer is. */
  const openAtPointer = (e: MouseEvent): void => {
    e.preventDefault()
    openAt(e.clientX, e.clientY, e.clientY)
  }

  /** Escape closes the menu. The arrows move through its entries and, where it has marks, through those as in a grid. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      return close(true)
    }
    const marks = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('.icon-choice'))
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('.menu-item'))
    const focused = document.activeElement as HTMLElement
    const atMark = marks.indexOf(focused)
    const atItem = items.indexOf(focused)
    let target: HTMLElement | undefined
    if (atMark >= 0) {
      // Among the marks the arrows move as in a grid; above its first row and below its last are the entries.
      if (e.key === 'ArrowRight') target = marks[Math.min(marks.length - 1, atMark + 1)]
      else if (e.key === 'ArrowLeft') target = marks[Math.max(0, atMark - 1)]
      else if (e.key === 'ArrowDown') target = marks[atMark + MARK_COLUMNS] ?? items[0]
      else if (e.key === 'ArrowUp') target = marks[atMark - MARK_COLUMNS] ?? items.at(-1)
    } else if (e.key === 'ArrowDown') {
      target = items[atItem + 1] ?? marks[0]
    } else if (e.key === 'ArrowUp') {
      // From the first entry up into the marks: to the one in use.
      target = atItem > 0 ? items[atItem - 1] : marks.find((m) => m.getAttribute('aria-checked') === 'true')
    }
    if (!target) return
    e.preventDefault()
    target.focus()
  }

  return { place, confirming, setConfirming, close, toggle, openAtPointer, onKeyDown }
}

/** A piece of a message that a search found, with the words that were looked for set off in it. */
function Snippet({ text, marks }: NonNullable<SessionHit['snippet']>) {
  const parts: ReactNode[] = []
  let at = 0
  for (const [from, to] of marks) {
    if (from < at) continue
    if (from > at) parts.push(text.slice(at, from))
    parts.push(<mark key={from}>{text.slice(from, to)}</mark>)
    at = to
  }
  if (at < text.length) parts.push(text.slice(at))
  return <span className="session-snippet">{parts}</span>
}

/** One session in the list: its mark and its name, and a menu to mark, rename, archive or delete it. */
function SessionRow({
  session,
  active,
  working,
  waiting,
  unseen,
  markSlot,
  snippet,
  place,
  now,
  targets,
  categories,
  movable,
  dragging,
  onDragFrom,
  onError,
  onOpen,
  onRename,
  onArchive,
  onIcon,
  onDelete,
  onMove
}: Actions & {
  session: SessionSummary
  active: boolean
  /** A turn of this session is under way: a ring turns at the left of its row. */
  working: boolean
  /** That turn waits for the person to allow or refuse a tool call: a hand stands in the place of the ring. */
  waiting: boolean
  /** A turn of it ended while another conversation was on show, and it has not been looked at since: a dot stands where the ring was. */
  unseen: boolean
  /** Room for a mark is kept even without one, because a session around this one has a mark: the names stay in line. */
  markSlot: boolean
  /** Where in the session a search found its words, when that was in a message and not in the name. */
  snippet?: SessionHit['snippet']
  /** The workspace the session ran in, by the name it goes by, for a session that is not listed under it. */
  place?: string
  /** The time as the list has it, from which the row says how long ago the session was gone on with. Absent, the row does not say it (设置 → 外观). */
  now?: number
  /** The other workspaces of the list, which 移到… in its menu offers. */
  targets: readonly WorkspaceGroup[]
  /** The categories of the archived conversations, by name, which 归档到… and 移到分类… in its menu offer. */
  categories: readonly string[]
  /** It may be dragged to another workspace: a row under its workspace, not among the archived ones. */
  movable: boolean
  /** It is the row being dragged. */
  dragging: boolean
  /** Says that the row began to be dragged, or, with null, that the drag is over. */
  onDragFrom: (session: SessionSummary | null) => void
  onError: (message: string) => void
}) {
  /** The new name being typed; null while the row is not being renamed. */
  const [draft, setDraft] = useState<string | null>(null)
  /** The menu shows the workspaces to move the session to (移到…) in the place of its entries. */
  const [moving, setMoving] = useState(false)
  /** The menu shows the categories of the archived conversations (归档到…, 移到分类…) in the place of its entries. */
  const [filing, setFiling] = useState(false)
  /** The name of a new category being typed there; null while none is. */
  const [naming, setNaming] = useState<string | null>(null)
  /** The box for that name was on show a moment ago: left, the keyboard goes back to the entry that opened it. */
  const named = useRef(false)
  const rowRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const menu = useRowMenu(rowRef, moreRef, MENU)
  // A session at work can be opened like any other, and several can be at work at once. What
  // changes it (its name, its mark, archiving, deleting, its workspace) waits until its turn is over.
  const busy = working || waiting
  // A session in a worktree stays with its repository: the worktree's files are the repository's.
  const unmovable = session.worktree
    ? ui('在 worktree 里进行的对话不能移到别的工作区：它的文件属于所在的仓库')
    : targets.length === 0
      ? ui('没有别的工作区。先点“工作区”旁边的 + 添加一个')
      : ''
  const draggable = movable && !busy && !session.worktree && draft === null && menu.place === null

  // The menu opens on its entries each time; the list of workspaces takes the keyboard when it is asked for.
  useEffect(() => {
    if (menu.place) return
    setMoving(false)
    setFiling(false)
    setNaming(null)
    named.current = false
  }, [menu.place])
  useEffect(() => {
    if (moving) rowRef.current?.querySelector<HTMLElement>('.move-list .menu-item')?.focus({ preventScroll: true })
  }, [moving])
  // So does the list of categories; the box for a new name when that is asked for; and, the box left, the entry that opened it.
  const typing = naming !== null
  useEffect(() => {
    if (!filing) return
    const within = (selector: string): HTMLElement | null | undefined => rowRef.current?.querySelector<HTMLElement>(selector)
    const next = typing ? within('.menu-name') : ((named.current ? null : within('.file-list .menu-item')) ?? within('.menu-new'))
    named.current = typing
    next?.focus({ preventScroll: true })
  }, [filing, typing])

  /** The category it stands in among the archived ones, if any. */
  const category = categoryOf(session)
  /** What stands over the categories in the menu, and names that list: where the session goes, or where it is moved among the archived. */
  const filingLabel = session.archived ? ui('移到分类') : ui('归档到分类')
  const startFiling = (): void => {
    setFiling(true)
    // With no category to choose from yet, the first one is named at once.
    setNaming(categories.length === 0 ? '' : null)
  }
  /** Puts the session away into a category, or, with null, among the archived that stand in none. */
  const file = (to: string | null): void => {
    menu.close(false)
    // Where it stands already, nothing is asked for.
    if (session.archived && (to ?? undefined) === category) return
    run(onArchive(session.id, true, to))
  }
  const commitNaming = (): void => {
    const name = cleanCategoryName(naming ?? '')
    if (name) file(name)
  }

  // Renaming starts with the whole name selected, so typing replaces it.
  const renaming = draft !== null
  useEffect(() => {
    if (!renaming) return
    const input = rowRef.current?.querySelector<HTMLInputElement>('.session-rename')
    input?.focus({ preventScroll: true })
    input?.select()
  }, [renaming])

  const onContextMenu = (e: MouseEvent): void => {
    if (busy || draft !== null) return
    menu.openAtPointer(e)
  }

  const run = (action: Promise<void>): void => {
    action.catch((err) => onError(errorText(err)))
  }

  const commitRename = (): void => {
    const title = (draft ?? '').replace(/\s+/g, ' ').trim()
    setDraft(null)
    if (title && title !== session.title) run(onRename(session.id, title))
  }

  const chooseIcon = (icon: SessionIcon | null): void => {
    menu.close(false)
    if (icon !== (session.icon ?? null)) run(onIcon(session.id, icon))
  }

  const mark = (session.icon || markSlot) && (
    <span className="session-icon" aria-hidden="true">
      {session.icon && <SessionMark name={session.icon} />}
    </span>
  )

  return (
    <div
      ref={rowRef}
      className={`session ${active ? 'session-active' : ''} ${menu.place ? 'session-menu-open' : ''}${dragging ? ' session-dragging' : ''}`}
      onContextMenu={onContextMenu}
      // Dragged onto another workspace of the list, it goes on there (`Sidebar`, `onMove`).
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData(SESSION_DRAG, session.id)
        e.dataTransfer.effectAllowed = 'move'
        onDragFrom(session)
      }}
      onDragEnd={() => onDragFrom(null)}
    >
      {/* In the margin left of the mark, so that no name moves when it comes and goes. A turn that
          stands still until the person has answered says that, and not that it is at work. */}
      {waiting ? (
        <span className="session-waiting" role="img" aria-label={ui('等你确认')} data-tip={ui('等你确认：模型要调用一个需要你允许的工具')}>
          <HandIcon />
        </span>
      ) : (
        (working ? (
          <span className="session-working" role="img" aria-label={ui('正在工作')} data-tip={ui('正在工作')} />
        ) : (
          unseen && <span className="session-unseen" role="img" aria-label={ui('有新内容，还没看过')} data-tip={ui('你在看别的对话时，这里有了新内容（一轮结束了，或者插件写了消息），打开看看')} />
        ))
      )}
      {draft === null ? (
        <button className="session-open" onClick={() => onOpen(session.id)}>
          {mark}
          <span className="session-words">
            {/* The whole name, for one that is cut short: asked of the name itself, since the row holds more than it. */}
            <span className="session-title" data-tip={session.title}>
              {session.title}
            </span>
            {place && (
              <span className="session-place" data-tip={ui('工作区：{0}', projectFolder(session))}>
                {place}
              </span>
            )}
            {snippet && <Snippet {...snippet} />}
            {/* When the conversation was last gone on with, said from now; the exact moment for whoever asks. */}
            {now !== undefined && (
              <span className="session-time" data-tip={ui('最后更新：{0}', whenExact(session.updatedAt))}>
                {whenText(session.updatedAt, now)}
              </span>
            )}
          </span>
          {/* It works in a worktree of the repository it is listed under, and not in the folder itself. */}
          {session.worktree && (
            <span className="session-tree" role="img" aria-label={ui('在 worktree {0} 里进行', session.worktree.name)} data-tip={ui('在 worktree 里进行：{0}', session.worktree.name)}>
              <BranchIcon />
            </span>
          )}
        </button>
      ) : (
        <input
          className="session-rename"
          value={draft}
          aria-label={ui('会话名称')}
          maxLength={120}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            // While an IME is composing, Enter confirms its candidate, not the name.
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') commitRename()
            if (e.key === 'Escape') setDraft(null)
          }}
        />
      )}
      {draft === null && (
        <button
          ref={moreRef}
          className="session-more"
          disabled={busy}
          {...(busy ? { 'data-tip': ui('这个对话正在工作，结束后才能改名、归档或删除') } : { 'data-tip': ui('更多操作') })}
          aria-haspopup="menu"
          aria-expanded={menu.place !== null}
          aria-label={ui('会话"{0}"的更多操作', session.title)}
          onClick={menu.toggle}
        >
          <MoreIcon />
        </button>
      )}
      {/* 移到…: the other workspaces of the list, in its place. The menu closes on a choice, as on Escape. */}
      {menu.place && moving && (
        <div className="menu session-menu" role="menu" aria-label={ui('移到工作区')} style={menu.place} onKeyDown={menu.onKeyDown}>
          <div className="menu-label">{ui('移到工作区')}</div>
          <div className="menu-list move-list">
            {targets.map((target) => (
              <button
                key={target.key}
                type="button"
                role="menuitem"
                className="menu-item"
                data-tip={target.workspace}
                onClick={() => {
                  menu.close(false)
                  run(onMove(session.id, target.workspace))
                }}
              >
                <FolderIcon />
                <span className="menu-item-name">{target.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {/* 归档到…, 移到分类…: the categories of the archived conversations in the place of the entries, and under them a new one to name (GitHub issue #6). */}
      {menu.place && filing && (
        <div className="menu session-menu" role="menu" aria-label={filingLabel} style={menu.place} onKeyDown={menu.onKeyDown}>
          <div className="menu-label">{filingLabel}</div>
          {categories.length > 0 && (
            <div className="menu-list move-list file-list">
              {/* Only for one that stands in a category: the others are in none already. */}
              {category && (
                <button type="button" role="menuitem" className="menu-item" onClick={() => file(null)}>
                  <NoMarkIcon />
                  <span className="menu-item-name">{ui('不分类')}</span>
                </button>
              )}
              {categories.map((name) => (
                <button key={name} type="button" role="menuitemradio" aria-checked={name === category} className="menu-item" data-tip={name} onClick={() => file(name)}>
                  <TagIcon />
                  <span className="menu-item-name">{name}</span>
                  {name === category && (
                    <span className="menu-item-check">
                      <CheckIcon />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          {categories.length > 0 && <div className="menu-divider" />}
          {naming === null ? (
            <button type="button" role="menuitem" className="menu-item menu-new" onClick={() => setNaming('')}>
              <PlusIcon />
              {ui('新分类…')}
            </button>
          ) : (
            <input
              className="menu-name"
              value={naming}
              aria-label={ui('分类名称')}
              placeholder={ui('分类名称')}
              maxLength={CATEGORY_NAME_LIMIT}
              spellCheck={false}
              onChange={(e) => setNaming(e.target.value)}
              onKeyDown={(e) => {
                // While the name is typed the keys are the box's own: the arrows of the menu would take them, and an IME needs them all.
                e.stopPropagation()
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter') commitNaming()
                else if (e.key === 'Escape') {
                  e.preventDefault()
                  // Back to the categories; where there are none to go back to, the menu closes.
                  if (categories.length > 0) setNaming(null)
                  else menu.close(true)
                }
              }}
            />
          )}
        </div>
      )}
      {menu.place && !moving && !filing && (
        <div className="menu session-menu" role="menu" style={menu.place} onKeyDown={menu.onKeyDown}>
          {/* The marks, one press away: the first takes the mark off again. */}
          <div className="icon-grid" role="group" aria-label={ui('图标')}>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={!session.icon}
              className="icon-choice"
              aria-label={ui('不用图标')}
              data-tip={ui('不用图标')}
              onClick={() => chooseIcon(null)}
            >
              <NoMarkIcon />
            </button>
            {SESSION_ICONS.map((name) => (
              <button
                key={name}
                type="button"
                role="menuitemradio"
                aria-checked={session.icon === name}
                className="icon-choice"
                aria-label={markLabel(name)}
                data-tip={markLabel(name)}
                onClick={() => chooseIcon(name)}
              >
                <SessionMark name={name} />
              </button>
            ))}
          </div>
          <div className="menu-divider" />
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              menu.close(false)
              setDraft(session.title)
            }}
          >
            <ComposeIcon />
            {ui('重命名')}
          </button>
          {/* Where it cannot be moved it says why, and stays in the keyboard's way through the menu. */}
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            aria-haspopup="menu"
            aria-disabled={unmovable ? true : undefined}
            data-tip={unmovable || ui('移到另一个工作区：之后在那个文件夹里进行')}
            onClick={() => {
              if (!unmovable) setMoving(true)
            }}
          >
            <FolderIcon />
            {ui('移到…')}
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              menu.close(false)
              run(onArchive(session.id, !session.archived))
            }}
          >
            {session.archived ? <ResetIcon /> : <ArchiveIcon />}
            {session.archived ? ui('取消归档') : ui('归档')}
          </button>
          {/* Into a category of the person's naming among the archived ones: its names take the place of the entries, as the workspaces do for 移到…. */}
          <button type="button" role="menuitem" className="menu-item" aria-haspopup="menu" onClick={startFiling}>
            {session.archived ? <TagIcon /> : <ArchiveIcon />}
            {session.archived ? ui('移到分类…') : ui('归档到…')}
          </button>
          <button
            type="button"
            role="menuitem"
            // The second press is the one that deletes, and is made to look like it.
            className={`menu-item menu-item-danger${menu.confirming ? ' menu-item-confirm' : ''}`}
            onClick={() => {
              if (!menu.confirming) return menu.setConfirming(true)
              menu.close(false)
              run(onDelete(session.id))
            }}
          >
            <TrashIcon />
            {menu.confirming ? ui('确认删除？') : ui('删除')}
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * The head of a workspace: its name, which folds its sessions away and back; a menu to give the
 * workspace another name, to archive its sessions, or to take it out of the list with them; and
 * a button for a new chat in its folder.
 */
function GroupHead({
  group,
  open,
  busy,
  partial,
  onToggle,
  onNewChat,
  onError,
  onRenameWorkspace,
  onArchiveWorkspace,
  onRemoveWorkspace
}: WorkspaceActions & {
  group: WorkspaceGroup
  /** The sessions of the group are on show. */
  open: boolean
  /** A session of the workspace is at work: the workspace is not renamed, archived or taken out of the list meanwhile. A new chat can be started in it all the same. */
  busy: boolean
  /** The group holds what a search found, not all of its workspace: nothing is then done to the workspace as a whole. */
  partial: boolean
  onToggle: () => void
  onNewChat: (workspace: string) => void
  onError: (message: string) => void
}) {
  /** The new name being typed; null while the workspace is not being renamed. */
  const [draft, setDraft] = useState<string | null>(null)
  const headRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const menu = useRowMenu(headRef, moreRef, GROUP_MENU)

  // Renaming starts with the whole name selected, so typing replaces it.
  const renaming = draft !== null
  useEffect(() => {
    if (!renaming) return
    const input = headRef.current?.querySelector<HTMLInputElement>('.group-rename')
    input?.focus({ preventScroll: true })
    input?.select()
  }, [renaming])

  const onContextMenu = (e: MouseEvent): void => {
    if (busy || partial || renaming) return
    menu.openAtPointer(e)
  }

  const run = (action: Promise<void>): void => {
    action.catch((err) => onError(errorText(err)))
  }

  const commitRename = (): void => {
    const name = cleanWorkspaceName(draft ?? '')
    setDraft(null)
    // An emptied box gives the workspace back the name of its folder.
    if (name !== group.name) run(onRenameWorkspace(group.workspace, name))
  }

  return (
    <div ref={headRef} className={`group-head ${menu.place ? 'group-menu-open' : ''}`} onContextMenu={onContextMenu}>
      {draft === null ? (
        <button className="group-toggle" aria-expanded={open} onClick={onToggle} data-tip={group.workspace}>
          <span className="group-chevron">
            <ChevronDownIcon />
          </span>
          <FolderIcon />
          <span className="group-name">{group.name}</span>
        </button>
      ) : (
        // The arrow and the folder stay where they are, so that the name is typed where it stands.
        <div className="group-toggle group-renaming" data-folded={open ? undefined : ''}>
          <span className="group-chevron">
            <ChevronDownIcon />
          </span>
          <FolderIcon />
          <input
            className="group-rename"
            value={draft}
            aria-label={ui('工作区名称')}
            // What the workspace is called with the box left empty.
            placeholder={folderName(group.workspace)}
            maxLength={WORKSPACE_NAME_LIMIT}
            spellCheck={false}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              // While an IME is composing, Enter confirms its candidate, not the name.
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter') commitRename()
              if (e.key === 'Escape') setDraft(null)
            }}
          />
        </div>
      )}
      {draft === null && !partial && (
        <button
          ref={moreRef}
          className="group-more"
          disabled={busy}
          aria-haspopup="menu"
          aria-expanded={menu.place !== null}
          aria-label={ui('工作区"{0}"的更多操作', group.name)}
          data-tip={ui('更多操作')}
          onClick={menu.toggle}
        >
          <MoreIcon />
        </button>
      )}
      {draft === null && (
        <button
          className="group-add"
          onClick={() => onNewChat(group.workspace)}
          aria-label={ui('在 {0} 里开始新对话', group.name)}
          data-tip={ui('在这个文件夹里开始新对话')}
        >
          <PlusIcon />
        </button>
      )}
      {menu.place && (
        <div className="menu session-menu" role="menu" style={menu.place} onKeyDown={menu.onKeyDown}>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            data-tip={ui('只改这里显示的名字，磁盘上的文件夹不改名')}
            onClick={() => {
              menu.close(false)
              setDraft(group.name)
            }}
          >
            <ComposeIcon />
            {ui('重命名')}
          </button>
          {/* An empty workspace has nothing to put away. */}
          {group.sessions.length > 0 && (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              data-tip={ui('把这个工作区列出的对话都收进“已归档”')}
              onClick={() => {
                menu.close(false)
                run(onArchiveWorkspace(group.workspace))
              }}
            >
              <ArchiveIcon />
              {ui('全部归档')}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            // The second press is the one that deletes, and says how much goes.
            className={`menu-item menu-item-danger${menu.confirming ? ' menu-item-confirm' : ''}`}
            data-tip={ui('删除这个工作区列出的对话，并把它从列表里拿掉。有 worktree 的对话，worktree 和它的 git 分支也一起删掉；文件夹里的其他文件不动，已归档的对话保留。')}
            onClick={() => {
              if (!menu.confirming) return menu.setConfirming(true)
              menu.close(false)
              run(
                onRemoveWorkspace(
                  group.workspace,
                  group.sessions.map((s) => s.id)
                )
              )
            }}
          >
            <TrashIcon />
            {menu.confirming ? (group.sessions.length > 0 ? ui('确认删除 {0} 个对话？', group.sessions.length) : ui('确认删除这个工作区？')) : ui('删除工作区')}
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * The head of a category of the archived conversations (GitHub issue #6): its name and how many
 * stand in it, which folds them away and back, and a menu to give the category another name or to
 * take it away. Taken away, its conversations stay archived, in no category.
 */
function CategoryHead({
  name,
  count,
  open,
  partial,
  onToggle,
  onError,
  onRenameCategory
}: {
  name: string
  /** How many conversations of it the list shows. */
  count: number
  open: boolean
  /** The category holds what a search found, not all of it: nothing is then done to it as a whole. */
  partial: boolean
  onToggle: () => void
  onError: (message: string) => void
  /** Null takes the category away. */
  onRenameCategory: (from: string, to: string | null) => Promise<void>
}) {
  /** The new name being typed; null while the category is not being renamed. */
  const [draft, setDraft] = useState<string | null>(null)
  const headRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const menu = useRowMenu(headRef, moreRef, CATEGORY_MENU)

  // Renaming starts with the whole name selected, so typing replaces it.
  const renaming = draft !== null
  useEffect(() => {
    if (!renaming) return
    const input = headRef.current?.querySelector<HTMLInputElement>('.group-rename')
    input?.focus({ preventScroll: true })
    input?.select()
  }, [renaming])

  const onContextMenu = (e: MouseEvent): void => {
    if (partial || renaming) return
    menu.openAtPointer(e)
  }

  const run = (action: Promise<void>): void => {
    action.catch((err) => onError(errorText(err)))
  }

  const commitRename = (): void => {
    const next = cleanCategoryName(draft ?? '')
    setDraft(null)
    // An emptied box leaves the name as it was: a category is taken away by the entry of its menu that says so.
    if (next && next !== name) run(onRenameCategory(name, next))
  }

  return (
    <div ref={headRef} className={`group-head category-head ${menu.place ? 'group-menu-open' : ''}`} onContextMenu={onContextMenu}>
      {draft === null ? (
        <button className="group-toggle" aria-expanded={open} onClick={onToggle}>
          <span className="group-chevron">
            <ChevronDownIcon />
          </span>
          <TagIcon />
          {/* The whole name, for one that is cut short: asked of the name itself, since the head holds the number too. */}
          <span className="group-name" data-tip={name}>
            {name}
          </span>
          <span className="group-count">{count}</span>
        </button>
      ) : (
        // The arrow and the tag stay where they are, so that the name is typed where it stands.
        <div className="group-toggle group-renaming" data-folded={open ? undefined : ''}>
          <span className="group-chevron">
            <ChevronDownIcon />
          </span>
          <TagIcon />
          <input
            className="group-rename"
            value={draft}
            aria-label={ui('分类名称')}
            maxLength={CATEGORY_NAME_LIMIT}
            spellCheck={false}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              // While an IME is composing, Enter confirms its candidate, not the name.
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter') commitRename()
              if (e.key === 'Escape') setDraft(null)
            }}
          />
        </div>
      )}
      {draft === null && !partial && (
        <button
          ref={moreRef}
          className="group-more"
          aria-haspopup="menu"
          aria-expanded={menu.place !== null}
          aria-label={ui('分类"{0}"的更多操作', name)}
          data-tip={ui('更多操作')}
          onClick={menu.toggle}
        >
          <MoreIcon />
        </button>
      )}
      {menu.place && (
        <div className="menu session-menu" role="menu" style={menu.place} onKeyDown={menu.onKeyDown}>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              menu.close(false)
              setDraft(name)
            }}
          >
            <ComposeIcon />
            {ui('重命名')}
          </button>
          <button
            type="button"
            role="menuitem"
            // The second press is the one that takes the category away. No conversation goes with it.
            className={`menu-item menu-item-danger${menu.confirming ? ' menu-item-confirm' : ''}`}
            data-tip={ui('只拿掉这个分类，里面的对话留在“已归档”，不会删除对话')}
            onClick={() => {
              if (!menu.confirming) return menu.setConfirming(true)
              menu.close(false)
              run(onRenameCategory(name, null))
            }}
          >
            <TrashIcon />
            {menu.confirming ? ui('确认删除分类？') : ui('删除分类')}
          </button>
        </div>
      )}
    </div>
  )
}

/** How long after the last key a search is made: not for every letter of a word being typed. */
const SEARCH_DELAY_MS = 150

/**
 * The left column: a button for a new chat, the search box and the way to the plugins, the
 * sessions sorted into their workspaces, the archived ones tucked away below, and the settings.
 * Beside the button for a new chat is the one that folds the column away to a strip. The strip
 * shows the app's icon, which opens the column again, the button for a new chat, and the
 * settings at the bottom; how the column was left is remembered.
 */
export function Sidebar({
  sessions,
  names,
  listed,
  activeId,
  workingIds,
  waitingIds,
  unseenIds,
  page,
  showTimes,
  uiLanguage = DEFAULT_UI_LANGUAGE,
  update,
  onNewChat,
  onSearch,
  onPlugins,
  onMemory,
  onSettings,
  onUpgrade,
  onAddWorkspace,
  onRenameWorkspace,
  onArchiveWorkspace,
  onRemoveWorkspace,
  onRenameCategory,
  ...actions
}: Actions &
  WorkspaceActions & {
  /** Most recent first. */
  sessions: SessionSummary[]
  /** Gives a category of the archived conversations another name, or, with null, takes it away: its conversations stay archived. */
  onRenameCategory: (from: string, to: string | null) => Promise<void>
  /** The names the person gave workspaces, by the key of the folder. A workspace not in here goes by the name of its folder. */
  names?: Readonly<Record<string, string>>
  /** The workspaces the list keeps while no conversation stands in them (`Settings.listedWorkspaces`). */
  listed?: readonly ListedWorkspace[]
  /** The + beside 工作区: a folder picked and, where it is new to the app, asked about, goes into the list. */
  onAddWorkspace: () => Promise<void>
  activeId: string | null
  /** The sessions the page knows to be at work; several can be at once. Of those it has not heard of, the list says so (`running`). */
  workingIds: readonly string[]
  /** The sessions that wait for the person to allow or refuse a tool call. */
  waitingIds: readonly string[]
  /** The sessions in which a turn ended while another one was on show. */
  unseenIds: readonly string[]
  /** What the main part of the window shows: the conversation, the plugins, the settings, the memory, or what the conversation has changed. */
  page: 'chat' | 'plugins' | 'settings' | 'memory' | 'changes'
  /** Whether each session says, under its name, when it was last gone on with (设置 → 外观). */
  showTimes: boolean
  uiLanguage?: UiLanguage
  /** The newer build that is known to be out, if there is one: the way to it stands beside the settings. */
  update?: { name: string } | null
  /** With a folder, the new chat starts in that workspace. */
  onNewChat: (workspace?: string) => void
  /** The sessions in which the words of a search are found, in the name or in what was said. */
  onSearch: (query: string) => Promise<SessionHit[]>
  /** Shows the plugins in the main part of the window, or goes back from them to the conversation. */
  onPlugins: () => void
  /** The same for the memory's page (MemoryPage.tsx). */
  onMemory: () => void
  onSettings: () => void
  /** Shows the About page of the settings, where the newer build and the way to its files are. */
  onUpgrade: () => void
}) {
  const settingsTitle = SETTINGS_TEXT[uiLanguage].title
  /** A new feature on a tab of the settings or of the plugins page that has not been opened yet: a blue dot on the way to it. */
  const news = useNews()
  const settingsNews = newsOn(news, 'settings')
  const pluginsNews = newsOn(news, 'plugins')
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [archivedOpen, setArchivedOpen] = useState(false)
  /** Which categories of the archived conversations are folded away; they are open until the person folds them. */
  const [archiveFolded, setArchiveFolded] = useState(readArchiveFolded)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  /** What the search found, by session. Null while nothing is searched for, and until the first answer. */
  const [hits, setHits] = useState<ReadonlyMap<string, SessionHit> | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLElement>(null)
  /** The session being dragged to another workspace, and the key of the one it is in; null while none is. */
  const [dragged, setDragged] = useState<{ id: string; from: string } | null>(null)
  /** The workspace it would go into, were it let go now. */
  const [dropKey, setDropKey] = useState<string | null>(null)
  const searching = query.trim() !== ''
  // For the "3 分钟前" under each session: told anew twice a minute, so that it does not stand still.
  const now = useNow(30_000)

  /** Folded away to a strip: the app's icon, the button for a new chat, and the way to the settings. */
  const [folded, setFolded] = useState(readFolded)
  /** The button of the open sidebar that folds it, and the one on the strip that opens it again. Each hands the keyboard to the other. */
  const foldRef = useRef<HTMLButtonElement>(null)
  const unfoldRef = useRef<HTMLButtonElement>(null)
  /** What takes the keyboard once the sidebar is drawn the other way: the button that undoes the one pressed, or the search box. */
  const focusNext = useRef<'toggle' | 'search' | null>(null)

  // The stylesheet lays the window out from this. Set before the first paint, so that a sidebar
  // that was left folded does not start wide and jump.
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-sidebar-folded', folded)
  }, [folded])

  const fold = (next: boolean, focus: 'toggle' | 'search' | null = null): void => {
    focusNext.current = focus
    setFolded(next)
    try {
      localStorage.setItem(FOLDED_KEY, next ? '1' : '0')
    } catch {
      // Remembering how the sidebar was left is a convenience; it works without it.
    }
  }

  const toSearch = (): void => {
    searchRef.current?.focus()
    searchRef.current?.select()
  }

  useEffect(() => {
    const focus = focusNext.current
    focusNext.current = null
    if (focus === 'toggle') (folded ? unfoldRef.current : foldRef.current)?.focus()
    else if (focus === 'search' && !folded) toSearch()
  }, [folded])

  useShortcut('sidebar', () => fold(!folded))
  // The search box is in the part that folds away: asked for from the strip, the sidebar opens first.
  useShortcut('search', () => (folded ? fold(false, 'search') : toSearch()))

  // Asked a moment after the typing pauses, and again when the sessions change under the search.
  // What was found before stays on show until the answer comes; an answer to an older search is dropped.
  const search = useRef(onSearch)
  search.current = onSearch
  useEffect(() => {
    if (!searching) return setHits(null)
    let current = true
    const timer = setTimeout(() => {
      search.current(query).then(
        (found) => current && setHits(new Map(found.map((hit) => [hit.id, hit]))),
        (err) => current && setError(errorText(err))
      )
    }, SEARCH_DELAY_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query, searching, sessions])

  /** The list holds what the search found, and no longer everything. */
  const filtered = searching && hits !== null
  const shown = filtered ? sessions.filter((s) => hits.has(s.id)) : sessions
  // An empty workspace is not something a search finds.
  /** It is not known which there are, so none of that says that there are none. */
  const unread = useOwnFiles().sessions === 'all'
  const groups = groupByWorkspace(
    shown.filter((s) => !s.archived),
    isWindows,
    names,
    filtered ? [] : listed
  )
  const archived = shown.filter((s) => s.archived)
  /** The archived ones under the categories the person sorted them into (GitHub issue #6), and those that stand in none. */
  const sorted = groupByCategory(archived, uiLanguage)
  /** Every category, whatever a search shows: where a session can be put away to (归档到…, 移到分类…). */
  const categories = filtered ? categoriesOf(sessions, uiLanguage) : sorted.groups.map((group) => group.name)
  /** Every workspace of the list, whatever a search shows: where a session can be moved to (移到…). */
  const everywhere = filtered ? groupByWorkspace(sessions.filter((s) => !s.archived), isWindows, names, listed) : groups
  const groupOf = (session: SessionSummary): string => folderKey(projectFolder(session), isWindows)

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    // While an IME is composing, these keys are its own.
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      // First the words go, then the cursor.
      if (query) setQuery('')
      else e.currentTarget.blur()
    } else if (e.key === 'Enter') {
      // The first one found, as the list shows them.
      if (filtered) listRef.current?.querySelector<HTMLButtonElement>('.session-open:not(:disabled)')?.click()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      listRef.current?.querySelector<HTMLElement>('.session-open')?.focus()
    }
  }

  const toggle = (key: string): void => {
    const next = collapsed.includes(key) ? collapsed.filter((k) => k !== key) : [...collapsed, key]
    setCollapsed(next)
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next))
    } catch {
      // Remembering what is folded is a convenience; the list works without it.
    }
  }

  const storeArchiveFolded = (next: ArchiveFolded): void => {
    setArchiveFolded(next)
    try {
      localStorage.setItem(ARCHIVE_FOLDED_KEY, JSON.stringify(next))
    } catch {
      // As above: a convenience.
    }
  }
  /** Keeps which parts of the archived conversations are folded; the names of categories that are gone are dropped. */
  const keepArchiveFolded = (next: ArchiveFolded): void => storeArchiveFolded({ names: next.names.filter((name) => categories.includes(name)), rest: next.rest })
  const toggleCategory = (name: string): void => {
    const names = archiveFolded.names
    keepArchiveFolded({ ...archiveFolded, names: names.includes(name) ? names.filter((n) => n !== name) : [...names, name] })
  }
  /**
   * A category that was folded stays folded under its new name; put together with another one, it
   * is as that one was. Its old name is no category any more, and is not kept as a folded one: a
   * category made under that name later would come up folded, with what was put into it out of sight.
   */
  const renameCategory = async (from: string, to: string | null): Promise<void> => {
    await onRenameCategory(from, to)
    const others = archiveFolded.names.filter((n) => n !== from)
    const made = to !== null && !categories.includes(to)
    const names = made ? [...others.filter((n) => n !== to), ...(archiveFolded.names.includes(from) ? [to] : [])] : others
    if (names.length !== archiveFolded.names.length || names.some((n, i) => n !== archiveFolded.names[i])) storeArchiveFolded({ ...archiveFolded, names })
  }
  /** A category that is made by putting a conversation into it is open, whatever was once folded away under its name. */
  const archive: Actions['onArchive'] = (id, archived, category) => {
    if (archived && category && !categories.includes(category) && archiveFolded.names.includes(category)) keepArchiveFolded(archiveFolded)
    return actions.onArchive(id, archived, category)
  }

  // A message about a failed action goes away by itself.
  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(''), 6000)
    return () => clearTimeout(timer)
  }, [error])

  /**
   * The sessions of one group. When one of them has a mark, all of them keep room for one.
   * `placed` is for a group that is not a workspace: each session then says which one it ran in.
   */
  const atWork = (session: SessionSummary): boolean => session.running === true || workingIds.includes(session.id) || waitingIds.includes(session.id)
  const rows = (list: SessionSummary[], placed = false) => {
    const markSlot = list.some((s) => s.icon)
    return list.map((session) => (
      <SessionRow
        key={session.id}
        session={session}
        active={session.id === activeId}
        working={atWork(session)}
        waiting={waitingIds.includes(session.id)}
        unseen={unseenIds.includes(session.id)}
        markSlot={markSlot}
        snippet={filtered ? hits.get(session.id)?.snippet : undefined}
        place={placed ? workspaceName(session.workspace, names, isWindows) : undefined}
        now={showTimes ? now : undefined}
        targets={everywhere.filter((group) => group.key !== groupOf(session))}
        categories={categories}
        movable={!placed}
        dragging={dragged?.id === session.id}
        onDragFrom={(from) => {
          setDragged(from ? { id: from.id, from: groupOf(from) } : null)
          if (!from) setDropKey(null)
        }}
        onError={setError}
        {...actions}
        onArchive={archive}
      />
    ))
  }

  /**
   * What makes a workspace's part of the list a place to drop a session dragged from another one:
   * there it goes into that workspace (`onMove`), and a workspace that was folded away opens on it.
   */
  const dropOn = (group: WorkspaceGroup) => {
    const takes = (e: DragEvent): boolean => e.dataTransfer.types.includes(SESSION_DRAG) && dragged?.from !== group.key
    return {
      onDragOver: (e: DragEvent<HTMLElement>): void => {
        if (!takes(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        if (dropKey !== group.key) setDropKey(group.key)
      },
      onDragLeave: (e: DragEvent<HTMLElement>): void => {
        // Only where the pointer left the workspace's part, not one of the rows inside it.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropKey((key) => (key === group.key ? null : key))
      },
      onDrop: (e: DragEvent<HTMLElement>): void => {
        const id = e.dataTransfer.getData(SESSION_DRAG)
        const taken = takes(e)
        setDropKey(null)
        setDragged(null)
        if (!id || !taken) return
        e.preventDefault()
        if (collapsed.includes(group.key)) toggle(group.key)
        actions.onMove(id, group.workspace).catch((err) => setError(errorText(err)))
      }
    }
  }

  const foldKeys = keysLabel(SHORTCUTS.sidebar.keys, isMac)
  return (
    <aside className={`sidebar${folded ? ' sidebar-folded' : ''}`}>
      {/* The app's icon, its name with the mark of its stage, and the button that folds the sidebar
          away. Where the window has no title bar of its own (Windows), this row is what says which app this is. */}
      <div className="sidebar-head">
        <span className="sidebar-mark">
          <AppIcon />
        </span>
        {!folded && <span className="sidebar-name">StarBench</span>}
        {!folded && <span className="badge sidebar-stage">{ABOUT.stage}</span>}
        {!folded && (
          <button ref={foldRef} type="button" className="sidebar-fold" aria-label={ui('收起侧边栏')} data-tip={ui('收起侧边栏（{0}）', foldKeys)} onClick={() => fold(true, 'toggle')}>
            <FoldIcon />
          </button>
        )}
      </div>
      {/* On the strip a button of its own opens the sidebar again: the icon above it is a picture, and is not pressed. */}
      {folded && (
        // The way to the plugins page is folded away with the sidebar: its dot is on the button that opens it again.
        <button
          ref={unfoldRef}
          type="button"
          className={`sidebar-fold${pluginsNews ? ' news-mark' : ''}`}
          aria-label={pluginsNews ? ui('{0}（有新功能）', ui('展开侧边栏')) : ui('展开侧边栏')}
          data-tip={ui('展开侧边栏（{0}）', foldKeys)}
          onClick={() => fold(false, 'toggle')}
        >
          <UnfoldIcon />
          {pluginsNews && <span className="news-dot" aria-hidden="true" />}
        </button>
      )}
      {/* Without their words on the strip, this button and the one for the settings say what they are when asked. */}
      <button className="btn btn-primary sidebar-new" onClick={() => onNewChat()} {...(folded ? { 'aria-label': ui('新对话'), 'data-tip': ui('新对话') } : {})}>
        <QuillIcon />
        {!folded && ui('新对话')}
      </button>
      <div className="sidebar-nav">
        {/* A press anywhere on the row puts the cursor into the box. */}
        <label className="sidebar-search" data-tip={ui('搜索对话的标题和内容')}>
          <SearchIcon />
          <input
            ref={searchRef}
            className="sidebar-search-input"
            value={query}
            placeholder={ui('搜索')}
            aria-label={SHORTCUTS.search.label}
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
          />
          {query ? (
            <button
              type="button"
              className="sidebar-search-clear"
              aria-label={ui('清除搜索')}
              onClick={() => {
                setQuery('')
                searchRef.current?.focus()
              }}
            >
              ×
            </button>
          ) : (
            <kbd className="sidebar-key" aria-hidden="true">
              {keysLabel(SHORTCUTS.search.keys, isMac)}
            </kbd>
          )}
        </label>
        <button type="button" className={`sidebar-item${pluginsNews ? ' news-mark' : ''}`} aria-pressed={page === 'plugins'} onClick={onPlugins}>
          <PluginIcon />
          {ui('插件')}
          {pluginsNews && <NewsDot />}
        </button>
        {/* Only while the memory is on; folded away with the rest of this block. */}
        <MemoryNavButton pressed={page === 'memory'} onOpen={onMemory} />
      </div>
      <nav className="sessions" aria-label={ui('会话')} ref={listRef}>
        {filtered ? (
          <div className="sidebar-label" role="status">
            {shown.length > 0 ? ui('找到 {0} 个对话', shown.length) : ui('没有找到包含“{0}”的对话', query.trim())}
          </div>
        ) : (
          // With the + that puts a folder in the list as a workspace before any conversation is in it.
          <div className="sidebar-label sidebar-label-row">
            <span>{ui('工作区')}</span>
            <button
              type="button"
              className="sidebar-label-add"
              aria-label={ui('新增工作区')}
              data-tip={ui('新增工作区：选一个文件夹')}
              onClick={() => onAddWorkspace().catch((err) => setError(errorText(err)))}
            >
              <PlusIcon />
            </button>
          </div>
        )}
        {groups.map((group) => {
          // What a search found is shown, also in a folder that was folded away.
          const open = filtered || !collapsed.includes(group.key)
          return (
            <section key={group.key} className="group" data-drop={dropKey === group.key ? '' : undefined} {...dropOn(group)}>
              <GroupHead
                group={group}
                open={open}
                busy={group.sessions.some(atWork)}
                partial={filtered}
                onToggle={() => !filtered && toggle(group.key)}
                onNewChat={onNewChat}
                onError={setError}
                onRenameWorkspace={onRenameWorkspace}
                onArchiveWorkspace={onArchiveWorkspace}
                onRemoveWorkspace={onRemoveWorkspace}
              />
              {open && (
                <div className="group-body">
                  {group.sessions.length > 0 ? rows(group.sessions) : <p className="group-empty">{unread ? ui(NOT_LISTED) : ui('还没有对话。点 + 开始新对话，或者把别的对话拖到这里。')}</p>}
                </div>
              )}
            </section>
          )
        })}
        {sessions.length === 0 && groups.length === 0 && !filtered && (
          <p className="sidebar-empty">{unread ? ui(NOT_LISTED) : ui('还没有对话。点上面的 + 添加一个工作区，或者选一个工作文件夹，发出第一条消息后会出现在这里。')}</p>
        )}
        {archived.length > 0 && (
          <section className="group group-archived">
            <div className="group-head">
              <button className="group-toggle" aria-expanded={archivedOpen || filtered} onClick={() => !filtered && setArchivedOpen((v) => !v)}>
                <span className="group-chevron">
                  <ChevronDownIcon />
                </span>
                <ArchiveIcon />
                <span className="group-name">{ui('已归档')}</span>
                <span className="group-count">{archived.length}</span>
              </button>
            </div>
            {(archivedOpen || filtered) &&
              (sorted.groups.length === 0 ? (
                <div className="group-body">{rows(archived, true)}</div>
              ) : (
                // Sorted into the categories the person named, each under a head of its own, and last those that stand in none.
                <div className="group-body category-list">
                  {sorted.groups.map((group) => {
                    // What a search found is shown, also in a category that was folded away.
                    const open = filtered || !archiveFolded.names.includes(group.name)
                    return (
                      <section key={group.name} className="group">
                        <CategoryHead
                          name={group.name}
                          count={group.sessions.length}
                          open={open}
                          partial={filtered}
                          onToggle={() => !filtered && toggleCategory(group.name)}
                          onError={setError}
                          onRenameCategory={renameCategory}
                        />
                        {open && <div className="group-body">{rows(group.sessions, true)}</div>}
                      </section>
                    )
                  })}
                  {sorted.rest.length > 0 && (
                    <section className="group">
                      <div className="group-head category-head">
                        <button
                          className="group-toggle category-rest"
                          aria-expanded={filtered || !archiveFolded.rest}
                          onClick={() => !filtered && keepArchiveFolded({ ...archiveFolded, rest: !archiveFolded.rest })}
                        >
                          <span className="group-chevron">
                            <ChevronDownIcon />
                          </span>
                          <span className="group-name">{ui('未分类')}</span>
                          <span className="group-count">{sorted.rest.length}</span>
                        </button>
                      </div>
                      {(filtered || !archiveFolded.rest) && <div className="group-body">{rows(sorted.rest, true)}</div>}
                    </section>
                  )}
                </div>
              ))}
          </section>
        )}
      </nav>
      {error && (
        <div className="msg-error sidebar-error" role="alert">
          {error}
        </div>
      )}
      <div className="sidebar-foot">
        {/* Like the plugins: pressed once it shows the settings in the main part of the window, pressed again it goes back. */}
        <button
          type="button"
          className={`btn sidebar-settings${settingsNews ? ' news-mark' : ''}`}
          lang={uiLanguage}
          aria-pressed={page === 'settings'}
          onClick={onSettings}
          {...(folded ? { 'aria-label': settingsNews ? ui('{0}（有新功能）', settingsTitle) : settingsTitle, 'data-tip': settingsNews ? ui('{0}（有新功能）', settingsTitle) : settingsTitle } : {})}
        >
          <SettingsIcon />
          {!folded && settingsTitle}
          {settingsNews && (folded ? <span className="news-dot" aria-hidden="true" /> : <NewsDot />)}
        </button>
        {/* Only while a newer build is known to be out: the way to the About page, where it is named and its files are linked. */}
        {update && (
          <button type="button" className="btn sidebar-upgrade" aria-label={ui('有新版本 {0}，查看', update.name)} data-tip={ui('有新版本 {0}', update.name)} onClick={onUpgrade}>
            <CloudDownloadIcon />
          </button>
        )}
      </div>
      <Resizer />
    </aside>
  )
}
