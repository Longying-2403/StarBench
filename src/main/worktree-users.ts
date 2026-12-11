// Which other conversation works in a worktree. Asked before one is taken away with its
// conversation (worktrees.ts): as long as another conversation says that it works there, it stays.
//
// A conversation says which worktree is its own by the folder of the repository and a name. That
// is a place, and not one worktree for good. Once a repository is deleted and made anew at the
// same place, or a worktree is taken away by hand, its git branch with it, the name is free again,
// and a new conversation can be given it. Then that one and the old one name the same place, and
// what lies there is the new one's. Not even the commit it began at tells the two apart: they can
// have begun at the same one. So nobody tries to. Nothing is lost by a worktree that stays until
// the last of them goes.
//
// A conversation counts whether it is archived or not. So does one that does not say that it works
// in a worktree, but whose folder is one: a build of before the worktrees leaves that out when it
// saves the conversation. The worktree does not go with such a conversation, which is told of it
// (`folderOnly`). What cannot be told is never taken for a no: nothing is deleted then, and the
// person is told what stands in the way.
//
// Nothing in this file depends on Electron.

import { ui } from '../shared/ui-text.ts'
import { userText, worktreeFolder, worktreeOfFolder } from '../shared/worktree.ts'
import type { TreeUser, WorktreeInfo } from '../shared/worktree.ts'
import { Explained } from './git.ts'
import { samePlace, staysWith } from './real-path.ts'

type Tree = Pick<WorktreeInfo, 'repo' | 'name'>

/** A conversation, as far as it tells which worktree it works in. */
export interface TreeWorker {
  id: string
  title: string
  archived?: boolean
  /** The folder it works in. */
  workspace: string
  worktree?: Tree
}

/** A file that a conversation is kept in, where it does not read as one. `text` is what it holds, and null where it cannot be read. */
export interface UnreadSession {
  file: string
  text: string | null
}

export interface TreeUse {
  /** Every conversation there is, those that are just beginning among them. */
  workers: readonly TreeWorker[]
  unread: readonly UnreadSession[]
  /**
   * Every path that the folder of a repository goes by, such as the one it was opened by and the one
   * where it lies. Null where nobody can tell where it lies. With `near`, only whether it is the one
   * that goes by those paths is asked: nobody goes to another computer that none of them is on.
   */
  pathsOf(repo: string, near?: readonly string[]): Promise<readonly string[] | null>
  windows: boolean
}

/**
 * Whether what does not read as a conversation names a worktree, or its folder, as one does in its
 * file. A name has no sign in it that a pattern reads as another.
 */
const namesTree = (text: string, name: string): boolean => new RegExp(`"name"\\s*:\\s*"${name}"|worktrees[\\\\/]+${name}[\\\\/]*"`, 'i').test(text)

/** Another conversation may work in the same worktree: nobody can tell where `at`, the repository of one of the two, lies. */
function notTold(worker: TreeWorker, name: string, at: string): Explained {
  return new Explained(
    `Nothing was deleted: the conversation "${worker.title}" works in a worktree of the same name (${name}), and nobody can tell whether it is the same one, as there is a link on the way to ${at}, and where that leads cannot be told. Delete that conversation first, or take the link away, and delete again.`,
    ui('还什么都没删：{0}的 worktree 也叫「{1}」，但去 {2} 的路上有一个链接，看不出通向哪里，所以不知道它们用的是不是同一个 worktree。先删除那个会话，或者去掉那个链接，再删除一次。', userText(worker), name, at)
  )
}

/** So may one whose file cannot be read. */
function notRead(file: string, name: string): Explained {
  return new Explained(
    `Nothing was deleted: the file of a conversation cannot be read (${file}), so nobody can tell whether that one works in the worktree "${name}" as well. Try again. Where that does not help, move the file away, and delete again.`,
    ui('还什么都没删：有一个会话的文件现在读不出来（{0}），看不出那个会话是不是也在用 worktree「{1}」。稍后再试一次；如果还是不行，把这个文件移到别处，再删除。', file, name)
  )
}

/**
 * A conversation that works in the worktree that `info` tells of, other than those of `leaving`,
 * by their ids. Null where there is none. Throws where none is known to, and one may.
 */
export async function treeUser(info: Tree, leaving: readonly string[], use: TreeUse): Promise<TreeUser | null> {
  const { windows } = use
  const folder = worktreeFolder(info.repo, info.name, windows)
  const told = ({ id, title, archived, worktree }: TreeWorker): TreeUser => ({ id, title, ...(archived ? { archived: true } : {}), ...(worktree ? {} : { folderOnly: true }) })
  // Those that say that it is a worktree first: it goes with the last of them.
  const workers = use.workers.filter(({ id }) => !leaving.includes(id)).sort((a, b) => Number(!a.worktree) - Number(!b.worktree))
  /** Those that work in a worktree of the same name, whose repository goes by another path. */
  const maybe: { worker: TreeWorker; repo: string }[] = []
  for (const worker of workers) {
    const repos = [worker.worktree, worktreeOfFolder(worker.workspace, windows)].flatMap((tree) => (tree?.name === info.name ? [tree.repo] : []))
    // The folder alone as well: on Windows it is the same in letters of either case, which no name of the app's has.
    if (samePlace(worker.workspace, folder, windows) || repos.some((repo) => samePlace(repo, info.repo, windows))) return told(worker)
    for (const repo of new Set(repos)) maybe.push({ worker, repo })
  }

  // One repository can go by several paths: by way of a link, or by a drive letter that stands for a
  // folder. Mostly these are others, as the names go by the day.
  const own = maybe.length > 0 ? await use.pathsOf(info.repo) : []
  // Nobody goes to another computer for this, unless one of its own paths is on that one as well.
  const others = maybe.filter(({ repo }) => !own || staysWith(repo, own, windows))
  // Each once, and all at the same time: a drive that is not connected can take a while to say so.
  const paths = new Map<string, readonly string[] | null>()
  if (own) await Promise.all([...new Set(others.map(({ repo }) => repo))].map(async (repo) => paths.set(repo, await use.pathsOf(repo, own))))
  let doubt: Explained | undefined
  for (const { worker, repo } of others) {
    const theirs = paths.get(repo)
    if (theirs?.some((one) => own?.some((other) => samePlace(one, other, windows)))) return told(worker)
    if (!theirs) doubt ??= notTold(worker, info.name, own ? repo : info.repo)
  }
  const unread = use.unread.find(({ text }) => text === null || namesTree(text, info.name))
  if (unread) doubt ??= notRead(unread.file, info.name)
  if (doubt) throw doubt
  return null
}
