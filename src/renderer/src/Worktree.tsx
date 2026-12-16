// What the page shows of worktrees (shared/worktree.ts): the switch that puts a new chat into
// one, the question before git is run in a repository for the first time, what the bar above the
// message box says of the worktree a conversation works in, the record a merge leaves in the
// conversation, and the question before a conversation is deleted with work in its worktree
// that was not merged.

import { useEffect, useRef, useState } from 'react'
import { ui } from '../../shared/ui-text.ts'
import { whenExact, whenText } from '../../shared/when.ts'
import { GIT_MISSING, LINKED_FOLDER, MODULES_HELD, REFS_UNCOUNTED, REFS_UNCOUNTED_TOO, hasUnmerged, isWorktreeName, leftFiles, missedText, tidyWorktreeName, uncheckedWords, unseenText } from '../../shared/worktree.ts'
import type { ChangedFile, GoneFolder, Kept, MergeOutcome, MergeRecord, RepoInfo, UndoOutcome, Unlooked, WorktreeInfo, WorktreeState } from '../../shared/worktree.ts'
import { BranchIcon, FolderIcon, MergeIcon, PencilIcon, ResetIcon, WarningIcon } from './icons.tsx'
import { Notice } from './Notice.tsx'
import type { ToastInput } from '../../shared/toasts.ts'
import { uiNodes } from './ui-nodes.tsx'
import { errorText } from './util.ts'

/** As many names of files as a notice holds; the rest is counted. */
const NAMES_SHOWN = 4

function named(files: readonly string[], of = ui('个文件')): string {
  const shown = files.slice(0, NAMES_SHOWN).join(ui('、'))
  return files.length > NAMES_SHOWN ? ui('{0} 等 {1} {2}', shown, files.length, of) : shown
}

/**
 * What is said of a worktree that is one no more (`WorktreeState.gone`), in a few words and at
 * length, by which of the two it is: its folder is not there, or is still there, files and all,
 * and git takes it for no worktree. In the second nothing written in it was lost.
 */
const GONE_LABEL: Record<GoneFolder, string> = { get missing() { return ui('worktree 文件夹不在了') }, get left() { return ui('worktree 文件夹还在，但已经失效') } }
const GONE_WORDS: Record<GoneFolder, string> = {
  get missing() { return ui('这个会话的 worktree 文件夹已经不在了（被删掉或移走了），里面还没提交的改动也跟着一起不在了。已经提交的内容还在它的 git 分支上。') },
  get left() { return ui('这个会话的 worktree 文件夹还在，里面的文件也都在，但 git 写在里面的 .git 文件不见了（或者指向的不是这个仓库），git 不再把它当作 worktree，所以不能再提交或合并。') }
}

/** A line of its own for why the files of a merge could not all be looked at, once git was asked to make it or to take it back. */
const uncheckedLine = (why: Unlooked | undefined): string[] =>
  why === undefined ? [] : [ui('应用没能检查这次合并涉及的文件现在的样子，请在主文件夹里用 git status 看一下。没能检查的原因：{0}', why.told || ui('（没有说明）'))]

/**
 * What the person is told of a merge that did not go through. Nothing for one that did: the
 * conversation shows that one itself. Unless files of the main folder are not as the merge has
 * them, or it could not be looked whether they are: the merge is made then as well, and nothing
 * was done to those files.
 */
