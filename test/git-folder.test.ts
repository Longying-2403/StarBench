// The look at a `.git` folder before git is run: which ones are let pass, with the settings in
// them, and what is said of the others. The folders are made by hand, with no more in them than
// git asks of one, and git is not run here.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { MAX_FILE_BYTES, OddFolder, addFolders, astray, foldersTold, leadsOut, lookAtFolders, lookForLinks, lookInto, readByWindows } from '../src/main/git-folder.ts'
import { asWritten } from '../src/main/real-path.ts'
import type { Amiss } from '../src/main/git-folder.ts'
import { saidOfCoding, saidOfFolder, saidOfIndex } from '../src/main/git-refusals.ts'
import { clear, dropLink, linkKinds } from './links.ts'

const windows = process.platform === 'win32'
const windowsOnly = { skip: windows ? false : 'Windows only' }

/** A path as settings have it. */
const slashes = (file: string): string => file.replace(/\\/g, '/')

interface Made {
  root: string
  repo: string
  /** A path in the `.git` folder. */
  at(...names: string[]): string
  /** Writes a file in it, with the folders above it. */
  put(name: string, text: string | Uint8Array): Promise<void>
  /** Makes what git keeps of a worktree. */
  record(name: string): Promise<void>
  /** A folder outside of the repository, with a file in it. */
  outside: string
  /** Makes a link in `.git` to the folder outside, in the place of what is there. */
  link(name: string, to?: string): Promise<void>
  /** Nothing is amiss, and these are the files with settings, by their names in `.git`. */
  fine(...files: string[]): Promise<void>
  /** What is amiss at a place in `.git`, which is the folder itself where none is named. */
  odd(amiss: Amiss, name?: string, passing?: boolean): Promise<void>
}

async function make(t: TestContext, name = 'repo'): Promise<Made> {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench dotgit ')))
  t.after(() => clear(root))
  const repo = path.join(root, name)
  const at = (...names: string[]): string => path.join(repo, '.git', ...names.flatMap((name) => name.split('/')))
  const put = async (name: string, text: string | Uint8Array): Promise<void> => {
    await fs.mkdir(path.dirname(at(name)), { recursive: true })
    await fs.writeFile(at(name), text)
  }
  for (const folder of ['objects/info', 'refs/heads', 'info', 'hooks']) await fs.mkdir(at(folder), { recursive: true })
  await put('HEAD', 'ref: refs/heads/main\n')
  await put('config', '[core]\n\trepositoryformatversion = 0\n')
  const outside = path.join(root, 'outside')
  await fs.mkdir(path.join(outside, 'sub'), { recursive: true })
  await fs.writeFile(path.join(outside, 'theirs.txt'), 'theirs')
  return {
    root,
    repo,
    at,
    put,
    outside,
    record: async (name) => {
      for (const [file, text] of [['HEAD', 'ref: refs/heads/x\n'], ['commondir', '../..\n'], ['gitdir', `${path.join(root, name, '.git')}\n`], ['logs/HEAD', '']]) await put(`worktrees/${name}/${file}`, text)
    },
    link: async (name, to = outside) => {
      await fs.rm(at(name), { recursive: true, force: true })
      await fs.mkdir(path.dirname(at(name)), { recursive: true })
      await fs.symlink(to, at(name), 'junction')
    },
    fine: async (...files) => {
      const { own, ofTrees } = await lookInto(repo)
      assert.deepEqual([...(own ? [own] : []), ...ofTrees].map((file) => file.at), files.map((file) => at(file)))
      for (const file of [...(own ? [own] : []), ...ofTrees]) assert.deepEqual(file.bytes, await fs.readFile(file.at))
    },
    odd: async (amiss, name, passing = false) => {
      await assert.rejects(lookInto(repo), (err: unknown) => {
        assert.ok(err instanceof OddFolder, String(err))
        assert.deepEqual([err.amiss, err.at, err.passing], [amiss, name === undefined ? at() : at(name), passing])
        return true
      })
    }
  }
}

test('a .git folder as git makes it gives its settings, and those of its worktrees', async (t) => {
  const m = await make(t)
  await m.fine('config')
  await m.record('one')
  await m.record('two')
  // Something was left there as a record was deleted, and something is no record at all.
  await fs.mkdir(m.at('worktrees/gone/logs'), { recursive: true })
  await m.put('worktrees/a file', 'x')
  await m.put('worktrees/two/config.worktree', '[core]\n\tbare = false\n')
  await m.put('config.worktree', '')
  for (const name of ['index', 'ORIG_HEAD', 'sequencer/todo', 'rebase-merge/done', 'lfs/tmp/some/where/file', 'lfs/objects/ab/cd/file', 'modules/lib/HEAD', 'info/exclude', 'packed-refs']) await m.put(name, 'x')
  await m.fine('config', 'config.worktree', 'worktrees/two/config.worktree')
  // No settings at all are none.
  await fs.rm(m.at('config'))
  await m.fine('config.worktree', 'worktrees/two/config.worktree')
})

test('a .git folder that git takes for no repository is refused, as git would look for another one', async (t) => {
  const m = await make(t)
  const heads = ['ref: refs/heads/main', 'ref:refs/heads/main\n', 'ref: \t\r\nrefs/x', `${'0a'.repeat(20)}\n`, 'AbCdEf0123'.repeat(4), '12ab'.repeat(16)]
  for (const head of heads) {
    await m.put('HEAD', head)
    await m.fine('config')
  }
  // The last begins with so many blanks that git sees no name after them.
  for (const head of ['', '\n', 'refs/heads/main', 'ref: heads/main', 'ref: /refs/heads/main', 'REF: refs/heads/main', ' ref: refs/heads/main', 'ref:\0refs/x', 'ref:\vrefs/x', 'ref:\frefs/x', 'ref:\u00a0refs/x', '0a'.repeat(19), `x${'0a'.repeat(20)}`, `ref:${' '.repeat(255)}refs/x`]) {
    await m.put('HEAD', head)
    await assert.doesNotReject(m.odd('part', undefined, true), JSON.stringify(head))
  }
  await fs.rm(m.at('HEAD'))
  await m.odd('part', undefined, true)
  await fs.mkdir(m.at('HEAD'))
  await m.odd('no-file', 'HEAD')
  await fs.rmdir(m.at('HEAD'))
  await m.put('HEAD', heads[0])

  for (const name of ['objects', 'refs']) {
    const aside = path.join(m.root, 'aside')
    await fs.rename(m.at(name), aside)
    await m.odd('part', undefined, true)
    await fs.writeFile(m.at(name), 'x')
    await m.odd('part', undefined, true)
    await fs.rm(m.at(name))
    // A link to where nothing is, and one to where it is.
    await m.link(name, path.join(m.root, 'nowhere'))
    await m.odd('part', undefined, true)
    await m.link(name, aside)
    await m.fine('config')
    await fs.rm(m.at(name))
    await fs.rename(aside, m.at(name))
    await m.fine('config')
  }

  // It is a file where the folder is a worktree somebody made, and it can be a link to a folder.
  const moved = path.join(m.root, 'moved')
  await fs.rename(m.at(), moved)
  await m.odd('part', undefined, true)
  await fs.writeFile(m.at(), `gitdir: ${moved}\n`)
  await m.odd('part', undefined, true)
  await fs.rm(m.at())
  await fs.symlink(moved, m.at(), 'junction')
  await m.record('one')
  await m.fine('config')
  await assert.rejects(lookInto(path.join(m.root, 'not there')), (err: unknown) => err instanceof OddFolder && err.amiss === 'part')
})

test('a .git folder is refused that says its things are elsewhere', async (t) => {
  const m = await make(t)
  for (const text of ['../elsewhere\n', '.\n', '']) {
    await m.put('commondir', text)
    await m.odd('commondir', 'commondir')
  }
  await fs.rm(m.at('commondir'))
  await fs.mkdir(m.at('commondir'))
  await m.odd('commondir', 'commondir')
  await fs.rmdir(m.at('commondir'))

  // An empty file borrows from nobody.
  await m.put('objects/info/alternates', '')
  await m.fine('config')
  for (const text of ['\n', `${m.outside}\n`, '# only a comment\n']) {
    await m.put('objects/info/alternates', text)
    await m.odd('alternates', 'objects/info/alternates')
  }
  await fs.rm(m.at('objects/info/alternates'))
  await fs.mkdir(m.at('objects/info/alternates'))
  await m.odd('alternates', 'objects/info/alternates')
})

