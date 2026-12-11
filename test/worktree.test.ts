// A worktree of the app's: how it is named, where it lies, how what git tells of it is read, and
// what git is started with. Git itself is not run here, but in test/worktrees*.test.ts.

import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { gitEnv, gitProgram } from '../src/main/git.ts'
import { system32 } from '../src/main/program-path.ts'
import {
  EXCLUDE_LINE,
  LEFT_COUNTED,
  branchOf,
  checkedAgainText,
  hasUnmerged,
  isWorktreeName,
  leftFiles,
  missedText,
  unseenText,
  leftNotice,
  projectFolder,
  readNameStatus,
  readRenames,
  readStatus,
  readWorktreeList,
  suggestWorktreeName,
  tidyWorktreeName,
  uncheckedText,
  uncheckedWords,
  worktreeFolder,
  worktreeOfFolder,
  worktreesFolder
} from '../src/shared/worktree.ts'
import type { LeftTree, Unchecked } from '../src/shared/worktree.ts'

const windowsOnly = { skip: process.platform === 'win32' ? false : 'Windows only' }

test('a worktree is named with small letters, digits and hyphens', () => {
  for (const name of ['a', '1125-1', 'fix-rail', 'x9', 'a'.repeat(40)]) assert.equal(isWorktreeName(name), true, name)
  for (const name of ['', '-a', 'a-', 'A', 'fix rail', 'a/b', 'a.b', '..', '修复', 'a'.repeat(41), 'nul', 'con', 'com1', 'lpt9', 42, null, undefined]) {
    assert.equal(isWorktreeName(name), false, String(name))
  }
  // A name that only begins like one of the devices of Windows is a name like any other.
  assert.equal(isWorktreeName('console'), true)
  assert.equal(isWorktreeName('nul-1'), true)
})

test('what the person typed is made into a name where that can be done', () => {
  assert.equal(tidyWorktreeName('Fix Rail'), 'fix-rail')
  assert.equal(tidyWorktreeName('  usage_page.v2  '), 'usage-page-v2')
  assert.equal(tidyWorktreeName('a//b\\\\c'), 'a-b-c')
  assert.equal(tidyWorktreeName('--x--y--'), 'x-y')
  // Cut to what a name may hold, with no hyphen left at the end.
  assert.equal(tidyWorktreeName(`${'a'.repeat(39)}-bcd`), 'a'.repeat(39))
  // Nothing of it can stand in a name.
  for (const text of ['', '   ', '修复导轨', '---', 'NUL']) assert.equal(tidyWorktreeName(text), '', text)
})

test('a name is proposed from the day, with a number none of that day has', () => {
  const day = new Date(2026, 10, 25, 9, 30)
  assert.equal(suggestWorktreeName([], day), '1125-1')
  assert.equal(suggestWorktreeName(['1125-1', '1125-2', 'fix-rail'], day), '1125-3')
  assert.equal(suggestWorktreeName(['1125-2'], day), '1125-1')
  assert.equal(suggestWorktreeName([], new Date(2027, 0, 3)), '0103-1')
  assert.equal(isWorktreeName(suggestWorktreeName([], day)), true)
})

test('a worktree lies in a folder of the app inside its repository, and its git branch says whose it is', () => {
  assert.equal(branchOf('1125-1'), 'starbench/1125-1')
  assert.equal(worktreesFolder('D:\\Projects\\App\\', true), 'D:\\Projects\\App\\.starbench\\worktrees')
  assert.equal(worktreeFolder('D:\\Projects\\App', '1125-1', true), 'D:\\Projects\\App\\.starbench\\worktrees\\1125-1')
  assert.equal(worktreeFolder('/home/me/app/', 'fix', false), '/home/me/app/.starbench/worktrees/fix')
  // Git is told to leave the whole folder alone, from the root of the repository only.
  assert.equal(EXCLUDE_LINE, '/.starbench/')
})