export function mergeNotice(outcome: MergeOutcome): ToastInput | null {
  switch (outcome.kind) {
    case 'merged': {
      const left = outcome.left ?? []
      if (left.length === 0 && outcome.unchecked === undefined) return null
      return {
        kind: 'warning',
        sticky: true,
        title: ui('已合并，但有文件要看一下'),
        text: [
          ui('这个 worktree 的改动已经合并进主文件夹的 {0}。', outcome.target),
          ...(left.length > 0 ? [ui('但这些文件没能变成合并之后的样子：{0}。它们可能正被别的程序打开着。应用没有动它们：关掉那个程序以后，在主文件夹里用 git status 看一下。', named(left))] : []),
          ...uncheckedLine(outcome.unchecked)
        ].join('\n')
      }
    }
    case 'failed': {
      const detail = outcome.detail || ui('（没有说明）')
      const left = outcome.left ?? []
      const said =
        left.length > 0
          ? ui('没有合并：git 中途停下了，主文件夹还在原来的提交上。但停下之前，git 已经改动了这些文件（改成了合并之后的样子、新加进来，或者删掉了）：{0}。应用没有再动它们，所以主文件夹现在和它的提交不一样。可能有文件正被别的程序打开着：关掉那个程序以后，先在主文件夹里用 git status 看一下；这些改动还在的话，再合并会被它们挡住。git 的说明：{1}', named(left), detail)
          : ui('没有合并：git 出错停下了，主文件夹还在原来的提交上。git 的说明：{0}', detail)
      return { kind: 'warning', sticky: true, title: left.length > 0 ? ui('没有合并，但主文件夹里有文件被改动了') : ui('没有合并'), text: [said, ...uncheckedLine(outcome.unchecked)].join('\n') }
    }
    case 'nothing':
      return { title: ui('没有可以合并的改动'), text: ui('主文件夹已经有这个 worktree 提交过的全部内容。') }
    case 'conflict':
      return {
        kind: 'warning',
        sticky: true,
        title: ui('有冲突，没有合并'),
        text: ui('主文件夹之后有了新的提交，和这里的改动在这些文件上冲突：{0}。两边都没有动。可以让模型处理：对它说“把主文件夹的提交并进来，解决冲突”，之后再合并。', named(outcome.files))
      }
    case 'blocked':
      return {
        kind: 'warning',
        sticky: true,
        title: ui('主文件夹里有内容会被覆盖或删掉，没有合并'),
        text: ui('这些内容在主文件夹里改过还没提交，或者挡在合并要用到的位置上（被 git 忽略的也算，末尾带 / 的是整个文件夹），合并会覆盖或删掉它们：{0}。先把它们提交或移开，再合并。', named(outcome.files, ui('个')))
      }
    case 'linked':
      return {
        kind: 'warning',
        sticky: true,
        title: ui('主文件夹里有文件夹其实是链接，没有合并'),
        text: ui('合并要在主文件夹的这些文件夹里删除文件，但它们其实是链接：{0}。{1}再合并。', named(outcome.folders, ui('个')), ui(LINKED_FOLDER))
      }
    case 'unfinished': {
      const marked = outcome.files.length > 0 ? ui('这些文件里还留着冲突标记：{0}。', named(outcome.files)) : ''
      // No marks to edit away: a binary file, or one that a side deleted. Nobody has said which side it keeps.
      const undecided = outcome.undecided.length > 0 ? ui('这些文件有冲突，但没有标记可改（二进制文件，或者有一边把它删了），还没有选定保留哪一边：{0}。', named(outcome.undecided)) : ''
      return {
        kind: 'warning',
        sticky: true,
        title: ui('worktree 里有一次合并还没完成'),
        text: ui('{0}{1}让模型解决并提交之后再合并。', marked, undecided)
      }
    }
    case 'detached':
      return { kind: 'warning', sticky: true, title: ui('主文件夹不在任何 git 分支上，没有合并'), text: ui('主文件夹现在是“游离的 HEAD”。先在主文件夹里切回一个分支。') }
    case 'elsewhere':
      return {
        kind: 'warning',
        sticky: true,
        title: ui('worktree 不在它自己的分支上，没有合并'),
        text:
          outcome.branch !== null
            ? ui('这个 worktree 现在在分支 {0} 上，不是应用给它建的 {1}。这里显示的提交和改动是 {1} 上的，合并过去的却会是 {0} 上的，所以没有合并，也没有提交。请在 worktree 里切回 {1}（git switch {1}），再合并。', outcome.branch, outcome.own)
            : ui('这个 worktree 现在不在任何分支上（游离的 HEAD），它所在的提交和 {0} 上的不是一回事。这里显示的提交和改动是按 {0} 算的，合并过去的会不一样，所以没有合并，也没有提交。请在 worktree 里切回 {0} 再合并；游离时提交过的内容，切走以前先建一个分支留住。', outcome.own)
      }
    case 'moved':
      return {
        kind: 'warning',
        sticky: true,
        title: ui('worktree 有了变化，没有合并'),
        text: ui('这个 worktree 所在的提交和刚才显示的不一样了：可能有别的程序在里面提交过，或者切换了分支。现在显示的是最新的状态，请看过以后再合并。')
      }
    case 'mainMoved':
      return {
        kind: 'warning',
        sticky: true,
        title: ui('主文件夹有了变化，没有合并'),
        text: ui('主文件夹和刚才显示的不一样了：换到了别的分支，或者有了新的提交，可能是别的程序（比如编辑器）做的。现在显示的是最新的状态，请看过以后再合并。')
      }
    case 'busy':
      return { kind: 'warning', sticky: true, title: ui('主文件夹自己正合并到一半，没有合并'), text: ui('主文件夹里有一次合并、变基或类似的操作还没完成。先把它做完或放弃。') }
    case 'gone':
      return { kind: 'warning', sticky: true, title: ui('{0}，没有合并', GONE_LABEL[outcome.folder]), text: GONE_WORDS[outcome.folder] }
  }
}