test('what git keeps of a worktree has to belong to the same .git folder', async (t) => {
  const m = await make(t)
  await m.record('one')
  await m.record('two')
  const common = (text: string | Uint8Array): Promise<void> => m.put('worktrees/two/commondir', text)
  // As git writes it, with another line end, and as other tools write it: the whole path, in their own way.
  const whole = [m.at(), ...(windows ? [m.at().replace(/\\/g, '/'), `${m.at().toUpperCase()}\\`] : [`${m.at()}/`])]
  for (const text of ['../..', '../..\n', '../..\r\n', '../../', '../../../.git', ...whole]) {
    await common(text)
    await assert.doesNotReject(m.fine('config'), text)
  }
  const elsewhere = path.join(m.root, 'other', '.git')
  await fs.mkdir(elsewhere, { recursive: true })
  const bad = ['.', './', '..', '../../..', '../../refs', ' ../..', '../.. ', '../..\n../..', '\n../..', '../../elsewhere\0/..', '../..\0', `${m.at()}\0`, elsewhere, path.relative(m.at('worktrees/two'), elsewhere)]
  // These lead here for Node. Where one of the folders is a link, they lead elsewhere for others.
  bad.push('nothing/../../..', '../../logs/..', `${m.at()}/logs/..`)
  if (windows) bad.push(m.at().slice(2), `${m.at().slice(0, 2)}.`, '\\\\localhost\\starbench-no-such-share\\.git', '//localhost', '///localhost/x', '/??/C:/x', `${m.at()}.`)
  for (const text of bad) {
    await common(text)
    await assert.doesNotReject(m.odd('record', 'worktrees/two'), JSON.stringify(text))
  }
  await common(Buffer.from([0x2e, 0x2e, 0x2f, 0x2e, 0x2e, 0xff]))
  await m.odd('record', 'worktrees/two')

  // By another way to the same folder, which is found out, and not by one to another.
  await fs.symlink(m.repo, path.join(m.root, 'by a link'), 'junction')
  await fs.symlink(path.dirname(elsewhere), path.join(m.root, 'by another'), 'junction')
  await common(`${path.join(m.root, 'by a link', '.git')}\n`)
  await m.fine('config')
  await common(`${path.join(m.root, 'by another', '.git')}\n`)
  await m.odd('record', 'worktrees/two')
  // Windows takes the dot off for git, and not for Node.
  if (windows) {
    await fs.symlink(m.repo, path.join(m.root, 'by a link.'), 'junction')
    await common(`${path.join(m.root, 'by a link.', '.git')}\n`)
    await m.odd('record', 'worktrees/two')
  }

  // While git makes a worktree, it can be so for a moment.
  await common('')
  await m.odd('record', 'worktrees/two', true)
  await common('\r\n')
  await m.odd('record', 'worktrees/two', true)
  // Without this, and without `objects`, it is no repository to git, whatever else is there.
  await fs.rm(m.at('worktrees/two/commondir'))
  await m.put('worktrees/two/config', '[hook "x"]\n\tcommand = x\n')
  await m.put('worktrees/two/refs/heads/x', 'x')
  await m.fine('config')
  // Git still reads refs in there.
  await m.put('worktrees/two/reftable/tables.list', '../x\n')
  await m.odd('tables', 'worktrees/two/reftable/tables.list')
  await fs.rm(m.at('worktrees/two/reftable/tables.list'))
  await m.link('worktrees/two/refs/heads/y')
  await m.odd('link', 'worktrees/two/refs/heads/y')
  await fs.rmdir(m.at('worktrees/two/refs/heads/y'))
  await m.put('worktrees/two/config.worktree', '')
  await m.fine('config', 'worktrees/two/config.worktree')
  await fs.rm(m.at('worktrees/two/config.worktree'))
  for (const make of [() => fs.mkdir(m.at('worktrees/two/objects')), () => m.put('worktrees/two/objects', '')]) {
    await make()
    await m.odd('record', 'worktrees/two', true)
    await fs.rm(m.at('worktrees/two/objects'), { recursive: true })
  }
  await fs.mkdir(m.at('worktrees/two/objects'))
  // So it is without this.
  await fs.rm(m.at('worktrees/two/HEAD'))
  await m.fine('config')
  await fs.mkdir(m.at('worktrees/two/commondir'))
  await m.odd('no-file', 'worktrees/two/commondir')
})

test('what a record names has to be its .git folder from either side of a link in the place of that', async (t) => {
  for (const name of ['kept', '.git']) {
    const m = await make(t)
    await m.record('one')
    const kept = path.join(m.root, 'elsewhere', name)
    await fs.mkdir(path.dirname(kept))
    await fs.rename(m.at(), kept)
    await fs.symlink(kept, m.at(), 'junction')
    for (const text of ['../..', '../../', m.at(), kept]) {
      await m.put('worktrees/one/commondir', `${text}\n`)
      await assert.doesNotReject(m.fine('config'), `${name}: ${text}`)
    }
    // Each leads there from one side only, unless it is called the same on both.
    for (const text of ['../../../.git', '../../../kept']) {
      await m.put('worktrees/one/commondir', `${text}\n`)
      if (text.endsWith(name) && name === '.git') await m.fine('config')
      else await m.odd('record', 'worktrees/one')
    }
  }
})

test('a record is gone by as its bytes are, and not as what they are told as', async (t) => {
  // The mark for what cannot be read is a sign like others, and can be in the name of a folder.
  const m = await make(t, `repo ${String.fromCharCode(0xfffd)}`)
  await m.record('one')
  await m.put('worktrees/one/commondir', `${m.at()}\n`)
  await m.fine('config')
  const bytes = Buffer.from(`${m.at()}\n`)
  const at = bytes.indexOf(Buffer.from([0xef, 0xbf, 0xbd]))
  await m.put('worktrees/one/commondir', Buffer.concat([bytes.subarray(0, at), Buffer.from([0xff]), bytes.subarray(at + 3)]))
  assert.equal((await fs.readFile(m.at('worktrees/one/commondir'), 'utf8')).trim(), m.at())
  await m.odd('record', 'worktrees/one')
})

test('a link in a .git folder is refused where git makes none, and let be where tools make them', async (t) => {
  const m = await make(t)
  await m.record('one')
  for (const name of ['worktrees', 'lfs', 'sequencer', 'rebase-merge', 'index', 'COMMIT_EDITMSG', 'something new', 'config.worktree', 'Logs2']) {
    const aside = path.join(m.root, 'aside')
    const there = await fs.rename(m.at(name), aside).then(() => true, () => false)
    await m.link(name)
    await m.odd('link', name)
    // It is one as well where it leads nowhere.
    await m.link(name, path.join(m.root, 'nowhere'))
    await m.odd('link', name)
    await fs.rm(m.at(name))
    if (there) await fs.rename(aside, m.at(name))
  }
  for (const name of ['hooks', 'info', 'logs', 'annex', 'modules', 'rr-cache', 'SVN', 'remotes', 'branches']) {
    await m.link(name)
    await assert.doesNotReject(m.fine('config'), name)
    await fs.rm(m.at(name))
  }

  // Nowhere in what git keeps of worktrees, but for their modules, which nothing looks at.
  for (const name of ['worktrees/two', 'worktrees/one/logs', 'worktrees/one/refs/deeper/down', 'worktrees/one/modules', 'worktrees/one/sequencer', 'worktrees/one/refs/modules/x']) {
    await m.link(name)
    await m.odd('link', name)
    await fs.rm(m.at(name))
    await m.record('one')
  }
  for (const name of ['worktrees/one/modules', 'worktrees/one/Modules']) {
    await m.link(`${name}/lib/hooks`)
    await assert.doesNotReject(m.fine('config'), name)
    await fs.rm(m.at(name), { recursive: true })
  }

  // Git LFS clears up in its folder, and goes into the one for what is not finished yet.
  for (const name of ['lfs/objects', 'lfs/tmp', 'lfs/something', 'lfs/tmp/some', 'lfs/tmp/some/where/deep']) {
    await m.link(name)
    await m.odd('link', name)
    await fs.rm(m.at(name))
  }
  await m.link('lfs/objects/ab')
  await m.fine('config')
  assert.deepEqual((await fs.readdir(m.outside)).sort(), ['sub', 'theirs.txt'])
})

