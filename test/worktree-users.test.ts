// Run with: node --test test/worktree-users.test.ts
//
// Which other conversation works in a worktree that is about to be taken away with its own. The
// paths are made up: nothing on this computer is looked at.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Explained } from '../src/main/git.ts'
import { treeUser } from '../src/main/worktree-users.ts'
import type { TreeUse, TreeWorker } from '../src/main/worktree-users.ts'
import { worktreeFolder } from '../src/shared/worktree.ts'

const windowsOnly = { skip: process.platform === 'win32' ? false : 'Windows only' }

/** A repository, as a path of the system the test runs on. */
const at = (...names: string[]): string => (process.platform === 'win32' ? ['D:', ...names].join('\\') : ['', ...names].join('/'))
const windows = process.platform === 'win32'
const REPO = at('Projects', 'App')
const OTHER = at('Projects', 'Other')

/** A conversation in the worktree `name` of a repository. */
const inTree = (id: string, repo = REPO, name = 'fix'): TreeWorker => ({ id, title: `about ${id}`, workspace: worktreeFolder(repo, name, windows), worktree: { repo, name } })
/** One in the same folder that does not say that it is a worktree. */
const inFolder = (id: string, repo = REPO, name = 'fix'): TreeWorker => ({ id, title: `about ${id}`, workspace: worktreeFolder(repo, name, windows) })

/**
 * Asks who works in the worktree `fix` of `REPO`. A repository goes by its own path, and by those
 * of `paths`; null where nobody can tell. `looked` are the repositories that were looked at.
 */
function among(workers: TreeWorker[], paths: Record<string, string[] | null> = {}, unread: TreeUse['unread'] = []) {
  const looked: string[] = []
  const nears: (readonly string[] | undefined)[] = []
  const pathsOf = async (repo: string, near?: readonly string[]): Promise<string[] | null> => {
    looked.push(repo)
    nears.push(near)
    const known = repo in paths ? paths[repo] : []
    return known && [repo, ...known]
  }
  return { looked, nears, ask: (...leaving: string[]) => treeUser({ repo: REPO, name: 'fix' }, leaving, { workers, unread, pathsOf, windows }) }
}

/** Something told to a model in English and to the person in the language of the app. */
const told = (said: RegExp) => (err: unknown): boolean => {
  assert.ok(err instanceof Explained, String(err))
  assert.match(err.message, /^Nothing was deleted: /)
  assert.doesNotMatch(err.message, /\p{Script=Han}/u)
  assert.match(err.told, said)
  return true
}

test('another conversation in the same worktree is told, archived or not, and none that is being deleted', async () => {
  const one = among([inTree('old'), inTree('new'), inTree('other', REPO, 'fix-2'), { id: 'plain', title: 'plain', workspace: REPO }])
  assert.deepEqual(await one.ask('old'), { id: 'new', title: 'about new' })
  assert.deepEqual(await one.ask('new'), { id: 'old', title: 'about old' })
  assert.equal(await one.ask('old', 'new'), null)
  // Nobody is left out unless it is said, whoever asks.
  assert.deepEqual(await one.ask(), { id: 'old', title: 'about old' })
  assert.deepEqual(await among([inTree('old'), { ...inTree('kept'), archived: true }]).ask('old'), { id: 'kept', title: 'about kept', archived: true })
  assert.deepEqual(await among([{ ...inTree('kept'), archived: false }]).ask('old'), { id: 'kept', title: 'about kept' })
  // A chat whose worktree is being made is none of the saved ones yet.
  assert.deepEqual(await among([{ ...inTree(''), title: '' }, inTree('old')]).ask('old'), { id: '', title: '' })
  // Its own path, and other names, settle it: nothing was looked at.
  assert.deepEqual(one.looked, [])
  assert.equal(await among([]).ask('old'), null)
})

test('a conversation counts whose folder is the worktree, though it does not say that it is one, and is told after those that do', async () => {
  assert.deepEqual(await among([inFolder('bare')]).ask('old'), { id: 'bare', title: 'about bare', folderOnly: true })
  assert.deepEqual(await among([{ ...inFolder('bare'), archived: true }, inTree('new')]).ask('old'), { id: 'new', title: 'about new' })
  assert.deepEqual(await among([{ ...inFolder('bare'), archived: true }, inTree('new')]).ask('old', 'new'), { id: 'bare', title: 'about bare', archived: true, folderOnly: true })
  assert.equal(await among([inFolder('bare', REPO, 'fix-2')]).ask('old'), null)
  // The folders around it are none of the worktree's.
  const around = [REPO, worktreeFolder(REPO, 'fix', windows).slice(0, -'fix'.length - 1)]
  assert.equal(await among(around.map((workspace, i) => ({ id: `${i}`, title: 'around', workspace }))).ask('old'), null)
  // Of a repository that goes by another path, as of one that says it.
  assert.deepEqual(await among([inFolder('bare', OTHER)], { [OTHER]: [REPO] }).ask('old'), { id: 'bare', title: 'about bare', folderOnly: true })
})