/**
 * What the person is told of a merge that could not be taken back. Nothing for one that was,
 * unless files of it are not as they were before it, or it could not be looked whether they are:
 * the merge is taken back then as well, and nothing was done to those files. `target` is the git
 * branch that took the merge.
 */
export function undoNotice(outcome: UndoOutcome, target: string): ToastInput | null {
  switch (outcome.kind) {
    case 'undone': {
      const left = outcome.left ?? []
      if (left.length === 0 && outcome.unchecked === undefined) return null
      return {
        kind: 'warning',
        sticky: true,
        title: ui('已撤回这次合并，但有文件要看一下'),
        text: [
          ui('主文件夹的 {0} 回到了合并之前，worktree 里的提交没有动。', target),
          ...(left.length > 0 ? [ui('但这些文件没能恢复成合并之前的样子：{0}。它们可能正被别的程序打开着。应用没有动它们：关掉那个程序以后，在主文件夹里用 git status 看一下。', named(left))] : []),
          ...uncheckedLine(outcome.unchecked)
        ].join('\n')
      }
    }
    case 'moved':
      return { kind: 'warning', sticky: true, title: ui('这次合并不能撤回了'), text: ui('主文件夹已经不在这次合并停下的地方：之后有了新的提交，或者换到了别的 git 分支。') }
    case 'blocked': {
      const detail = outcome.detail || ui('（没有说明）')
      const left = outcome.left ?? []
      const said =
        left.length > 0
          ? ui('这次合并没有撤回：git 中途停下了，主文件夹还在合并之后的提交上。但停下之前，git 已经改动了这些文件（改回合并之前的样子，或者删掉了）：{0}。应用没有再动它们。可能有文件正被别的程序打开着：关掉那个程序以后，在主文件夹里用 git status 看一下；这些改动还在的话，再点「撤回」可能会被它们挡住。git 的说明：{1}', named(left), detail)
          : ui('主文件夹里有未提交的改动挡着。git 的说明：{0}', detail)
      return { kind: 'warning', sticky: true, title: ui('没有撤回'), text: [said, ...uncheckedLine(outcome.unchecked)].join('\n') }
    }
    case 'inTheWay':
      return {
        kind: 'warning',
        sticky: true,
        title: ui('没有撤回'),
        text: ui('撤回要用到主文件夹里的这些位置，但那里已经有没提交到这个仓库的内容，或者看不出是什么：{0}。末尾带 / 的是整个文件夹。撤回的话，git 可能会直接覆盖或删掉它们；如果挡着的是链接，还可能清空它指向的文件夹。先把它们移走或改名，再撤回。', named(outcome.files, ui('个')))
      }
    case 'linked':
      return {
        kind: 'warning',
        sticky: true,
        title: ui('没有撤回'),
        text: ui('撤回要在主文件夹的这些文件夹里恢复或删除文件，但它们其实是链接：{0}。{1}再撤回。', named(outcome.folders, ui('个')), ui(LINKED_FOLDER))
      }
  }
}

/**
 * The switch in the bar above the message box of a new chat, right of its folder, for a folder
 * that is a repository: on, the chat works in a worktree of that name, which is made as its
 * first message is sent. The name is proposed and can be changed.
 */