test('no link of any kind is let be in what git deletes whole, wherever it leads', async (t) => {
  const m = await make(t)
  await m.record('one')
  for (const [kind, link] of await linkKinds(m.root)) {
    const put = async (name: string, target: string): Promise<void> => {
      await fs.rm(m.at(name), { recursive: true, force: true })
      await fs.mkdir(path.dirname(m.at(name)), { recursive: true })
      await link(target, m.at(name))
    }
    for (const target of [m.outside, path.join(m.root, 'nowhere')]) {
      for (const name of ['sequencer', 'sequencer/in', 'rebase-merge/deep/in', 'rebase-apply/in', 'worktrees/one/in/deep', 'worktrees/one/modules', 'worktrees/two', 'lfs/tmp/in', 'something new']) {
        await put(name, target)
        await assert.rejects(lookInto(m.repo), (err: unknown) => err instanceof OddFolder && err.amiss === 'link' && err.at === m.at(name) && !err.passing, `${kind}, ${name}, ${target}`)
        await dropLink(m.at(name))
      }
      // What is kept of the modules of a worktree is gone through where git is to delete it.
      const module = 'worktrees/one/modules/lib/objects/in'
      await put(module, target)
      await lookInto(m.repo)
      await assert.rejects(lookInto(m.repo, m.repo, [], true), (err: unknown) => err instanceof OddFolder && err.amiss === 'link' && err.at === m.at(module), `${kind}, ${target}`)
      await dropLink(m.at(module))
      await lookInto(m.repo, m.repo, [], true)
      await fs.rm(m.at('worktrees/one/modules'), { recursive: true })
      // Tools make links of these, wherever they lead on this computer.
      for (const name of ['hooks', 'modules']) {
        await put(name, target)
        await assert.doesNotReject(m.fine('config'), `${kind}, ${name}, ${target}`)
        await dropLink(m.at(name))
      }
    }
  }
  assert.deepEqual((await fs.readdir(m.outside)).sort(), ['sub', 'theirs.txt'])
  // Ordinary folders are fine there, also where they are told as links, as those that are kept in the cloud.
  for (const name of ['sequencer/todo', 'rebase-merge/deep/done', 'rebase-apply/next']) await m.put(name, 'x\n')
  await m.fine('config')
  const { readdir } = fs
  t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
    const found = (await (readdir as (...all: unknown[]) => Promise<unknown>)(...args)) as { isSymbolicLink(): boolean; isDirectory(): boolean }[]
    for (const entry of found) Object.assign(entry, { isSymbolicLink: () => true, isDirectory: () => false })
    return found
  })
  await m.fine('config')
})

test('settings that lie behind a link are read where they are, and looked for nowhere else', async (t) => {
  const m = await make(t)
  const shared = path.join(m.root, 'shared')
  await fs.mkdir(shared)
  await fs.rename(m.at('config'), path.join(shared, 'config'))
  const linked = await fs.symlink(path.join(shared, 'config'), m.at('config'), 'file').then(() => true, () => false)
  if (!linked) return t.skip('this computer lets no symbolic links be made')
  await m.fine('config')
  // A link to where nothing is gives no settings, and neither does one to nothing yet.
  await fs.rename(path.join(shared, 'config'), path.join(shared, 'other'))
  await m.fine()

  // The branch of old: git goes by what the link says, and not by what it leads to.
  for (const [to, amiss] of [['refs/heads/main', null], ['../shared/other', 'part'], [path.join(m.at(), 'refs', 'heads', 'main'), 'part']] as const) {
    await fs.rm(m.at('HEAD'))
    await fs.symlink(to, m.at('HEAD'), 'file')
    if (amiss) await m.odd(amiss, undefined, true)
    else await m.fine()
  }
})

test('nothing is looked at on another computer, and git is not let go there', windowsOnly, async (t) => {
  const m = await make(t)
  await m.record('one')
  // This computer itself, with a share it does not have: the look would take a while, and end in another error.
  const away = '\\\\localhost\\starbench-no-such-share\\x'
  const asked = t.mock.method(fs, 'readFile')
  for (const name of ['config', 'HEAD', 'info', 'info/exclude', 'info/attributes', 'info/grafts', 'info/sparse-checkout', 'objects', 'objects/info', 'objects/info/alternates', 'refs', 'packed-refs', 'shallow', 'logs', 'svn']) {
    const aside = path.join(m.root, 'aside')
    const there = await fs.rename(m.at(name), aside).then(() => true, () => false)
    const made = await fs.symlink(away, m.at(name), 'dir').then(() => true, () => false)
    if (!made) return t.skip('this computer lets no symbolic links be made')
    await assert.rejects(lookInto(m.repo), (err: unknown) => {
      assert.ok(err instanceof OddFolder, String(err))
      // Of what lies in a folder that is asked for first, the folder or the file can be told.
      assert.equal(err.amiss, 'away', name)
      assert.ok(m.at(name).startsWith(err.at) || err.at.startsWith(m.at(name)), err.at)
      return true
    })
    await fs.rm(m.at(name))
    if (there) await fs.rename(aside, m.at(name))
    await m.fine('config')
  }
  // Nothing the app runs looks at these, wherever they lead.
  for (const name of ['hooks', 'description', 'annex']) {
    await fs.rm(m.at(name), { recursive: true, force: true })
    await fs.symlink(away, m.at(name), 'dir')
  }
  await m.fine('config')
  // A link that git makes none of is told as that, and not followed either.
  await fs.symlink(away, m.at('lfs'), 'dir')
  await m.odd('link', 'lfs')
  for (const call of asked.mock.calls) assert.doesNotMatch(String(call.arguments[0]), /localhost/)
})

test('links are looked for all over a .git folder, and behind those that are found', async (t) => {
  const m = await make(t)
  await m.record('one')
  // Branches can have the names of what is left out.
  const likewise = ['refs/heads/hooks/x', 'refs/heads/modules/x', 'logs/refs/heads/annex/x', 'refs/lfs/objects/x', 'refs/worktrees/one/modules/x']
  for (const name of [...likewise, 'objects/ab/cd', 'objects/pack/x.pack', 'refs/heads/a/b/c', 'logs/refs/heads/a/b/c', 'info/sparse/x', 'modules/lib/HEAD', 'lfs/objects/ab/cd/x', 'lfs/tmp/x']) await m.put(name, 'x')
  await lookForLinks(m.repo)
  // Links that stay on this computer are gone by, each place once, however they lead to each other.
  const shared = path.join(m.root, 'shared')
  await fs.mkdir(path.join(shared, 'deep', 'er'), { recursive: true })
  await fs.symlink(shared, path.join(shared, 'deep', 'round'), 'junction')
  await fs.symlink(path.join(m.repo, '.git'), path.join(shared, 'deep', 'back'), 'junction')
  await m.link('objects/info', shared)
  await m.link('refs/heads/linked', shared)
  await m.link('logs/gone', path.join(m.root, 'nowhere'))
  const listed = t.mock.method(fs, 'readdir')
  await lookForLinks(m.repo)
  const folders = listed.mock.calls.map((call) => String(call.arguments[0]))
  assert.deepEqual(folders.filter((folder) => folder === shared), [shared])
  assert.ok(folders.includes(path.join(shared, 'deep', 'er')))
  assert.equal(new Set(folders).size, folders.length)
  // Nothing the app runs looks at these.
  for (const name of ['modules/lib', 'lfs/objects/ab']) assert.ok(!folders.includes(m.at(name)), name)
  for (const name of likewise) assert.ok(folders.includes(path.dirname(m.at(name))), name)
  listed.mock.restore()

  // Where they lead to more than a .git folder can have, that is not gone through.
  const real = fs.readdir as unknown as (...args: unknown[]) => Promise<unknown>
  const folder = (name: string): object => ({ name, isSymbolicLink: () => false, isDirectory: () => true })
  let asked = 0
  // Each folder holds another few, without end. Far past where a look has to stop, they hold
  // nothing any more: a look that does not stop fails here, and does not fill the memory.
  const few = ['a', 'b', 'c'].map(folder)
  const endless = t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
    if (!String(args[0]).startsWith(path.join(shared, 'deep', 'er'))) return real.apply(fs, args)
    asked++
    await new Promise((resolve) => setImmediate(resolve))
    return asked > 40_000 ? [] : few
  })
  const readdirOf = fs.readdir as unknown as (...args: unknown[]) => Promise<unknown>
  const statOf = fs.lstat as unknown as (...args: unknown[]) => Promise<unknown>
  await assert.rejects(lookForLinks(m.repo), (err: unknown) => err instanceof OddFolder && err.amiss === 'many' && err.at.startsWith(m.at()))
  assert.ok(asked < 30_000, String(asked))
  // As soon as anything is refused, the rest is left: there is as much to it as can be.
  asked = 0
  let askedThen = -1
  let letGo = (): void => {}
  const refused = new Promise<void>((resolve) => (letGo = resolve))
  const failing = t.mock.method(fs, 'lstat', async (...args: unknown[]) => {
    if (asked < 100 || String(args[0]) !== m.at('alone/gone')) return statOf.apply(fs, args)
    askedThen = asked
    // All that follows from this at once is done before the next round, which lets the others go.
    setImmediate(letGo)
    throw Object.assign(new Error('busy'), { code: 'EBUSY' })
  })
  // The link that fails is alone in its folder. A look is over once nothing of it is at work, so
  // a link with folders beside it stops the rest only when those are read through, and that
  // takes as long as the disk does.
  await m.link('alone/gone', path.join(m.root, 'nowhere'))
  const slow = t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
    const entries = await readdirOf.apply(fs, args)
    // The folder with the link that fails comes when the others are well under way. From then
    // on those wait until the link has failed: nothing here goes by how fast a disk is read.
    if (String(args[0]) === m.at('alone')) while (asked < 100) await new Promise((resolve) => setImmediate(resolve))
    else if (asked >= 100 && String(args[0]).startsWith(path.join(shared, 'deep', 'er'))) await refused
    return entries
  })
  // Should the link never be looked at, the others are let go all the same, and the look ends as it must not.
  const guard = setTimeout(letGo, 120_000)
  await assert.rejects(lookForLinks(m.repo), (err: unknown) => err instanceof OddFolder && err.amiss === 'unread' && err.at === m.at('alone/gone')).finally(() => clearTimeout(guard))
  // Not one more folder was asked for.
  assert.equal(asked, askedThen)
  // And nothing of it goes on.
  const then = asked
  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.equal(asked, then)
  slow.mock.restore()
  failing.mock.restore()
  // A link that fails beside folders that are read slowly: the rest goes on for as long as those
  // are read. Whichever comes first, that they are read through or that the rest is at its end,
  // the look is refused, and the rest has stopped.
  asked = 0
  const beside = t.mock.method(fs, 'lstat', async (...args: unknown[]) => {
    if (asked < 100 || String(args[0]) !== m.at('logs/gone')) return statOf.apply(fs, args)
    throw Object.assign(new Error('busy'), { code: 'EBUSY' })
  })
  const slowly = t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
    const entries = await readdirOf.apply(fs, args)
    if (String(args[0]) === m.at('logs')) while (asked < 100) await new Promise((resolve) => setImmediate(resolve))
    else if (String(args[0]).startsWith(m.at('logs/refs'))) await new Promise((resolve) => setTimeout(resolve, 50))
    return entries
  })
  await assert.rejects(
    lookForLinks(m.repo),
    (err: unknown) => err instanceof OddFolder && (err.amiss === 'unread' ? err.at === m.at('logs/gone') : err.amiss === 'many' && err.at.startsWith(m.at()))
  )
  // A folder behind a link is counted before it is asked for, so no more of them are asked for
  // than a look may go through (`MAX_BEHIND_LINKS`), however long the folders beside the link take.
  assert.ok(asked <= 20_000, String(asked))
  const last = asked
  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.equal(asked, last)
  slowly.mock.restore()
  beside.mock.restore()
  endless.mock.restore()
  // No such end is set to what lies in .git itself.
  await fs.rm(m.at('objects/info'))
  await fs.rm(m.at('refs/heads/linked'))
  let looked = 0
  const large = t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
    if (String(args[0]) === m.at('refs/heads/a')) return Array.from({ length: 25_000 }, (_one, i) => folder(`f${i}`))
    if (!String(args[0]).startsWith(m.at('refs/heads/a/f'))) return real.apply(fs, args)
    looked++
    return []
  })
  await lookForLinks(m.repo)
  assert.equal(looked, 25_000)
  large.mock.restore()
})

