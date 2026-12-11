// The repository on GitHub that a folder is a clone of, read from the clone's own settings. Git
// itself is not run: a folder's settings can make git run programs of their choosing, and all
// that is wanted here is one line of a small text file.

import fs from 'node:fs/promises'
import path from 'node:path'
import { originRepo } from '../shared/github.ts'
import type { GitHubRepo } from '../shared/github.ts'
import { worktreeOfFolder } from '../shared/worktree.ts'
import { foldersTo, linkAmong } from './git.ts'
import { realPlace } from './real-path.ts'

/** A clone's settings are a few lines; a file larger than this is not read. */
const CONFIG_MAX = 256 * 1024

/**
 * A small file, or null. It is looked for without going to another computer than `home` is on
 * (real-path.ts): an unpacked folder can hold a `.git` that leads to one, and this is asked of
 * the folder of a conversation without anybody pressing anything.
 */
async function readSmall(file: string, home: string): Promise<string | null> {
  const real = await realPlace(file, home)
  if (real === null) return null
  const stat = await fs.stat(real)
  if (!stat.isFile() || stat.size > CONFIG_MAX) return null
  return fs.readFile(real, 'utf8')
}

/**
 * The repository on GitHub that `folder` is a clone of, by what its settings name as the origin;
 * null for a folder that is no clone, or whose origin is elsewhere. Only whose repository it is
 * and its name leave this function: an address in the settings may carry a token.
 *
 * In a worktree, and in a module of another repository, `.git` is a file that names the folder
 * where git keeps this one's things, and that folder may name the one the settings are in.
 */
export async function githubRepoOf(folder: string): Promise<GitHubRepo | null> {
  try {
    // A worktree that has come to lie behind a link is somewhere else by now, and not looked into.
    if (worktreeOfFolder(folder, process.platform === 'win32') && (await linkAmong(foldersTo(folder)))) return null
    const home = await fs.realpath(folder)
    let dir = await realPlace(path.join(home, '.git'), home)
    if (dir === null) return null
    if ((await fs.stat(dir)).isFile()) {
      const named = /^gitdir:\s*(.+)$/m.exec((await readSmall(dir, home)) ?? '')
      if (!named) return null
      dir = path.resolve(home, named[1].trim())
      const common = await readSmall(path.join(dir, 'commondir'), home).catch(() => null)
      if (common?.trim()) dir = path.resolve(dir, common.trim())
    }
    const config = await readSmall(path.join(dir, 'config'), home)
    return config === null ? null : originRepo(config)
  } catch {
    return null
  }
}