export function WorktreeSwitch({
  repo,
  on,
  name,
  onToggle,
  onName
}: {
  repo: RepoInfo
  on: boolean
  /** The name of the worktree to be made. */
  name: string
  onToggle: (on: boolean) => void
  onName: (name: string) => void
}) {
  /** What is being typed as the name; null while it is not being changed. */
  const [draft, setDraft] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const editing = draft !== null
  useEffect(() => {
    if (!editing) return
    inputRef.current?.focus({ preventScroll: true })
    inputRef.current?.select()
  }, [editing])

  const taken = repo.taken.includes(name)
  const commit = (): void => {
    const tidy = tidyWorktreeName(draft ?? '')
    setDraft(null)
    // What cannot be a name leaves the one it had.
    if (tidy) onName(tidy)
  }

  const tip = !repo.git
    ? ui('{0}之后就可以使用 worktree。', ui(GIT_MISSING))
    : on
      ? ui('这个会话会在仓库的一个 worktree 里进行：模型改的是仓库的一份副本，做完再合并回来。再点一次关闭。')
      : ui('让这个会话在仓库的一个 worktree 里进行：模型改的是仓库的一份副本，做完再合并回来。')
  return (
    <>
      <button type="button" className="wt-switch" role="switch" aria-checked={on} aria-label={ui('在 worktree 里进行')} data-tip={tip} disabled={!repo.git} onClick={() => onToggle(!on)}>
        <BranchIcon />
        <span>Worktree</span>
        <span className="wt-track" aria-hidden="true" />
      </button>
      {on &&
        (editing ? (
          <input
            ref={inputRef}
            className="wt-name-input"
            value={draft}
            aria-label={ui('worktree 的名字')}
            maxLength={60}
            spellCheck={false}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              // While an IME is composing, Enter confirms its candidate, not the name.
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter') commit()
              if (e.key === 'Escape') setDraft(null)
            }}
          />
        ) : (
          <button
            type="button"
            className="wt-name"
            data-taken={taken ? '' : undefined}
            aria-label={ui('worktree 的名字：{0}，点击修改', name)}
            data-tip={taken ? ui('已经有一个叫 {0} 的 worktree 或 git 分支了，换一个名字。', name) : ui('这个 worktree 的名字，也是它的 git 分支 starbench/… 的名字。点击修改：小写字母、数字和连字符。')}
            onClick={() => setDraft(name)}
          >
            <span>{name}</span>
            {taken ? <WarningIcon /> : <PencilIcon />}
          </button>
        ))}
    </>
  )
}

/**
 * The question before git is run in a repository for the first time: asked when the switch is
 * turned on there. It looks and works like the question about a folder (TrustDialog.tsx), and
 * the no has the keyboard.
 */