test('a name that is no text is not gone by as links are looked for, and no link is let be by one', async (t) => {
  const m = await make(t)
  const odd = `x${String.fromCharCode(0xfffd)}`
  const named = async (look: () => Promise<void>): Promise<void> => {
    const real = fs.readdir as unknown as (...args: unknown[]) => Promise<{ name: string }[]>
    const mocked = t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
      const entries = await real.apply(fs, args)
      for (const entry of entries) if (entry.name === 'stand-in') entry.name = odd
      return entries
    })
    await look()
    assert.ok(!mocked.mock.calls.some((call) => String(call.arguments[0]).includes(odd)))
    mocked.mock.restore()
  }
  await fs.mkdir(m.at('refs/heads/stand-in/deeper'), { recursive: true })
  await named(() => lookForLinks(m.repo))
  await m.link('refs/heads/stand-in')
  await named(() => assert.rejects(lookForLinks(m.repo), (err: unknown) => err instanceof OddFolder && err.amiss === 'name' && err.at === m.at('refs/heads', odd)))
})

test('no link anywhere in a .git folder leads git to another computer', windowsOnly, async (t) => {
  const m = await make(t)
  await m.record('one')
  const away = '\\\\localhost\\starbench-no-such-share\\x'
  const refused = async (name: string): Promise<void> => {
    await assert.rejects(lookForLinks(m.repo), (err: unknown) => {
      assert.ok(err instanceof OddFolder, String(err))
      assert.deepEqual([err.amiss, err.at, err.passing], ['away', m.at(name), false])
      return true
    })
  }
  for (const name of ['objects/info/commit-graph', 'objects/pack/multi-pack-index', 'objects/ab', 'refs/heads/x', 'logs/refs/heads/x', 'info/grafts', 'shallow', 'worktrees/one/refs/x', 'lfs/cache/x']) {
    await fs.mkdir(path.dirname(m.at(name)), { recursive: true })
    const made = await fs.symlink(away, m.at(name), 'file').then(() => true, () => false)
    if (!made) return t.skip('this computer lets no symbolic links be made')
    await refused(name)
    await fs.rm(m.at(name))
    await lookForLinks(m.repo)
  }
  // Nor by way of a link that stays here, behind which there is another one.
  const shared = path.join(m.root, 'shared')
  await fs.mkdir(path.join(shared, 'pack'), { recursive: true })
  await fs.symlink(away, path.join(shared, 'pack', 'multi-pack-index'), 'file')
  await m.link('objects/more', shared)
  await refused('objects/more/pack/multi-pack-index')
  await fs.rm(m.at('objects/more'))
  // Nothing the app runs looks at these.
  for (const name of ['hooks/x', 'annex/x', 'modules/lib/x', 'worktrees/one/modules/lib/x', 'lfs/objects/x']) {
    await fs.mkdir(path.dirname(m.at(name)), { recursive: true })
    await fs.symlink(away, m.at(name), 'dir')
  }
  await lookForLinks(m.repo)
})

test('a file that is none, or too large, is not opened', async (t) => {
  const m = await make(t)
  await m.record('one')
  const asked = t.mock.method(fs, 'readFile')
  const opened = (name: string): boolean => asked.mock.calls.some((call) => String(call.arguments[0]) === m.at(name))
  for (const name of ['config', 'config.worktree', 'worktrees/one/config.worktree', 'info/exclude', 'info/grafts']) {
    const aside = path.join(m.root, 'aside')
    const there = await fs.rename(m.at(name), aside).then(() => true, () => false)
    await fs.mkdir(m.at(name))
    await m.odd('no-file', name)
    await fs.rmdir(m.at(name))
    if (there) await fs.rename(aside, m.at(name))
  }
  asked.mock.resetCalls()
  await m.put('config', Buffer.alloc(MAX_FILE_BYTES, '#'))
  await m.fine('config')
  assert.equal(opened('config'), true)
  for (const name of ['config', 'worktrees/one/config.worktree', 'worktrees/one/commondir']) {
    asked.mock.resetCalls()
    await m.put(name, Buffer.alloc(MAX_FILE_BYTES + 1, '#'))
    await m.odd('large', name)
    assert.equal(opened(name), false, name)
    await fs.rm(m.at(name))
    if (name.endsWith('commondir')) await m.record('one')
  }
})

test('what cannot be looked at may be let go in a moment, and what is gone by then is nothing', async (t) => {
  const m = await make(t)
  await m.record('one')
  await m.put('worktrees/one/config.worktree', '')
  const failing = async (method: 'readFile' | 'lstat' | 'readdir' | 'readlink', name: string, code: string, look: () => Promise<void>): Promise<void> => {
    const real = fs[method] as (...args: unknown[]) => Promise<unknown>
    const mocked = t.mock.method(fs, method, async (...args: unknown[]) => {
      if (String(args[0]) === m.at(name)) throw Object.assign(new Error(code), { code })
      return real.apply(fs, args)
    })
    await look()
    mocked.mock.restore()
  }
  for (const code of ['EBUSY', 'EPERM', 'EACCES', 'EMFILE']) {
    await failing('readFile', 'config', code, () => m.odd('unread', 'config', true))
    await failing('readFile', 'worktrees/one/config.worktree', code, () => m.odd('unread', 'worktrees/one/config.worktree', true))
    await failing('readdir', 'worktrees/one/logs', code, () => m.odd('unread', 'worktrees/one/logs', true))
    await failing('lstat', 'info/exclude', code, () => m.odd('unread', 'info/exclude', true))
  }
  for (const code of ['ENOENT', 'ENOTDIR']) {
    await failing('readFile', 'worktrees/one/config.worktree', code, () => m.fine('config'))
    await failing('readdir', 'worktrees/one/logs', code, () => m.fine('config', 'worktrees/one/config.worktree'))
    await failing('readdir', 'worktrees', code, () => m.fine('config'))
  }

  // Windows calls more than links links. The entry itself says what it is; where it cannot be asked, that is told.
  await m.link('hooks2')
  await failing('lstat', 'hooks2', 'EPERM', () => m.odd('unread', 'hooks2', true))
  // What is gone cannot be read as a link. What can, or is there and is none, is one that Node does not know.
  await failing('lstat', 'hooks2', 'ENOENT', () => failing('readlink', 'hooks2', 'ENOENT', () => m.fine('config', 'worktrees/one/config.worktree')))
  await failing('lstat', 'hooks2', 'ENOENT', () => failing('readlink', 'hooks2', 'EINVAL', () => m.odd('link', 'hooks2')))
  await failing('lstat', 'hooks2', 'ENOENT', () => m.odd('link', 'hooks2'))
  await m.odd('link', 'hooks2')
})