test('the path of a worktree tells which repository it is of, and nothing else passes for one', () => {
  assert.deepEqual(worktreeOfFolder('D:\\Projects\\App\\.starbench\\worktrees\\1125-1', true), { repo: 'D:\\Projects\\App', name: '1125-1' })
  // Windows does not mind the case of a name, nor which way the separators lean.
  assert.deepEqual(worktreeOfFolder('D:/Projects/App/.StarBench/Worktrees/fix/', true), { repo: 'D:\\Projects\\App', name: 'fix' })
  assert.deepEqual(worktreeOfFolder('/home/me/app/.starbench/worktrees/fix', false), { repo: '/home/me/app', name: 'fix' })
  for (const folder of [
    'D:\\Projects\\App',
    'D:\\Projects\\App\\.starbench\\worktrees',
    'D:\\Projects\\App\\.starbench\\worktrees\\Not A Name',
    'D:\\Projects\\App\\.starbench\\other\\fix',
    'D:\\Projects\\App\\worktrees\\fix',
    '.starbench\\worktrees\\fix',
    ''
  ]) {
    assert.equal(worktreeOfFolder(folder, true), null, folder)
  }
  // Elsewhere a backslash is a letter of a name like any other, and case tells names apart.
  assert.equal(worktreeOfFolder('/home/me/app/.StarBench/worktrees/fix', false), null)
  for (const [repo, name, windows] of [['D:\\Projects\\App', '1125-1', true], ['/srv/app', 'fix', false]] as const) {
    assert.deepEqual(worktreeOfFolder(worktreeFolder(repo, name, windows), windows), { repo, name })
  }
})

test('a conversation in a worktree belongs to the repository in the list', () => {
  assert.equal(projectFolder({ workspace: 'D:\\App' }), 'D:\\App')
  assert.equal(projectFolder({ workspace: 'D:\\App\\.starbench\\worktrees\\fix', worktree: { repo: 'D:\\App' } }), 'D:\\App')
})

test('the state of a folder is read from what git lists of it', () => {
  // Two letters, a space and the path; the entries end with a NUL, and so does the list.
  const listed = [' M src/a.ts', '?? 新 文件.txt', 'A  added.ts', ' D gone.ts', 'D  staged-gone.ts', 'MM both.ts', 'UU clash.ts', 'AA twice.ts', 'DU theirs.ts', ''].join('\0')
  assert.deepEqual(readStatus(listed), [
    { path: 'src/a.ts', change: 'modified' },
    { path: '新 文件.txt', change: 'added' },
    { path: 'added.ts', change: 'added' },
    { path: 'gone.ts', change: 'deleted' },
    { path: 'staged-gone.ts', change: 'deleted' },
    { path: 'both.ts', change: 'modified' },
    // Of a file in conflict, how the two sides stand is kept: only where both changed or added it can it hold marks.
    { path: 'clash.ts', change: 'modified', conflict: true, sides: 'UU' },
    { path: 'twice.ts', change: 'modified', conflict: true, sides: 'AA' },
    { path: 'theirs.ts', change: 'modified', conflict: true, sides: 'DU' }
  ])
  assert.deepEqual(readStatus(''), [])
})

test('what two commits differ in is read from a list of letters and names', () => {
  assert.deepEqual(readNameStatus(['M', 'src/a.ts', 'A', '新 文件.txt', 'D', 'gone.ts', 'T', 'kind.ts', ''].join('\0')), [
    { path: 'src/a.ts', change: 'modified' },
    { path: '新 文件.txt', change: 'added' },
    { path: 'gone.ts', change: 'deleted' },
    { path: 'kind.ts', change: 'modified' }
  ])
  assert.deepEqual(readNameStatus(''), [])
})

test('the renames between two commits are read by the name before and the name after', () => {
  // As git writes them with -z: a rename is its letter with how alike the files are, then both names.
  assert.deepEqual(readRenames(['R100', 'art/pic.bin', 'img/pic.bin', 'R087', '旧 名字.txt', '新 名字.txt', ''].join('\0')), [
    { from: 'art/pic.bin', to: 'img/pic.bin' },
    { from: '旧 名字.txt', to: '新 名字.txt' }
  ])
  // Among other changes, each of which names one path; a copy names two and is none.
  assert.deepEqual(readRenames(['M', 'a.txt', 'R090', 'b.txt', 'c.txt', 'C075', 'd.txt', 'e.txt', 'D', 'R.txt', 'R100', 'f.txt', 'g.txt', ''].join('\0')), [
    { from: 'b.txt', to: 'c.txt' },
    { from: 'f.txt', to: 'g.txt' }
  ])
  assert.deepEqual(readRenames(''), [])
  // A list that breaks off in the middle of a rename tells none for it.
  assert.deepEqual(readRenames(['R100', 'only.txt'].join('\0')), [])
})