export function GitDialog({ folder, onAllow, onCancel }: { folder: string; onAllow: () => Promise<void>; onCancel: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // The question sits on top of everything, so Escape answers it with a no and reaches nothing underneath.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      onCancel()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onCancel])

  const allow = (): void => {
    setBusy(true)
    setError('')
    onAllow().catch((err: unknown) => {
      setBusy(false)
      setError(errorText(err))
    })
  }

  return (
    <div className="overlay">
      <div className="dialog dialog-small" role="alertdialog" aria-modal="true" aria-labelledby="git-title" aria-describedby="git-text">
        <h2 id="git-title">{ui('允许在这个仓库里运行 git 吗？')}</h2>
        <div className="trust-path" data-tip={folder}>
          <FolderIcon />
          <span>{folder}</span>
        </div>
        <p id="git-text" className="plan-text">
          {ui('建立和合并 worktree 要运行 git。git 会照仓库的 .git 文件夹做事：那里可以指定要运行的程序（例如钩子和过滤器），也可以让 git 去用别处的文件。StarBench 每次运行 git 之前都会检查这个文件夹，发现不认识或不安全的内容就不运行，并告诉你是哪一项。这是多一层防护，不能保证挡住所有做法。')}
        </p>
        <p className="hint">{ui('只对你了解来历、而且别人改不了的仓库这样做。之后可以在 设置 → 通用 里收回。')}</p>
        {error && <Notice role="alert">{error}</Notice>}
        <div className="dialog-actions">
          <button type="button" className="btn" autoFocus disabled={busy} onClick={onCancel}>
            {ui('取消')}
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={allow}>
            {ui('允许运行 git')}
          </button>
        </div>
      </div>
    </div>
  )
}

/** How a worktree stands, in a few words for the bar, and at length for whoever asks. */
function stateWords(state: WorktreeState | null): { label: string; tip: string; warn?: true } {
  if (!state) return { label: '', tip: '' }
  if (state.gone) return { label: GONE_LABEL[state.gone], tip: ui('{0}删除这个会话时，如果还留着文件或没合并的提交，会先问你。', GONE_WORDS[state.gone]), warn: true }
  const parts = [ui('未提交：{0} 个文件', state.uncommitted), ui('还没合并的提交：{0} 个', state.ahead), ui('主文件夹有而这里没有的提交：{0} 个', state.behind)]
  if (state.conflicts.length > 0) return { label: ui('有一次合并还没完成（{0} 个文件冲突）', state.conflicts.length), tip: parts.join('\n'), warn: true }
  // Said the same of a worktree nothing was done in yet and of one whose work was all merged: neither has anything to merge.
  if (!hasUnmerged(state)) return { label: ui('没有未合并的改动'), tip: parts.join('\n') }
  // Commits that leave every file as the main folder has it (a clash settled its way) are still commits to merge.
  return { label: state.files.length > 0 ? ui('{0} 个文件有改动', state.files.length) : ui('{0} 个提交还没合并', state.ahead), tip: parts.join('\n') }
}

/**
 * What the bar above the message box says of a conversation that works in a worktree: the
 * repository and the worktree, how many files it has changed, and the button that brings its
 * work into the main folder.
 */
export function WorktreePlace({
  repoName,
  folder,
  info,
  state,
  problem,
  running,
  merging,
  onMerge,
  onAllow
}: {
  /** The repository, by the name its workspace goes by. */
  repoName: string
  /** The folder of the worktree. */
  folder: string
  info: WorktreeInfo
  /** Null until it has been asked for. */
  state: WorktreeState | null
  /** Why it could not be asked for, where it could not: git was not allowed in the repository any more, for one. */
  problem: string
  /** A turn of the conversation is under way. */
  running: boolean
  /** A merge the person asked for is under way. */
  merging: boolean
  onMerge: () => void
  /**
   * There when git may not be run in the repository any more: the person took their yes back in
   * the settings. Nothing can be told or done of the worktree until they give it again, which
   * this asks them for.
   */
  onAllow?: () => void
}) {
  const words: ReturnType<typeof stateWords> = onAllow
    ? { label: ui('这个仓库里现在不能运行 git'), tip: ui('你在设置里收回了允许。worktree 还在，重新允许之后才能查看状态、合并或删除。'), warn: true }
    : problem
      ? { label: ui('看不了 worktree 的状态'), tip: problem, warn: true }
      : stateWords(state)
  const nothing = state !== null && !state.gone && !hasUnmerged(state)
  /** What the button does, or why it cannot be pressed just now. */
  const why = ((): string => {
    if (problem) return ui('看不了 worktree 的状态：{0}', problem)
    if (!state) return ui('正在查看 worktree 的状态…')
    if (state.gone) return ui('{0}，不能合并。', GONE_LABEL[state.gone])
    if (!state.target) return ui('主文件夹不在任何 git 分支上，不能合并。')
    if (running) return ui('这一轮结束后才能合并。')
    if (merging) return ui('正在合并…')
    if (nothing) return ui('这个 worktree 里没有主文件夹还没有的改动。')
    return ui('把这个 worktree 的改动合并进主文件夹的 {0} 分支。没提交的改动会先提交；主文件夹里没提交的改动不会被覆盖。', state.target)
  })()
  const disabled = !state || state.gone !== false || !state.target || running || merging || nothing
  return (
    <>
      <span className="composer-place" data-tip={ui('工作文件夹：{0}\ngit 分支：starbench/{1}', folder, info.name)}>
        <FolderIcon />
        <span>{repoName}</span>
        <span className="wt-sep" aria-hidden="true">
          ›
        </span>
        <BranchIcon />
        <span className="wt-place-name">{info.name}</span>
      </span>
      {words.label && (
        <span className="wt-state" data-warn={words.warn ? '' : undefined} data-tip={words.tip}>
          {words.label}
        </span>
      )}
      {onAllow ? (
        <button type="button" className="wt-merge" data-tip={ui('重新允许 StarBench 在这个仓库里运行 git。')} onClick={onAllow}>
          {ui('允许运行 git…')}
        </button>
      ) : (
        <button type="button" className="wt-merge" disabled={disabled} data-tip={why} onClick={onMerge}>
          <MergeIcon />
          {merging ? ui('正在合并…') : ui('合并到 {0}', state?.target ?? ui('主文件夹'))}
        </button>
      )}
    </>
  )
}

const CHANGE_WORDS: Record<ChangedFile['change'], string> = { get added() { return ui('新') }, get modified() { return ui('改') }, get deleted() { return ui('删') } }

/**
 * The record a merge leaves in the conversation, at the end of the turn it was made in: what was
 * merged where, the files on request, and the way to take it back. Once taken back it says so,
 * and offers nothing.
 */
export function MergeLine({
  record,
  now,
  focus,
  faded,
  onUndo
}: {
  record: MergeRecord
  now: number
  /**
   * Not 0 for the record the person asked to see, from the notice in the corner: it opens and
   * comes into view. The number counts the askings, so that asking again brings it into view again.
   */
  focus: number
  faded: boolean
  onUndo: (record: MergeRecord) => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const rowRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!focus) return
    setOpen(true)
    rowRef.current?.scrollIntoView({ block: 'center' })
  }, [focus])

  if (record.undone !== undefined) {
    return (
      <div ref={rowRef} className={`msg wt-record wt-record-undone${faded ? ' faded' : ''}`}>
        <div className="wt-record-line">
          <ResetIcon />
          <span className="wt-record-words">
            {ui('已撤回这次合并')}
            <span className="hint" data-tip={ui('撤回于 {0}', whenExact(record.undone))}>
              {uiNodes('{0} 回到合并之前 · {1}', record.target, whenText(record.undone, now))}
            </span>
          </span>
        </div>
      </div>
    )
  }
  const more = record.fileCount - record.files.length
  return (
    <div ref={rowRef} className={`msg wt-record${faded ? ' faded' : ''}`}>
      <div className="wt-record-line">
        <MergeIcon />
        <span className="wt-record-words">
          {uiNodes('已合并到 {0}', record.target)}
          <span className="hint" data-tip={ui('合并于 {0}', whenExact(record.at))}>
            {uiNodes('{0} 个文件，{1} 个提交 · {2}', record.fileCount, record.commits, whenText(record.at, now))}
          </span>
        </span>
        <button type="button" className="btn btn-small" aria-expanded={open} onClick={() => setOpen((shown) => !shown)}>
          {open ? ui('收起') : ui('查看')}
        </button>
        <button
          type="button"
          className="btn btn-small"
          disabled={busy}
          data-tip={ui('把主文件夹退回这次合并之前。worktree 里的提交不动，之后还可以再合并。')}
          onClick={() => {
            setBusy(true)
            void onUndo(record).finally(() => setBusy(false))
          }}
        >
          {ui('撤回')}
        </button>
      </div>
      {open && (
        <div className="wt-files">
          {record.files.map((file) => (
            <div key={file.path} className="wt-file">
              <span className={`wt-file-change wt-file-${file.change}`}>{CHANGE_WORDS[file.change]}</span>
              <span className="wt-file-path">{file.path}</span>
            </div>
          ))}
          {more > 0 && <div className="wt-file wt-file-more">{uiNodes('… 还有 {0} 个文件', more)}</div>}
        </div>
      )}
    </div>
  )
}