test('a look is over once nothing of it is at work, and tells what is sure before what can pass', async (t) => {
  const m = await make(t)
  await m.record('one')
  await m.put('commondir', 'x')
  const real = fs.lstat as unknown as (...args: unknown[]) => Promise<unknown>
  let left = 0
  const mocked = t.mock.method(fs, 'lstat', async (...args: unknown[]) => {
    // This one fails first of all, and may be different in a moment. That one takes the longest.
    if (String(args[0]) === m.at('objects')) throw Object.assign(new Error('busy'), { code: 'EBUSY' })
    if (String(args[0]) !== m.at('worktrees/one/commondir')) return real.apply(fs, args)
    left++
    await new Promise((resolve) => setTimeout(resolve, 300))
    left--
    return real.apply(fs, args)
  })
  await m.odd('commondir', 'commondir')
  assert.equal(left, 0)
  assert.equal(mocked.mock.calls.some((call) => String(call.arguments[0]) === m.at('worktrees/one/commondir')), true)
  await fs.rm(m.at('commondir'))
  await m.odd('unread', 'objects', true)
  mocked.mock.restore()
  await m.fine('config')
})

test('something in a .git folder by a name that is no text is told as that', async (t) => {
  const m = await make(t)
  await m.record('one')
  const odd = `x${String.fromCharCode(0xfffd)}`
  for (const folder of ['', 'worktrees', 'worktrees/one/logs', 'lfs/tmp']) {
    await fs.mkdir(m.at(folder, 'stand-in'), { recursive: true })
    const real = fs.readdir as unknown as (...args: unknown[]) => Promise<{ name: string }[]>
    const mocked = t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
      const entries = await real.apply(fs, args)
      for (const entry of entries) if (entry.name === 'stand-in') entry.name = odd
      return entries
    })
    await m.odd('name', `${folder ? `${folder}/` : ''}${odd}`)
    mocked.mock.restore()
    await fs.rmdir(m.at(folder, 'stand-in'))
  }
})

test('a file that a setting names lies on this computer, or on the one that its name starts from', async (t) => {
  const m = await make(t)
  const home = path.join(m.root, 'home')
  await fs.mkdir(path.join(home, 'deep'), { recursive: true })
  await fs.writeFile(path.join(home, 'ignore'), 'x')
  const look = (name: string, homes = [home]): Promise<string | null> => astray(name, m.repo, homes, null)
  // It does not have to be there. Links that stay here are gone by.
  await fs.symlink(m.outside, path.join(m.repo, 'linked'), 'junction')
  await fs.symlink(path.join(m.root, 'nowhere'), path.join(m.repo, 'broken'), 'junction')
  for (const name of ['', 'none-such', './x/y', '../outside/theirs.txt', 'linked/theirs.txt', 'broken/x', 'x./../y', m.outside, slashes(path.join(m.outside, 'theirs.txt')), '/dev/null', '~', '~/ignore', '~/../x']) {
    assert.equal(await look(name), null, name)
  }
  // Somebody else's folder, the place git is installed at, and what is no text.
  for (const name of ['~somebody/x', '~root', '~\\x', '%(prefix)/etc/x', `x${String.fromCharCode(0xfffd)}`]) assert.equal(await look(name), 'away', name)
  // It is the person's own folder in each place it can be in, and nothing hangs on it where the name does not.
  assert.equal(await look('~/ignore', []), null)
  assert.equal(await look('~/ignore', [home, path.join(m.root, 'not there')]), 'away')
  assert.equal(await look('ignore', [path.join(m.root, 'not there')]), null)
  assert.equal(await astray('ignore', path.join(m.root, 'not there'), [home], null), 'away')
})

test('a file that a setting names is not looked for on another computer', windowsOnly, async (t) => {
  const m = await make(t)
  const home = path.join(m.root, 'home')
  await fs.mkdir(home)
  const look = (name: string): Promise<string | null> => astray(name, m.repo, [home], null)
  const away = '\\\\localhost\\starbench-no-such-share'
  const asked = t.mock.method(fs, 'lstat')
  for (const name of [`${away}\\x`, `${slashes(away)}/x`, '\\\\?\\UNC\\localhost\\x\\y', '//./pipe/starbench-none', '\\\\?\\GLOBALROOT\\x', 'C:x', 'x:y', 'a.txt:stream', '/x', '\\x', '/c/x', '/dev/null/x']) assert.equal(await look(name), 'away', name)
  const made = await fs.symlink(away, path.join(m.repo, 'away'), 'dir').then(() => true, () => false)
  if (!made) return t.skip('this computer lets no symbolic links be made')
  await fs.symlink(away, path.join(home, 'away'), 'dir')
  for (const name of ['away', 'away/x', './x/../away/y', '~/away/x', 'away./x', 'away.']) assert.equal(await look(name), 'away', name)
  // By way of one in the other folder it is not.
  for (const name of ['~/x', 'x']) assert.equal(await look(name), null, name)
  for (const call of asked.mock.calls) assert.doesNotMatch(String(call.arguments[0]), /localhost/)
})

test('a file that must not lie in the repository is named by its whole path, and lies outside', async (t) => {
  const m = await make(t)
  const home = path.join(m.root, 'home')
  const beside = `${m.repo}-tools`
  for (const folder of [home, beside]) await fs.mkdir(folder)
  // The repository, and something outside of it, by way of other folders.
  await fs.symlink(m.repo, path.join(home, 'way'), 'junction')
  await fs.symlink(m.outside, path.join(home, 'other'), 'junction')
  await fs.symlink(m.outside, path.join(m.repo, 'linked'), 'junction')
  const look = (name: string, homes = [home], repo = m.repo): Promise<string | null> => astray(name, repo, homes, repo)
  for (const name of ['', '/dev/null', path.join(m.outside, 'theirs.txt'), slashes(path.join(beside, 'ignore')), path.join(m.root, 'none', 'x'), `${m.repo}/../x`, '~', '~/ignore', '~/other/x', '~/../outside/x']) {
    assert.equal(await look(name), null, name)
  }
  // Not from where git is run, wherever that leads now.
  for (const name of ['x', './x', '.', '../outside/theirs.txt', 'linked/theirs.txt', 'none/x']) assert.equal(await look(name), 'inside', name)
  // Not in there, be anything there by now or not. A name in there can begin as the way out of it does.
  for (const names of [[], ['x'], ['none', 'x'], ['.git', 'x'], ['.starbench', 'worktrees', 'one', 'x'], ['..x', 'y'], ['. x', 'y z']]) {
    assert.equal(await look(path.join(m.repo, ...names)), 'inside', names.join('/'))
    assert.equal(await look(['~/way', ...names].join('/')), 'inside', names.join('/'))
    assert.equal(await look(['~/../repo', ...names].join('/')), 'inside', names.join('/'))
    // By its real path as well, where the repository is known by another one.
    assert.equal(await look(path.join(m.repo, ...names), [home], path.join(home, 'way')), 'inside', names.join('/'))
    assert.equal(await look(path.join(home, 'way', ...names), [home], m.repo), 'inside', names.join('/'))
  }
  // Nor is it enough that the way to it leads out of there again: it can lead elsewhere by then.
  await fs.symlink(path.join(m.repo, 'linked'), path.join(home, 'through'), 'junction')
  await fs.symlink(path.join(m.repo, 'none', 'x'), path.join(home, 'nowhere'), 'junction')
  for (const name of [path.join(m.repo, 'linked', 'theirs.txt'), '~/way/linked/theirs.txt', '~/through/theirs.txt', '~/through/none/x', '~/nowhere/x', '~/nowhere']) assert.equal(await look(name), 'inside', name)
  assert.equal(await look('~/x', [home, m.repo]), 'inside')
  await fs.mkdir(path.join(m.repo, '..x'))
  assert.equal(await look('~/y', [path.join(m.repo, '..x')]), 'inside')
  assert.equal(await astray('~/x', m.repo, [home], path.join(m.root, 'not there')), 'away')
  if (windows) for (const name of [path.join(m.repo, 'x').toUpperCase(), path.join(m.repo, 'x').toLowerCase()]) assert.equal(await look(name), 'inside', name)
})