test('the worktrees git knows are read with their locks, and with the commit of each that is on no git branch', () => {
  const lines = [
    ...['worktree D:/Projects/App', 'HEAD 1111', 'branch refs/heads/main', ''],
    ...['worktree D:/Projects/App/.starbench/worktrees/fix', 'HEAD 2222', 'branch refs/heads/starbench/fix', 'locked', ''],
    ...['worktree E:/on a stick/新 文件夹', 'HEAD 3333', 'detached', 'locked mine, to keep', 'prunable gitdir file points to non-existent location', ''],
    ...['worktree E:/blank at the end ', 'HEAD 4444', 'branch refs/heads/locked', 'prunable', ''],
    ...['worktree /srv/bare', 'bare', ''],
    // Git could read neither of the first two. The third is on a branch without a commit.
    ...['worktree /srv/held', 'HEAD 0000', ''],
    ...['worktree /srv/lost', 'HEAD 0000', 'detached', ''],
    ...['worktree /srv/new', 'HEAD 0000', 'branch refs/heads/new', ''],
    ...['worktree /srv/none', '']
  ]
  const known = [
    { path: 'D:/Projects/App', lock: null, head: null },
    { path: 'D:/Projects/App/.starbench/worktrees/fix', lock: '', head: null },
    { path: 'E:/on a stick/新 文件夹', lock: 'mine, to keep', head: '3333' },
    { path: 'E:/blank at the end ', lock: null, head: null },
    { path: '/srv/bare', lock: null, head: null },
    { path: '/srv/held', lock: null, head: '' },
    { path: '/srv/lost', lock: null, head: '' },
    { path: '/srv/new', lock: null, head: null },
    { path: '/srv/none', lock: null, head: '' }
  ]
  // With -z every line ends with a NUL, and as a line where git does not know that.
  for (const end of ['\0', '\n'] as const) assert.deepEqual(readWorktreeList(lines.map((line) => line + end).join(''), end), known)
  // A path or a word of more than one line is in one piece with -z.
  assert.deepEqual(readWorktreeList(['worktree /srv/a\nlocked', 'locked one\nlocked two', '', ''].join('\0'), '\0'), [{ path: '/srv/a\nlocked', lock: 'one\nlocked two', head: '' }])
  for (const none of ['', '\0', 'locked\0locked mine\0']) assert.deepEqual(readWorktreeList(none, '\0'), [])
  // On lines, git writes what could be taken for something else in quotes. With -z, nothing is.
  const written: [string, string][] = [
    ['"one\\ntwo"', 'one\ntwo'],
    ['"\\"mine\\" \\\\ \\\\n"', '"mine" \\ \\n'],
    ['"他说 \\"留着\\"\\001\\t."', '他说 "留着"\u0001\t.'],
    ['mine "and" theirs \\n', 'mine "and" theirs \\n'],
    ['"', '"'],
    ['""', '']
  ]
  for (const [line, lock] of written) {
    assert.deepEqual(readWorktreeList(`worktree /srv/a\nlocked ${line}\n\n`, '\n'), [{ path: '/srv/a', lock, head: '' }], line)
    assert.deepEqual(readWorktreeList(`worktree /srv/a\0locked ${line}\0\0`, '\0'), [{ path: '/srv/a', lock: line, head: '' }], line)
  }
})

test('a worktree holds work of its own while something is changed or committed there', () => {
  assert.equal(hasUnmerged({ uncommitted: 0, ahead: 0 }), false)
  assert.equal(hasUnmerged({ uncommitted: 2, ahead: 0 }), true)
  assert.equal(hasUnmerged({ uncommitted: 0, ahead: 1 }), true)
})

test('the files left in what was a worktree are said by their number, and as at least as many where the count stopped', () => {
  assert.equal(leftFiles(1), '1 个文件')
  assert.equal(leftFiles(LEFT_COUNTED - 1), '999 个文件')
  assert.equal(leftFiles(LEFT_COUNTED), '1000 个以上的文件')
  // Of files that git was told not to look at, it is said that there are some, and nothing otherwise.
  assert.match(unseenText(2), /^其中 2 个文件已标记为不让 git 检查改动（assume-unchanged 或 skip-worktree）：.*。$/)
  for (const none of [undefined, 0]) assert.equal(unseenText(none), '')
  assert.match(missedText({ files: 2, first: 'notes./a.txt' }), /^其中 2 个 git 看不到，比如「notes\.\/a\.txt」。可能是.*应用的状态里没有它们，合并也不会带上。$/)
  assert.equal(missedText(undefined), '')
})