/** What the question before a deletion says: its title, its text, what else there is to know and to do, and the yes. */
export interface DiscardWords {
  title: string
  text: string
  note?: string
  hint?: string
  yes: string
}

/** Those words for a conversation, by what keeps its worktree from going unasked. */
export function discardWords(name: string, kept: Kept): DiscardWords {
  if (kept.kind === 'unchecked') return uncheckedWords(kept, [name])
  if (kept.kind === 'locked') {
    return {
      title: ui('解锁并删除这个 worktree 吗？'),
      text: ui('worktree「{0}」被你用 git worktree lock 锁住了{1}。里面没有还没合并的改动。删除会话会把它解锁，再连同它的 git 分支一起删掉。', name, kept.reason ? ui('（当时写的原因：{0}）', kept.reason) : ''),
      yes: ui('解锁并删除')
    }
  }
  if (kept.kind === 'left') {
    // Files that git cannot tell from changes any more: said for what they are, and not counted as changes.
    const commits = kept.commits > 0 ? ui('；它的 git 分支上还有 {0} 个还没合并的提交', kept.commits) : ''
    return {
      title: ui('连同 worktree 一起删除吗？'),
      text: ui('worktree「{0}」已经失效，但它的文件夹里还留着 {1}，git 已经分不出其中哪些是还没提交的改动{2}。删除会话会把{3}一并删掉，不能恢复。', name, leftFiles(kept.files), commits, kept.commits > 0 ? ui('文件夹和这个分支') : ui('这个文件夹连同里面的文件')),
      yes: kept.commits > 0 ? ui('删除并丢弃文件和提交') : ui('删除并丢弃这些文件')
    }
  }
  const changed = kept.files + kept.commits > 0
  const work = changed ? ui('里有还没合并的改动：{0} 个文件，{1} 个提交。{2}{3}', kept.files, kept.commits, unseenText(kept.unseen), missedText(kept.missed)) : ''
  const modules = kept.modules ? `${changed ? ui('里面还有') : ui('里有')}${ui(MODULES_HELD)}` : ''
  // Commits that refs of the worktree alone may name, which are not counted where git keeps refs in a table: right after its name, or after what else is said.
  const uncounted = kept.uncounted ? ui(changed || modules ? REFS_UNCOUNTED_TOO : REFS_UNCOUNTED) : ''
  return {
    title: ui('连同 worktree 一起删除吗？'),
    text: ui('worktree「{0}」{1}{2}删除会话会把它们一并丢弃，{3}不能恢复。', name, work, `${modules}${uncounted}`, modules && ui('包括子模块自己的改动和提交，')),
    yes: changed ? ui('删除并丢弃改动') : ui('删除并丢弃这些内容')
  }
}