test('a path written another way is the same one, as Windows takes it', windowsOnly, async () => {
  for (const repo of ['d:\\projects\\APP', 'D:/Projects/App', 'D:\\Projects\\App\\', 'D:\\Projects\\x\\..\\App']) {
    const asked = among([{ id: 'new', title: 'new', workspace: 'E:\\elsewhere', worktree: { repo, name: 'fix' } }])
    assert.deepEqual(await asked.ask('old'), { id: 'new', title: 'new' }, repo)
    assert.deepEqual(asked.looked, [], repo)
  }
  const asked = among([{ id: 'bare', title: 'bare', workspace: 'd:/projects/app/.StarBench/WORKTREES/Fix/' }])
  assert.deepEqual(await asked.ask('old'), { id: 'bare', title: 'bare', folderOnly: true })
  assert.deepEqual(asked.looked, [])
})

test('where letters of either case make two names, they do', async () => {
  const use = { unread: [], windows: false, pathsOf: async (repo: string) => [repo] }
  const worker = (repo: string): TreeWorker => ({ id: 'new', title: 'new', workspace: worktreeFolder(repo, 'fix', false), worktree: { repo, name: 'fix' } })
  assert.equal(await treeUser({ repo: '/srv/app', name: 'fix' }, ['old'], { ...use, workers: [worker('/srv/App')] }), null)
  assert.deepEqual(await treeUser({ repo: '/srv/app', name: 'fix' }, ['old'], { ...use, workers: [worker('/srv/app')] }), { id: 'new', title: 'new' })
})

test('a repository that goes by several paths is the same one by each of them', async () => {
  const real = at('real', 'App')
  const ways: Record<string, string[]>[] = [{ [OTHER]: [REPO] }, { [REPO]: [OTHER] }, { [OTHER]: [real], [REPO]: [real] }]
  for (const paths of ways) {
    const asked = among([inTree('new', OTHER)], paths)
    assert.deepEqual(await asked.ask('old'), { id: 'new', title: 'about new' }, JSON.stringify(paths))
    assert.deepEqual(asked.looked, [REPO, OTHER])
    // Its own wherever it lies, and of the other whether it is that one.
    assert.deepEqual(asked.nears, [undefined, [REPO, ...(paths[REPO] ?? [])]])
  }
  // Two that lie at two places are two repositories, and the names in one are free in the other.
  const apart = among([inTree('new', OTHER), inTree('third', at('third'))], { [OTHER]: [real], [REPO]: [at('real', 'App 2')] })
  assert.equal(await apart.ask('old'), null)
  assert.deepEqual(apart.looked, [REPO, OTHER, at('third')])
  // Only those with a worktree of that name are looked at.
  const names = among([inTree('new', OTHER, 'fix-2'), inFolder('bare', OTHER, 'fixes'), { id: 'plain', title: 'plain', workspace: OTHER }])
  assert.equal(await names.ask('old'), null)
  assert.deepEqual(names.looked, [])
})

test('all the repositories are looked at at the same time, and each of them once', async () => {
  const third = at('third')
  const looked: string[] = []
  let answer = (): void => {}
  const asked = new Promise<void>((resolve) => (answer = resolve))
  const pathsOf = async (repo: string): Promise<string[]> => {
    looked.push(repo)
    // As on drives that are not connected. Neither of the others answers before both were asked.
    if (repo === third) answer()
    if (repo !== REPO) await asked
    return [repo]
  }
  const workers = [inTree('one', OTHER), inFolder('two', OTHER), inTree('three', third)]
  assert.equal(await treeUser({ repo: REPO, name: 'fix' }, [], { workers, unread: [], pathsOf, windows }), null)
  assert.deepEqual(looked, [REPO, OTHER, third])
})