test('where nobody can tell what a worktree holds, the question says why, what a yes does, and how it can be told after all', () => {
  const repo = 'D:\\Projects\\App'
  const because: Record<Unchecked['why'], [why: RegExp, instead: RegExp]> = {
    missing: [/现在找不到它的仓库：D:\\Projects\\App。仓库可能被删掉、改了名字或者移走了，也可能是所在的磁盘或网络位置连不上/, /^如果只是磁盘或网络位置没连上，先取消/],
    moved: [/去它的仓库（D:\\Projects\\App）的路上有链接，而你还没有信任它现在通向的位置/, /^如果是你自己移动了仓库，先取消，在这个会话里发一条消息/],
    'no-repo': [/它的仓库（D:\\Projects\\App）已经不是原来的 git 仓库了/, /^如果只是暂时移走了 \.git 或这个文件夹，先取消/]
  }
  for (const [why, [said, instead]] of Object.entries(because) as [Unchecked['why'], [RegExp, RegExp]][]) {
    const unchecked: Unchecked = { kind: 'unchecked', why, repo }
    const one = uncheckedWords(unchecked, ['fix'])
    assert.deepEqual([one.title, one.yes], ['只删除这个会话吗？', '只删除会话'])
    assert.ok(one.text.startsWith('这个会话在 worktree「fix」里进行，但'), one.text)
    assert.match(one.text, said)
    assert.match(one.text, /\p{Script=Han} worktree 里有没有还没合并的改动。$/u)
    assert.match(one.hint, instead)
    // What a yes does is the same whatever the reason: one conversation goes, and nothing on the disk does.
    assert.equal(
      one.note,
      '确认后只删除这个会话，不能恢复。磁盘上的文件都不会动：worktree 要是还在，会留在仓库里的 .starbench/worktrees/fix，它的 git 分支是 starbench/fix，以后要你自己用 git 处理。'
    )

    // A conversation that is not deleted, where the person was not asked yet: told where they are.
    const told = uncheckedText(unchecked, 'fix')
    assert.ok(told.includes(repo) && told.includes(' worktree「fix」'), told)
    assert.ok(told.endsWith('从这个会话自己的菜单里删除它：那里会问你要不要只删除会话。'), told)
  }

  // Once for all that go with a workspace: how many work in a worktree, the first few of those, and how many go in all.
  const all = uncheckedWords({ kind: 'unchecked', why: 'missing', repo }, ['a', 'b'], 7)
  assert.deepEqual([all.title, all.yes], ['删除工作区和里面的会话吗？', '删除工作区和会话'])
  assert.ok(all.text.startsWith('这个工作区里有 2 个会话在 worktree 里进行（「a」「b」），但现在找不到它们的仓库：'), all.text)
  assert.match(all.text, /没法检查这些 worktree 里有没有还没合并的改动。$/)
  assert.match(all.note, /^确认后只删除工作区和它列出的 7 个会话，不能恢复。.*会留在仓库里的 \.starbench\/worktrees，它们的 git 分支叫 starbench\/名字，/)
  assert.match(uncheckedWords({ kind: 'unchecked', why: 'moved', repo }, ['a'], 1).hint, /在其中一个会话里发一条消息/)
  const many = uncheckedWords({ kind: 'unchecked', why: 'no-repo', repo }, ['a', 'b', 'c', 'd', 'e', 'f'], 6)
  assert.match(many.text, /6 个会话在 worktree 里进行（「a」「b」「c」「d」「e」 等）/)

  // A yes to leaving a worktree that can be looked at again by then.
  assert.equal(checkedAgainText('fix'), '这个会话的仓库现在又能检查了，所以什么都没有删除。先取消，再删除一次，应用会照常检查 worktree「fix」。')
  assert.ok(checkedAgainText('fix', '导轨的滚动').startsWith('会话“导轨的滚动”的仓库现在又能检查了'))
})