/**
 * The question before a conversation is deleted whose worktree holds what deleting would throw
 * away: work the main folder does not have, or files left in what was a worktree, which git
 * cannot tell from changes any more. Asked only then, of a worktree the person locked themselves
 * (`git worktree lock`), which is their word that it stays, and where nobody can tell what it
 * holds (`Unchecked`), once for all the conversations of a workspace; a worktree with nothing of
 * its own goes with its conversation unasked. The no has the keyboard.
 */
export function DiscardDialog({
  words,
  onDiscard,
  onCancel
}: {
  words: DiscardWords
  onDiscard: () => Promise<void>
  onCancel: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      onCancel()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onCancel])

  const discard = (): void => {
    setBusy(true)
    setError('')
    onDiscard().catch((err: unknown) => {
      setBusy(false)
      setError(errorText(err))
    })
  }

  return (
    <div className="overlay">
      <div className="dialog dialog-small" role="alertdialog" aria-modal="true" aria-labelledby="discard-title" aria-describedby="discard-text discard-note discard-hint">
        <h2 id="discard-title">{words.title}</h2>
        <p id="discard-text" className="plan-text">
          {words.text}
        </p>
        {words.note && (
          <p id="discard-note" className="plan-text">
            {words.note}
          </p>
        )}
        {words.hint && (
          <p id="discard-hint" className="hint">
            {words.hint}
          </p>
        )}
        {error && <Notice role="alert">{error}</Notice>}
        <div className="dialog-actions">
          <button type="button" className="btn" autoFocus disabled={busy} onClick={onCancel}>
            {ui('取消')}
          </button>
          <button type="button" className="btn wt-danger" disabled={busy} onClick={discard}>
            {words.yes}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Whether a name can be used for a new worktree in a repository: it reads like one, and none there has it. */
export const nameIsFree = (repo: RepoInfo, name: string): boolean => isWorktreeName(name) && !repo.taken.includes(name)