test('another computer is gone to only where the repository itself has a path on it', windowsOnly, async () => {
  const share = '\\\\starbench-nas.invalid\\share\\App'
  const away = among([inTree('new', share), inFolder('bare', '\\\\other.invalid\\share\\App')])
  assert.equal(await away.ask('old'), null)
  assert.deepEqual(away.looked, [REPO])
  // It lies there by way of a link, or of a drive letter that stands for the share.
  const same = among([inTree('far', '\\\\other.invalid\\share\\App'), inTree('new', share.toUpperCase())], { [REPO]: [share] })
  assert.deepEqual(await same.ask('old'), { id: 'new', title: 'about new' })
  assert.deepEqual(same.looked, [REPO, share.toUpperCase()])
})

test('where nobody can tell whether it is the same worktree, nothing is deleted, and the person is told what is in the way', async () => {
  const unclear = among([inTree('new', OTHER)], { [OTHER]: null })
  const why = `还什么都没删：会话“about new”的 worktree 也叫「fix」，但去 ${OTHER} 的路上有一个链接，看不出通向哪里，`
  await assert.rejects(unclear.ask('old'), told(/。先删除那个会话，或者去掉那个链接，再删除一次。$/))
  await assert.rejects(unclear.ask('old'), (err: Explained) => err.told.startsWith(why) && err.message.includes(OTHER))
  assert.equal(await unclear.ask('old', 'new'), null)
  await assert.rejects(among([{ ...inTree('new', OTHER), archived: true }], { [OTHER]: null }).ask('old'), told(/会话“about new”（已归档）的 worktree 也叫「fix」/))

  // Where its own repository lies cannot be told: then the others are not looked at either.
  const own = among([inTree('new', OTHER)], { [REPO]: null })
  await assert.rejects(own.ask('old'), (err: Explained) => err.told.includes(`但去 ${REPO} 的路上有一个链接`))
  assert.deepEqual(own.looked, [REPO])
  // That does not matter where nobody else has a worktree of that name.
  assert.equal(await among([inTree('new', OTHER, 'fix-2')], { [REPO]: null, [OTHER]: null }).ask('old'), null)

  // One that surely works there is told all the same: nothing is deleted then.
  const sure = among([inTree('unclear', at('third')), inTree('new', OTHER)], { [at('third')]: null, [OTHER]: [REPO] }, [{ file: 'damaged.json', text: null }])
  assert.deepEqual(await sure.ask('old'), { id: 'new', title: 'about new' })
  await assert.rejects(sure.ask('old', 'new'), told(/会话“about unclear”/))
})

test('where its own repository cannot be told, no other computer is gone to either', windowsOnly, async () => {
  const share = '\\\\starbench-nas.invalid\\share\\App'
  const own = among([inTree('new', share)], { [REPO]: null })
  await assert.rejects(own.ask('old'), told(/但去 D:\\Projects\\App 的路上有一个链接/))
  assert.deepEqual(own.looked, [REPO])
})

test('a file that does not read as a conversation stands in the way where it cannot be read, or names the worktree', async () => {
  const file = at('sessions', 'damaged.json')
  const folders = ['D:\\App\\.starbench\\worktrees\\fix', 'd:/app/.StarBench/Worktrees/Fix/', '/srv/app/.starbench/worktrees/fix'].map((workspace) => `{"id":"x","workspace":${JSON.stringify(workspace)},"mess`)
  for (const text of [null, '{"id":"x","worktree":{"repo":"somewhere","name":"fix"', '"name"  :\n "fix"', ...folders]) {
    const asked = among([inTree('old')], {}, [{ file: 'harmless.json', text: '{"name":"fix-2"}' }, { file, text }])
    await assert.rejects(asked.ask('old'), told(/看不出那个会话是不是也在用 worktree「fix」。稍后再试一次；如果还是不行，把这个文件移到别处，再删除。$/), String(text))
    await assert.rejects(asked.ask('old'), (err: Explained) => err.told.startsWith(`还什么都没删：有一个会话的文件现在读不出来（${file}），`) && err.message.includes(file))
  }
  // Other files there do not: an empty one, and one that names another worktree, something else by that name, or a file in it.
  for (const text of ['', '{', '{"worktree":{"name":"fix-2"}}', '{"rename":"fix"}', '{"name":"the fix"}', '{"workspace":"/app/.starbench/worktrees/fix-2"', '{"path":"/app/.starbench/worktrees/fix/a.txt"']) {
    assert.equal(await among([inTree('old')], {}, [{ file, text }]).ask('old'), null, text)
  }
  // One that surely works there is told first.
  assert.deepEqual(await among([inTree('new')], {}, [{ file, text: null }]).ask('old'), { id: 'new', title: 'about new' })
})