test('a name that Windows takes for another is not gone by, as something else can lie there', windowsOnly, async (t) => {
  const m = await make(t)
  await fs.symlink(m.outside, path.join(m.repo, 'linked'), 'junction')
  const ends = ['linked./theirs.txt', 'linked/theirs.txt.', 'linked/theirs.txt ', 'linked/theirs.txt. .', 'linked/theirs.txt...', 'linked./none/../theirs.txt', 'linked /theirs.txt', 'linked../theirs.txt']
  for (const name of ends) {
    // Node finds nothing there, so there is no link to see.
    await assert.rejects(fs.lstat(path.join(m.repo, name)), { code: 'ENOENT' }, name)
    assert.equal(await astray(slashes(path.join(m.repo, name)), m.repo, [], null), 'away', name)
    assert.equal(await astray(name, m.repo, [], null), 'away', name)
    assert.equal(await astray(`~/${name}`, m.repo, [m.repo], null), 'away', name)
    assert.equal(asWritten(path.join(m.repo, name)), false, name)
  }
  for (const name of ['.git', '..x', '.x/y', 'a.b/c', ' x', '. x', 'x/. y']) assert.equal(asWritten(path.join(m.repo, name)), true, name)
})

test('the file that tells of modules can be reached by way of a link, unless nobody can tell where that leads', async (t) => {
  const m = await make(t)
  const tree = path.join(m.repo, '.starbench', 'worktrees', 'one')
  await fs.mkdir(tree, { recursive: true })
  const odd = (folder: string) => (err: unknown): boolean => err instanceof OddFolder && err.amiss === 'away' && err.at === path.join(folder, '.gitmodules') && !err.passing
  for (const folder of [m.repo, tree]) {
    const file = path.join(folder, '.gitmodules')
    await fs.writeFile(file, 'x')
    await lookInto(m.repo, folder)
    await fs.rm(file)
    for (const to of [m.outside, path.join(m.root, 'nowhere')]) {
      await fs.symlink(to, file, 'junction')
      await lookInto(m.repo, folder)
      await fs.rm(file)
    }
    // Two links that lead to each other. On Windows, it is the same file in letters of any case.
    for (const name of process.platform === 'win32' ? ['.gitmodules', '.GITMODULES'] : ['.gitmodules']) {
      const [link, round] = [path.join(folder, name), path.join(m.root, 'round')]
      await fs.symlink(link, round, 'junction')
      await fs.symlink(round, link, 'junction')
      await assert.rejects(lookInto(m.repo, folder), odd(folder), name)
      // It is looked at where git is run, and not elsewhere.
      await lookInto(m.repo, folder === tree ? m.repo : tree)
      for (const one of [link, round]) await fs.rm(one)
    }
  }
  // A folder that is gone by then has none, and git is not run there anyway.
  await lookInto(m.repo, path.join(m.root, 'not there'))
})

test('a path in an index stays in the folder that it is of, or leads out', () => {
  const stays = ['a', 'a/b', '.gitignore', 'a/.gitmodules', '.github/x', 'git', 'a.git', '.gitx/y', 'x.git/y', '..a/b', 'a..b', '.../x'.replace('...', '...a'), ' a', '. a/b', '名字/文件 1.txt', 'a\nb', 'kept as one/', 'a/b/', '-a', '~/a', 'git~2', 'git~1x']
  for (const name of stays) assert.equal(leadsOut(name), false, JSON.stringify(name))
  for (const name of ['', '/', '/a', '//host/share/x', 'a//b', 'a//', '.', '..', './a', '../a', 'a/./b', 'a/../b', 'a/..', 'a/.', '.git', '.git/config', 'a/.GIT/x', 'a/.git', '.Git/']) assert.equal(leadsOut(name), true, JSON.stringify(name))
  // To Windows, these are other names, and other ways to write a path.
  for (const name of ['\\\\host\\share\\x', 'a\\b', '\\a', 'C:/x', 'C:x', 'a:b', 'a/b:stream', 'a.', 'a./b', 'a /b', 'a/b ', '...', '.../x', 'a. . ', 'git~1', 'GIT~1/x', 'a/git~1/x']) assert.equal(leadsOut(name), windows, JSON.stringify(name))
})

test('a folder in a commit is read as Windows reads it, and not at all where that can be outside', () => {
  const read: Record<string, string> = {
    a: 'a', 'a/b c/.d': 'a/b c/.d', '.gitx/a.git': '.gitx/a.git', '..a/b..c': '..a/b..c', '名字/é': '名字/é', '.git /x': '.git /x',
    // One dot comes off the end of a name, and neither more of them nor a blank.
    'a.': 'a', 'a./b': 'a/b', 'a/b.': 'a/b', 'a..': 'a..', 'a..../b': 'a..../b', '...': '...', 'a ': 'a ', ' ': ' ', 'a .': 'a ', 'a. . ': 'a. . ', 'a. ./b': 'a. /b', ' .a': ' .a',
    'a\\b': 'a/b', 'a.\\b./c': 'a/b/c',
    // Some of what can come after a colon is the folder itself. Its name ends before that as it is.
    'ab:c': 'ab', '10:20:30/x': '10/x', 'std::string': 'std', 'ab::$INDEX_ALLOCATION./x': 'ab/x', 'a/b:c/d': 'a/b/d', 'a/c:': 'a/c', 'ab.:x': 'ab.', '名字x:a': '名字x'
  }
  for (const [way, told] of Object.entries(read)) assert.equal(readByWindows(way), told, JSON.stringify(way))
  for (const way of ['', '.', '..', ':x', '/a', 'a/', 'a//b', '\\a', 'a\\', 'a\\\\b', '\\\\host\\share', '//host/share', 'a/../b', 'a\\..\\b', 'a/./b', 'a/..:x/b', 'a/:x/b']) assert.equal(readByWindows(way), null, JSON.stringify(way))
  for (const way of ['.git', 'a/.GIT/b', '.git.', '.git::$INDEX_ALLOCATION', 'git~1', 'a\\GIT~1.\\b', 'git~1:x']) assert.equal(readByWindows(way), null, JSON.stringify(way))
  // As git takes them for drives: `subst` makes one with any sign.
  for (const way of ['C:', 'C:/x', 'C:x', 'z:\\x', '1:', ' :x', '::x', 'é:', 'éé:x', '中:x', `${String.fromCodePoint(0x1f600)}:/x`]) assert.equal(readByWindows(way), null, JSON.stringify(way))
  // It takes no longer than it has to, whatever is in a name.
  for (const long of ['.'.repeat(500_000), '. '.repeat(250_000)]) assert.equal(readByWindows(`${long}x`), `${long}x`)
})

test('the folders are found out that the files of an index lie in, each with those above it', () => {
  const folders = new Set<string>()
  for (const name of ['a/b/c/1.txt', 'a/b/2.txt', 'top.txt', 'x/1.txt', 'a/d/e/f.txt', 'a/b/c/3.txt']) addFolders(folders, name, false)
  assert.deepEqual([...folders].sort(), ['a', 'a/b', 'a/b/c', 'a/d', 'a/d/e', 'x'])
  // A module is a folder itself, and so is one that is kept as one.
  for (const name of ['lib', 'more/lib', 'kept/as one/']) addFolders(folders, name, true)
  assert.deepEqual([...folders].filter((name) => /lib|more|kept/.test(name)).sort(), ['kept', 'kept/as one', 'lib', 'more', 'more/lib'])
})

test('it can be told which folders a path names where all of them are in UTF-8, be the file what it is', () => {
  // GBK, a byte that begins nothing, half a character, one that is not whole, and one that is longer than it has to be.
  const odd = [[0xb9, 0xfd], [0x64, 0x81], [0x64, 0xed, 0xa0, 0x80], [0xe4, 0xb8], [0xc0, 0xaf], [0xff]].map((bytes) => Buffer.from(bytes))
  const of = (...parts: (string | Buffer)[]): Buffer => Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part) : part)))
  for (const bytes of odd) {
    const name = bytes.toString('hex')
    for (const file of [of(bytes, 'abc'), of('abc', bytes), of('a/', bytes, 'abc'), of('名字/b/', bytes)]) assert.equal(foldersTold(file, false), true, name)
    for (const file of [of(bytes, '/a'), of('a/', bytes, '/b'), of('a/', bytes, '/b/c'), of(bytes, '/', bytes)]) assert.equal(foldersTold(file, false), false, name)
    for (const folder of [bytes, of('a/', bytes), of(bytes, '/'), of(bytes, '/a')]) assert.equal(foldersTold(folder, true), false, name)
  }
  // The mark for what cannot be read is a character like any other where it is what stands there.
  for (const name of ['a', 'a/b', '名字/文件', '\u{1f600}/x', `${String.fromCharCode(0xfffd)}/x`, 'a/b/']) {
    for (const folder of [false, true]) assert.equal(foldersTold(Buffer.from(name), folder), true, name)
  }
})