test('where a worktree stays for another conversation, the person is told which one, and when it goes', () => {
  const left = (name: string, by: Partial<LeftTree['by']> = {}): LeftTree => ({ name, by: { id: 'other', title: '导轨的滚动', ...by } })
  const goes = '用它的会话都删除之后，worktree 才会一起删掉，里面有还没合并的改动时会先问你。'
  const only = '也在用它，所以这次只删除了会话，没有动 worktree 和它的 git 分支。'
  assert.deepEqual(leftNotice([left('fix')]), { title: 'worktree「fix」还留着', text: `会话“导轨的滚动”${only}${goes}` })
  assert.equal(leftNotice([left('fix', { archived: true })]).text, `会话“导轨的滚动”（已归档）${only}${goes}`)
  assert.equal(leftNotice([left('fix', { id: '', title: '' })]).text, `一个正在新建的会话${only}${goes}`)

  // It does not go with a conversation that does not say that it is a worktree.
  const alone = '里没有记下「fix」是 worktree（旧版本的应用保存会话时会漏掉），所以删除那个会话时不会一起删掉它。不再需要它时，在仓库的文件夹里打开终端，用 git worktree remove 删除。'
  assert.equal(leftNotice([left('fix', { folderOnly: true })]).text, `会话“导轨的滚动”${only}会话“导轨的滚动”${alone}`)

  // Several of them, as a workspace was deleted.
  const two = leftNotice([left('a'), left('fix', { title: '旧的', archived: true, folderOnly: true })])
  assert.equal(two.title, 'worktree「a」「fix」还留着')
  const others = '还有别的会话在用它们，例如会话“导轨的滚动”在用「a」，所以这次只删除了会话，没有动 worktree 和它们的 git 分支。'
  assert.equal(two.text, `${others}${goes.replace('它', '它们')}会话“旧的”（已归档）${alone}`)
  assert.equal(leftNotice([left('a'), left('b')]).text, `${others}${goes.replace('它', '它们')}`)
  assert.equal(leftNotice(['a', 'b', 'c', 'd', 'e', 'f'].map((name) => left(name))).title, 'worktree「a」「b」「c」「d」「e」 等还留着')
})

test('git is started with nothing that was set for another git, and asks nothing of the person', () => {
  const env = gitEnv({ PATH: 'C:\\Git\\cmd', GIT_DIR: 'C:\\elsewhere\\.git', git_work_tree: 'C:\\elsewhere', GIT_CONFIG_COUNT: '1', GCM_INTERACTIVE: 'always', SSH_ASKPASS: 'ask.exe', LANG: 'zh_CN.UTF-8', HOME: 'C:\\Users\\me' })
  assert.deepEqual(env, {
    PATH: 'C:\\Git\\cmd',
    LANG: 'zh_CN.UTF-8',
    HOME: 'C:\\Users\\me',
    GIT_TERMINAL_PROMPT: '0',
    GIT_EDITOR: ':',
    GIT_SEQUENCE_EDITOR: ':',
    GIT_OPTIONAL_LOCKS: '0',
    LC_ALL: 'C'
  })
  // What a test sets on top stays, whatever its name.
  assert.equal(gitEnv({ GIT_CONFIG_GLOBAL: 'C:\\real' }, { GIT_CONFIG_GLOBAL: 'C:\\scratch' }).GIT_CONFIG_GLOBAL, 'C:\\scratch')
})

test('git is found in PATH by its full path, and nothing in the working folder passes for it', windowsOnly, async (t) => {
  const base = await mkdtemp(path.join(os.tmpdir(), 'starbench git path '))
  const before = process.cwd()
  t.after(async () => {
    process.chdir(before)
    await rm(base, { recursive: true, force: true })
  })
  const bin = path.join(base, 'bin')
  const project = path.join(base, 'project')
  const scripts = path.join(base, 'scripts')
  for (const dir of [bin, project, scripts]) await mkdir(dir)
  // Any program will do as the git of a PATH and as one that a repository brings along.
  await copyFile(system32('whoami.exe'), path.join(bin, 'git.exe'))
  await copyFile(system32('whoami.exe'), path.join(project, 'git.exe'))
  await writeFile(path.join(scripts, 'git.cmd'), '@echo not a program')
  process.chdir(project)

  assert.equal(gitProgram({ PATH: `.;${bin}` })?.toLowerCase(), path.join(bin, 'git.exe').toLowerCase())
  // Windows may write the name of the variable as Path.
  assert.equal(gitProgram({ Path: bin })?.toLowerCase(), path.join(bin, 'git.exe').toLowerCase())
  // A PATH that has no git: the one in the working folder is not taken, nor is a script of that name.
  assert.equal(gitProgram({ PATH: `.;${scripts}` }), null)
  assert.equal(gitProgram({ PATH: '' }), null)
  assert.equal(gitProgram({}), null)
})

test('elsewhere git is started by its name, which is never looked for in the working folder there', () => {
  assert.equal(gitProgram({ PATH: '/usr/bin' }, 'linux'), 'git')
  assert.equal(gitProgram({}, 'darwin'), 'git')
})