/** Two links that lead to each other, so that nobody can tell where they lead: the path of one. */
async function roundIn(root: string): Promise<string> {
  const [round, about] = [path.join(root, 'round'), path.join(root, 'about')]
  await fs.symlink(about, round, 'junction')
  await fs.symlink(round, about, 'junction')
  return round
}

test('the folders that files lie in can be links, as long as it can be told where each of them leads', async (t) => {
  const m = await make(t)
  const round = await roundIn(m.root)
  const tree = path.join(m.root, 'tree')
  await fs.mkdir(path.join(tree, 'a', 'b', 'c'), { recursive: true })
  await fs.mkdir(path.join(m.outside, 'sub', 'deeper'))
  await fs.writeFile(path.join(tree, 'file'), 'x')
  const look = (...names: string[]): Promise<void> => {
    const folders = new Set<string>()
    for (const name of names) addFolders(folders, name, true)
    return lookAtFolders(tree, [...folders])
  }
  const odd = (name: string) => (err: unknown): boolean => {
    assert.ok(err instanceof OddFolder, String(err))
    assert.deepEqual([err.amiss, err.at, err.passing], ['away', path.join(tree, ...name.split('/')), false])
    return true
  }
  // They do not have to be there, or to be folders, and nothing is there under what is none.
  await look()
  await look('a/b/c', 'a/none/x', 'none', 'file/x/y')
  await fs.symlink(m.outside, path.join(tree, 'linked'), 'junction')
  await fs.symlink(path.join(m.root, 'nowhere'), path.join(tree, 'a', 'broken'), 'junction')
  await look('linked/sub/deeper', 'linked/none/x', 'a/broken/x', 'linked/theirs.txt/x')

  // Be it among the first, further in, or behind one that can be followed. Nothing under it is looked at.
  const links = { round: path.join(tree, 'round'), 'a/b/round': path.join(tree, 'a', 'b', 'round'), 'linked/sub/round': path.join(m.outside, 'sub', 'round') }
  for (const [name, at] of Object.entries(links)) {
    await fs.symlink(round, at, 'junction')
    // One that no file lies in does not matter.
    await look('a/b/c', 'linked/sub/deeper')
    for (const folder of [name, `${name}/x/y`]) await assert.rejects(look('a/b/c', folder, 'linked/sub'), odd(name), folder)
    await fs.rm(at)
  }
  await look(...Object.keys(links))
  // The folder itself can be reached by way of a link.
  await fs.symlink(tree, path.join(m.root, 'way'), 'junction')
  await lookAtFolders(path.join(m.root, 'way'), ['a', 'a/b', 'linked', 'linked/sub'])

  // Many are looked at, and not all at the same time.
  let [now, most] = [0, 0]
  const real = fs.lstat as unknown as (...args: unknown[]) => Promise<unknown>
  const mocked = t.mock.method(fs, 'lstat', async (...args: unknown[]) => {
    most = Math.max(most, ++now)
    return real.apply(fs, args).finally(() => now--)
  })
  await look(...Array.from({ length: 1000 }, (_one, i) => `many-${i}`))
  assert.ok(mocked.mock.callCount() >= 1000 && most <= 64, `${most}`)
  mocked.mock.restore()
  // Nothing is looked up below what is not there, or is no folder: a link can come to lie there meanwhile.
  const asked = t.mock.method(fs, 'lstat')
  await look('gone/x/y', 'file/x/y')
  assert.deepEqual(asked.mock.calls.map((call) => path.basename(String(call.arguments[0]))).sort(), ['file', 'gone'])
})

test('a folder that files lie in is not gone to where it is a link to another computer', windowsOnly, async (t) => {
  const m = await make(t)
  const tree = path.join(m.root, 'tree')
  await fs.mkdir(path.join(tree, 'a'), { recursive: true })
  const made = await fs.symlink('\\\\localhost\\starbench-no-such-share', path.join(tree, 'a', 'away'), 'dir').then(() => true, () => false)
  if (!made) return t.skip('this computer lets no symbolic links be made')
  const asked = t.mock.method(fs, 'lstat')
  for (const folders of [['a', 'a/away'], ['a', 'a/away', 'a/away/x', 'a/away/x/y']]) {
    await assert.rejects(lookAtFolders(tree, folders), (err: unknown) => err instanceof OddFolder && err.amiss === 'away' && err.at === path.join(tree, 'a', 'away'))
  }
  for (const call of asked.mock.calls) assert.doesNotMatch(String(call.arguments[0]), /localhost/)
})

test('a list of files that git reads has nothing in it but their names', async (t) => {
  const m = await make(t)
  await m.record('one')
  const tables = ['0x000000000001-0x000000000002-6dede4c1.ref', '0x000000000003-0x000000000003-00c0ffee.log']
  const graphs = ['0a'.repeat(20), 'AbCdEf0123'.repeat(4), '12ab'.repeat(16)]
  const lists = [['reftable/tables.list', 'tables', tables], ['worktrees/one/reftable/tables.list', 'tables', tables], ['objects/info/commit-graphs/commit-graph-chain', 'graphs', graphs]] as const
  for (const [list, amiss, names] of lists) {
    for (const text of ['', `${names.join('\n')}\n`, names[0], `\n${names[1]}\n`]) {
      await m.put(list, text)
      await assert.doesNotReject(m.fine('config'), list)
    }
    const [name] = names
    for (const odd of [`${name}/../x`, `${name}\\..\\x`, `../${name}`, `..\\${name}`, `${name}\0`, ` ${name}`, `${name} `, `${name}\r`, `x/${name}`, `C:${name}`, `//host/share/${name}`, '..', '.', 'x', `${name}.`]) {
      await m.put(list, `${name}\n${odd}\n`)
      await assert.doesNotReject(m.odd(amiss, list), `${list}: ${JSON.stringify(odd)}`)
    }
    await m.put(list, '')
  }
  // Where the objects are shared, it lies there. There is none without its folder.
  await fs.rename(m.at('objects'), path.join(m.root, 'shared'))
  await m.link('objects', path.join(m.root, 'shared'))
  await m.fine('config')
  await m.put('objects/info/commit-graphs/commit-graph-chain', `${graphs[0]}/../x\n`)
  await m.odd('graphs', 'objects/info/commit-graphs/commit-graph-chain')
  await fs.rm(path.join(m.root, 'shared', 'info', 'commit-graphs'), { recursive: true })
  await m.fine('config')
})

test('the indexes that are asked for are told, each with what tells it apart from any there was before', async (t) => {
  const m = await make(t)
  for (const name of ['one', 'two']) await m.record(name)
  const holders = [null, m.at('worktrees/one'), m.at('worktrees/two')]
  const told = async (): Promise<[folder: string, at: string, print: string][]> => (await lookInto(m.repo, m.repo, holders)).indexes.map(({ folder, at, print }) => [folder, at, print])
  // What one can be put together from is none by itself.
  await m.put('sharedindex.aa', 'x')
  assert.deepEqual(await told(), [])
  await m.put('index', 'one index')
  await m.put('worktrees/one/index', 'another')
  const first = await told()
  assert.deepEqual(first.map(([folder, at]) => [folder, at]), [[m.at(), m.at('index')], [m.at('worktrees/one'), m.at('worktrees/one/index')]])
  // No other one is looked at, and none that is not there.
  for (const some of [[], [null], [holders[1]], [holders[2]], [m.at('worktrees/none')]]) {
    const looked = t.mock.method(fs, 'lstat')
    const indexes = (await lookInto(m.repo, m.repo, some)).indexes
    assert.deepEqual(indexes.map(({ folder }) => folder), some.flatMap((holder) => (holder === null ? [m.at()] : holder === holders[1] ? [holder] : [])))
    const seen = looked.mock.calls.map((call) => String(call.arguments[0])).filter((file) => path.basename(file) === 'index')
    // Where the record itself is not there, nothing is looked for in it.
    assert.deepEqual(seen, some.filter((holder) => holder !== m.at('worktrees/none')).map((holder) => path.join(holder ?? m.at(), 'index')))
    looked.mock.restore()
  }
  // It is the same as long as nothing changes, whatever else lies beside it. Git sets the time of the others as it reads them.
  await m.put('ORIG_HEAD', 'x')
  await fs.utimes(m.at('sharedindex.aa'), 1e9, 1e9)
  assert.deepEqual(await told(), first)

  const prints = new Set([first[0][2]])
  const steady = async (name: string, text: string): Promise<unknown> => {
    const { atime, mtime } = await fs.stat(m.at(name))
    await m.put(name, text)
    return fs.utimes(m.at(name), atime, mtime)
  }
  const changes: Record<string, () => Promise<unknown>> = {
    'written anew': () => m.put('index', 'one index, and more'),
    'as it was before': () => m.put('index', 'one index'),
    'with another time': () => fs.utimes(m.at('index'), 1e9, 1e9),
    'another one with the same time': async () => {
      await m.put('other', 'ONE INDEX')
      await fs.utimes(m.at('other'), 1e9, 1e9)
      await fs.rename(m.at('other'), m.at('index'))
    },
    'more to put it together from': () => m.put('sharedindex.bb', 'x'),
    'that with something else in it, and the same times': () => steady('sharedindex.bb', 'y')
  }
  for (const [what, act] of Object.entries(changes)) {
    await act()
    const [main, other] = await told()
    assert.deepEqual(other, first[1], what)
    assert.equal(prints.has(main[2]), false, what)
    prints.add(main[2])
  }
  // What is behind a record that is a link is not looked at, and the link is refused.
  await fs.mkdir(path.join(m.outside, 'a record'))
  await fs.symlink(path.join(m.outside, 'a record'), m.at('worktrees', 'three'), 'junction')
  const looked = t.mock.method(fs, 'lstat')
  await assert.rejects(lookInto(m.repo, m.repo, [m.at('worktrees', 'three')]), (err: unknown) => err instanceof OddFolder && err.amiss === 'link' && err.at === m.at('worktrees', 'three'))
  assert.deepEqual(looked.mock.calls.map((call) => String(call.arguments[0])).filter((file) => file.startsWith(path.join(m.at('worktrees', 'three'), path.sep))), [])
  looked.mock.restore()
  await fs.rm(m.at('worktrees', 'three'))

  for (const name of ['sharedindex.aa', 'index', 'worktrees/one/index']) {
    await fs.rm(m.at(name))
    await fs.mkdir(m.at(name))
    await assert.rejects(told(), (err: unknown) => err instanceof OddFolder && err.amiss === 'no-file' && err.at === m.at(name), name)
    // Where nothing goes by it, it does not matter what it is.
    await lookInto(m.repo)
    await fs.rmdir(m.at(name))
    await m.put(name, 'x')
  }
})

/** The short name that Windows gave a folder, where this drive keeps such names: they are the first letters, `~` and a number. */
async function shortOf(folder: string, name: string, begins: string): Promise<string | null> {
  const { ino } = await fs.lstat(path.join(folder, name), { bigint: true })
  for (let i = 1; i < 5; i++) {
    const found = await fs.lstat(path.join(folder, `${begins}~${i}`), { bigint: true }).catch(() => null)
    if (found?.ino === ino) return `${begins}~${i}`
  }
  return null
}

test('a repository is refused where its .git is found by the short name of such a folder', windowsOnly, async (t) => {
  const m = await make(t)
  for (const [i, name] of ['kept.', 'kept ', 'kept..'].entries()) {
    const holder = path.join(m.root, `holder ${i}`)
    await fs.mkdir(path.join(holder, name), { recursive: true })
    const short = await shortOf(holder, name, 'KEPT')
    if (short === null) return t.skip('this drive keeps no short names')
    const repo = path.join(m.root, `repo ${i}`)
    await fs.mkdir(repo)
    await fs.cp(m.at(), path.join(holder, 'whole'), { recursive: true })
    // As it would be by its own name, the one by its short name is refused.
    for (const link of [path.join(holder, name, 'git'), path.join(holder, short, 'git')]) {
      await fs.mkdir(link, { recursive: true })
      await fs.symlink(link, path.join(repo, '.git'), 'junction')
      for (const look of [lookInto, lookForLinks]) {
        await assert.rejects(look(repo), (err: unknown) => err instanceof OddFolder && err.amiss === 'path' && !err.passing && /kept[. ]+[\\/]git$/.test(err.at), `${look.name} ${JSON.stringify(link)}`)
      }
      await fs.rm(path.join(repo, '.git'))
    }
    // A short name by itself is none of that.
    const plain = path.join(holder, 'a longer name')
    await fs.rename(path.join(holder, 'whole'), plain)
    await fs.symlink(path.join(holder, (await shortOf(holder, 'a longer name', 'ALONGE'))!), path.join(repo, '.git'), 'junction')
    await lookInto(repo)
    await fs.rm(path.join(repo, '.git'))
  }
})

test('a repository is refused by a path with a name in it that Windows takes for another', windowsOnly, async (t) => {
  const odd = (at: string) => (err: unknown): boolean => err instanceof OddFolder && err.amiss === 'path' && err.at === at && !err.passing
  for (const name of ['repo.', 'repo ', 'x./repo', 'x . /repo']) {
    const m = await make(t, name)
    await assert.rejects(lookInto(m.repo), odd(m.repo), name)
    await assert.rejects(lookForLinks(m.repo), odd(m.repo), name)
    // So is one that a link leads to: what the link says is gone by as it is, and where git is run by that path is not.
    const way = path.join(m.root, 'way')
    await fs.symlink(m.repo, way, 'junction')
    await assert.rejects(lookInto(way), odd(m.repo), name)
  }
  // And one that is known by such a path, whatever it leads to, and one whose .git folder lies at such a place.
  const m = await make(t)
  await fs.symlink(m.repo, path.join(m.root, 'way.'), 'junction')
  await assert.rejects(lookInto(path.join(m.root, 'way.')), odd(path.join(m.root, 'way.')))
  const place = path.join(m.root, 'x.', 'git')
  await fs.mkdir(path.dirname(place))
  await fs.rename(m.at(), place)
  await fs.symlink(place, m.at(), 'junction')
  await assert.rejects(lookInto(m.repo), odd(place))
  await fs.rm(m.at())
  await fs.rename(place, m.at())
  await m.fine('config')
})

test('all that can be amiss in a .git folder is said in two ways, with the place and a way out', () => {
  const all: Amiss[] = ['part', 'commondir', 'alternates', 'record', 'link', 'away', 'name', 'no-file', 'large', 'long', 'many', 'broken', 'unread', 'changing', 'path', 'graphs', 'tables']
  const said = new Set<string>()
  for (const amiss of all) {
    const [english, told] = saidOfFolder(amiss, 'D:\\r\\.git\\x')
    for (const text of [english, told]) assert.ok(text.includes('D:\\r\\.git\\x'), text)
    assert.match(english, /^Git was not run: /)
    assert.match(told, /没有运行 git/)
    assert.doesNotMatch(english, /\p{Script=Han}/u)
    assert.match(told, /再试一次/)
    said.add(told)
  }
  assert.equal(said.size, all.length)
  // Told as what it is, and not as a danger.
  assert.match(saidOfFolder('unread', 'x')[1], /^暂时读不到 x，.*稍后再试一次/)
  assert.match(saidOfFolder('large', 'x')[1], /太大了（超过 4 MB）/)
  assert.match(saidOfFolder('long', 'x')[1], /太大了/)
  assert.match(saidOfFolder('broken', 'x', '12')[1], /第 12 行写得不对/)
  assert.match(saidOfFolder('broken', 'x')[1], /有的地方写得不对/)
  // An index, by the name in it where there is one to tell.
  for (const name of [undefined, '../x']) {
    const [english, told] = saidOfIndex('D:\\r\\.git\\index', name)
    for (const text of [english, told]) {
      assert.ok(text.includes('D:\\r\\.git\\index') && text.includes('../x') === (name !== undefined), text)
      // How to make a new one is told later, once nothing else is amiss (worktrees.ts).
      assert.doesNotMatch(text, /git reset/)
    }
    assert.match(told, /先留着，不要删.*重新建好索引之前，应用不会提交或合并；等其他问题都没有了/)
    assert.doesNotMatch(english, /\p{Script=Han}/u)
    assert.match(told, /^没有运行 git：.*再试一次.*先不要自己在这个仓库里运行 git/)
  }
  // One with a folder that nobody can tell. There are such repositories, so it is not told as a danger.
  const [english, told] = saidOfCoding('D:\\r\\.git\\index', 'x/y')
  for (const text of [english, told]) assert.ok(text.includes('D:\\r\\.git\\index') && text.includes('x/y') && text.includes('GBK'), text)
  assert.match(english, /^Git was not run: .*try again/)
  assert.doesNotMatch(english, /\p{Script=Han}/u)
  assert.match(told, /^没有运行 git：.*UTF-8 的名字并提交，再试一次。.*不清楚来历的话，不要在里面运行 git。$/)
})
