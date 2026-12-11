// Run with: node --test test/folder-trust.test.ts
//
// Where the way to a folder leads, and whether the person's yes to it still holds. The computers
// on the network that are named here do not exist (`.invalid`): every call for a path on one of
// them is answered by the test, and one that should not have been made is written down.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { folderAsked, mayRead, pathsOf, placeAgreed, placeDue, standingOf, trustTold, whereIs } from '../src/main/folder-trust.ts'
import { gitEnv, gitProgram } from '../src/main/git.ts'
import { system32 } from '../src/main/program-path.ts'
import { follow, hostOf, leadsThere, leadsTo, linksLeadTo, samePlace, staysWith, writtenOut } from '../src/main/real-path.ts'
import * as model from '../src/main/settings-model.ts'
import type { StoredSettings } from '../src/main/settings-model.ts'
import { worktreeFolder } from '../src/shared/worktree.ts'

const windows = process.platform === 'win32'
const windowsOnly = { skip: windows ? false : 'Windows only' }

/** A folder for a test, by where it really is, and gone again after it. */
async function scratch(t: TestContext): Promise<string> {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench trust ')))
  t.after(() => fs.rm(base, { recursive: true, force: true }))
  return base
}

/** Makes a symbolic link. Where this computer lets none be made, the test is skipped, and this says so. */
async function linked(t: TestContext, target: string, link: string): Promise<boolean> {
  try {
    await fs.symlink(target, link, 'dir')
    return true
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EPERM') throw err
    t.skip('this computer lets no symbolic links be made')
    return false
  }
}

/** Settings in which the person said yes to folders, each with where it led then, if that is written down. */
function yesTo(...folders: [folder: string, place?: string][]): StoredSettings {
  return folders.reduce<StoredSettings>(
    (settings, [folder, place]) => (place === undefined ? model.trustFolders(settings, [folder], windows) : model.trustFolder(settings, folder, place, windows)),
    model.trustFolders(model.readSettings({}), [], windows)
  )
}

/** The top of a drive that this computer does not have. The last letters often stand for shares, and are left alone. */
async function noDrive(): Promise<string | undefined> {
  for (const letter of windows ? 'QPONMLKJIHG' : '') {
    const top = `${letter}:\\`
    if (!(await fs.stat(top).then(() => true, () => false))) return top
  }
}

const NAS = '\\\\starbench-nas.invalid\\share'

/**
 * Computers on the network, made up: `there` holds what is on them, by its path, and where a link
 * leads. A computer that is `off` does not answer. `asked` are the calls for a path on any computer
 * but this one, the first part of it. A `realpath` goes there by way of a link on this one as well.
 */
function network(t: TestContext, there: Map<string, string | null>, off = new Set<string>()): string[] {
  const asked: string[] = []
  const { lstat, readlink } = fs
  /** Where a link leads, and null for what is none: as it is on this computer, and as it is made up on any other. */
  const linkAt = async (call: string, target: string): Promise<string | null> => {
    const host = hostOf(target)
    if (host === null) return (await lstat(target)).isSymbolicLink() ? readlink(target) : null
    asked.push(`${call} ${host}`)
    // What Windows answers for a share that it does not find is no "not there" to Node.
    if (off.has(host)) throw Object.assign(new Error('off'), { code: 'UNKNOWN' })
    const known = there.get(target)
    if (known === undefined) throw Object.assign(new Error('not there'), { code: 'ENOENT' })
    return known
  }
  for (const name of ['lstat', 'readlink', 'stat', 'readdir', 'readFile', 'open'] as const) {
    const real = fs[name] as (...args: unknown[]) => unknown
    t.mock.method(fs, name, async (...args: unknown[]) => {
      const target = String(args[0])
      if (hostOf(target) === null) return real.apply(fs, args)
      const known = await linkAt(name, target)
      return name === 'lstat' ? { isSymbolicLink: () => known !== null, isDirectory: () => known === null } : known
    })
  }
  // The system would follow the links by itself, and look for these computers. So it is not asked.
  t.mock.method(fs, 'realpath', async (target: string) => {
    let at = path.parse(target).root
    const rest = path.relative(at, target).split(path.sep).filter(Boolean)
    for (let name = rest.shift(); name !== undefined; name = rest.shift()) {
      const link = await linkAt('realpath', path.join(at, name))
      const next = path.resolve(at, link ?? name)
      at = link === null ? next : path.parse(next).root
      if (link !== null) rest.unshift(...path.relative(at, next).split(path.sep).filter(Boolean))
    }
    if (at === path.parse(at).root) await linkAt('realpath', at)
    return at
  })
  return asked
}

test('a folder is led to by its own path, or by the links on it, wherever on it they are', async (t) => {
  const base = await scratch(t)
  const real = path.join(base, 'real', 'packages', 'app')
  await fs.mkdir(real, { recursive: true })
  assert.deepEqual(await leadsTo(real), { kind: 'there', place: real, linked: false })
  // Written another way, it is the same.
  assert.deepEqual(await leadsTo(`${real}${path.sep}..${path.sep}app${path.sep}`), { kind: 'there', place: real, linked: false })

  // The folder itself, one above it, and one by way of another.
  await fs.symlink(real, path.join(base, 'app'), 'junction')
  await fs.symlink(path.join(base, 'real'), path.join(base, 'repo'), 'junction')
  await fs.symlink(path.join(base, 'repo', 'packages'), path.join(base, 'short'), 'junction')
  for (const names of [['app'], ['repo', 'packages', 'app'], ['short', 'app']]) {
    assert.deepEqual(await leadsTo(path.join(base, ...names)), { kind: 'there', place: real, linked: true }, names.join('/'))
  }

  // What is not there is told with where it would be.
  assert.deepEqual(await leadsTo(path.join(real, 'new', 'x')), { kind: 'missing', place: path.join(real, 'new', 'x'), linked: false })
  assert.deepEqual(await leadsTo(path.join(base, 'short', 'new')), { kind: 'missing', place: path.join(base, 'real', 'packages', 'new'), linked: true })
  await fs.symlink(path.join(base, 'gone'), path.join(base, 'nowhere'), 'junction')
  assert.deepEqual(await leadsTo(path.join(base, 'nowhere', 'x')), { kind: 'missing', place: path.join(base, 'gone', 'x'), linked: true })
  assert.deepEqual(await leadsTo(path.parse(base).root), { kind: 'there', place: path.parse(base).root, linked: false })
})

test('where a link leads that cannot be told, the folder leads nowhere that is said', async (t) => {
  const base = await scratch(t)
  await fs.mkdir(path.join(base, 'in', 'deep'), { recursive: true })
  await fs.mkdir(path.join(base, 'next'))
  await fs.symlink(path.join(base, 'round'), path.join(base, 'about'), 'junction')
  await fs.symlink(path.join(base, 'about'), path.join(base, 'round'), 'junction')
  assert.deepEqual(await leadsTo(path.join(base, 'about')), { kind: 'unclear' })
  // Not put together with path.join, which would tidy it up.
  if (!(await linked(t, ['deep', '..', '..', 'next'].join(path.sep), path.join(base, 'in', 'down')))) return
  assert.deepEqual(await leadsTo(path.join(base, 'in', 'down')), { kind: 'unclear' })
  // Behind a junction, up and out of where that leads: the system takes it to somewhere else.
  await linked(t, path.join('..', '..', 'next'), path.join(base, 'in', 'deep', 'up'))
  assert.deepEqual(await leadsTo(path.join(base, 'in', 'deep', 'up')), { kind: 'there', place: path.join(base, 'next'), linked: true })
  await fs.symlink(path.join(base, 'in'), path.join(base, 'to-in'), 'junction')
  assert.deepEqual(await leadsTo(path.join(base, 'to-in', 'deep', 'up')), { kind: 'unclear' })
})

test('a link from the root of the drive, a device and a name with a colon tell nothing either', windowsOnly, async (t) => {
  const base = await scratch(t)
  assert.deepEqual(await leadsTo(`${base}:$I30`), { kind: 'unclear' })
  for (const [name, says] of [
    ['rooted', '\\Windows'],
    ['device', '\\\\?\\GLOBALROOT\\Device\\Mup\\starbench-nas.invalid\\share'],
    ['nameless', '\\\\starbench-nas.invalid']
  ]) {
    // Node would write the first one out in full. Git makes it as it is, and so does this.
    spawnSync(system32('cmd.exe'), ['/d', '/c', 'mklink', '/D', path.join(base, name), says])
    if ((await fs.readlink(path.join(base, name)).catch(() => null)) === null) return t.skip('this computer lets no symbolic links be made')
    const way = await leadsTo(path.join(base, name))
    // Windows reads the second one as a place on this computer where nothing is, or as a device.
    assert.ok(way.kind === 'unclear' || (name === 'device' && way.kind === 'missing'), `${name}: ${JSON.stringify(way)}`)
  }
})

test('the system has the last word where a folder leads to the place that was said yes to, and is asked nowhere else', async (t) => {
  const base = await scratch(t)
  const [place, other, link] = ['place', 'other', 'link'].map((name) => path.join(base, name))
  for (const dir of [place, other]) await fs.mkdir(dir)
  await fs.symlink(place, link, 'junction')
  const real = fs.realpath
  const asked: string[] = []
  /** What the system says of a path, where it is not to say what it does. */
  const says = new Map<string, string | { code: string }>()
  t.mock.method(fs, 'realpath', async (target: string) => {
    asked.push(target)
    const said = says.get(target)
    if (typeof said === 'object') throw Object.assign(new Error(said.code), said)
    return said ?? real(target)
  })
  const there = { kind: 'there', place, linked: true }
  assert.deepEqual(await leadsTo(link, place), there)
  assert.deepEqual(asked.sort(), [link, place].sort())

  // By the same path, it goes somewhere else.
  says.set(link, other)
  assert.deepEqual(await leadsTo(link, place), { kind: 'unclear' })
  const how = await standingOf(yesTo([link, place]), link, windows)
  assert.deepEqual([mayRead(how), whereIs(how), trustTold(how)], [false, 'moved', { kind: 'unclear' }])
  // Nowhere, or only by that path.
  says.set(link, { code: 'ENOENT' })
  assert.deepEqual(await leadsTo(link, place), { ...there, kind: 'missing' })
  says.set(place, { code: 'EISDIR' })
  assert.deepEqual(await leadsTo(link, place), { ...there, kind: 'missing' })
  says.delete(link)
  assert.deepEqual(await leadsTo(link, place), { kind: 'unclear' })
  // Of neither of them, as on some drives.
  says.set(link, { code: 'EISDIR' })
  assert.deepEqual(await leadsTo(link, place), there)

  // Told as the same place, which another one can be told as where it is no text.
  const untold = path.join(base, `place${String.fromCharCode(0xfffd)}`)
  for (const one of [link, place]) says.set(one, untold)
  assert.deepEqual(await leadsTo(link, place), { kind: 'unclear' })

  // Nobody said yes to where it leads, or it leads there with no link on the way: nothing is asked
  // of the system. Nor is it where the folder is only listed.
  asked.length = 0
  assert.deepEqual(await linksLeadTo(link, place), there)
  assert.deepEqual(await leadsTo(link), there)
  assert.deepEqual(await leadsTo(link, other), there)
  assert.deepEqual(await leadsTo(place, place), { ...there, linked: false })
  assert.deepEqual(asked, [])
})

test('another computer is gone to only where the person named it, or said yes to it', windowsOnly, async (t) => {
  const base = await scratch(t)
  const work = path.join(base, 'work')
  if (!(await linked(t, `${NAS}\\work`, work))) return
  const there = new Map<string, string | null>([[`${NAS}\\work`, null], [`${NAS}\\work\\app`, null], [`${NAS}\\work\\old`, null]])
  const asked = network(t, there)
  const app = path.join(work, 'app')

  // Told by what the link says, and nobody went there.
  assert.deepEqual(await leadsTo(app), { kind: 'away', place: `${NAS}\\work\\app` })
  assert.deepEqual(await leadsTo(app, path.join(base, 'elsewhere')), { kind: 'away', place: `${NAS}\\work\\app` })
  assert.deepEqual(await leadsTo(app, '\\\\other.invalid\\share\\work\\app'), { kind: 'away', place: `${NAS}\\work\\app` })
  assert.equal(asked.length, 0)

  // With their yes it is followed there as well: a folder on it can become a link too.
  assert.deepEqual(await leadsTo(app, `${NAS}\\work\\app`), { kind: 'there', place: `${NAS}\\work\\app`, linked: true })
  assert.deepEqual([...new Set(asked)], ['lstat starbench-nas.invalid', 'realpath starbench-nas.invalid'])
  asked.length = 0
  there.set(`${NAS}\\work\\app`, 'old')
  assert.deepEqual(await leadsTo(app, `${NAS}\\work\\app`), { kind: 'there', place: `${NAS}\\work\\old`, linked: true })
  // Their own path to it needs no yes for that. Where it is another place by now, nothing but the
  // names on the way was looked at.
  assert.deepEqual(await leadsTo(`${NAS}\\work\\app`), { kind: 'there', place: `${NAS}\\work\\old`, linked: true })
  assert.deepEqual([...new Set(asked)], ['lstat starbench-nas.invalid', 'readlink starbench-nas.invalid'])

  // From a computer got to by a link, none leads on to a third one or back to this one: told that
  // it did, the person would be asked about the one and the other in turn, without an end.
  for (const on of ['\\\\third.invalid\\share\\x', path.join(base, 'here')]) {
    there.set(`${NAS}\\work\\app`, on)
    assert.deepEqual(await leadsTo(app, `${NAS}\\work\\app`), { kind: 'unclear' }, on)
  }
  // From a folder of their own there, a link to a third one is told, and one back here is followed.
  there.set(`${NAS}\\work\\app`, '\\\\third.invalid\\share\\x')
  assert.deepEqual(await leadsTo(`${NAS}\\work\\app`), { kind: 'away', place: '\\\\third.invalid\\share\\x' })
  there.set(`${NAS}\\work\\app`, base)
  assert.deepEqual(await leadsTo(`${NAS}\\work\\app`), { kind: 'there', place: base, linked: true })
  assert.deepEqual(asked.filter((one) => one.includes('third.invalid') || one.includes('other.invalid')), [])
})

test('a computer that does not answer has changed nothing', windowsOnly, async (t) => {
  const base = await scratch(t)
  const work = path.join(base, 'work')
  if (!(await linked(t, `${NAS}\\work`, work))) return
  const off = new Set<string>()
  const there = new Map<string, string | null>([[`${NAS}\\work`, null]])
  network(t, there, off)
  const settings = yesTo([work, `${NAS}\\work`], [`${NAS}\\work`, `${NAS}\\work`])
  const look = (folder: string) => standingOf(settings, folder, windows)
  for (const folder of [work, `${NAS}\\work`]) assert.equal(mayRead(await look(folder)), true, folder)
  off.add('starbench-nas.invalid')
  for (const folder of [work, `${NAS}\\work`]) {
    const how = await look(folder)
    assert.deepEqual([how.way.kind, mayRead(how), whereIs(how), trustTold(how)], ['missing', false, 'missing', { kind: 'trusted' }], folder)
  }
})

test('a folder above it that may not be looked at does not stand in the way', async (t) => {
  const base = await scratch(t)
  const closed = path.join(base, 'closed')
  const app = path.join(closed, 'inner', 'app')
  await fs.mkdir(app, { recursive: true })
  const lstat = fs.lstat as (...args: unknown[]) => unknown
  const denied = new Set([closed, path.dirname(app)])
  t.mock.method(fs, 'lstat', async (...args: unknown[]) => {
    if (denied.has(String(args[0]))) throw Object.assign(new Error('EPERM'), { code: 'EPERM' })
    return lstat.apply(fs, args)
  })
  assert.deepEqual(await leadsTo(app), { kind: 'there', place: app, linked: false })
  // It could be a link, so nothing that goes up out of it is taken at its word.
  if (await linked(t, path.join('..', '..', 'next'), path.join(closed, 'inner', 'up'))) {
    assert.deepEqual(await leadsTo(path.join(closed, 'inner', 'up')), { kind: 'unclear' })
  }
  // This is for the way to a folder itself. What lies in one is not found by such a way.
  await assert.rejects(follow(app, base), { code: 'EPERM' })
  // The folder itself has to be one they can look at.
  denied.add(app)
  assert.deepEqual(await leadsTo(app), { kind: 'missing', place: app, linked: false })
})

test('two spellings name the same place, and a link to a folder by almost its name is none to itself', () => {
  const here = path.join(path.parse(os.tmpdir()).root, 'Work', 'App')
  assert.ok(samePlace(here, `${here}${path.sep}`))
  assert.equal(samePlace(here, here.toUpperCase()), windows)
  // Only in that: a name with a space at its end is another one.
  assert.equal(samePlace(here, `${here} `), false)
  assert.ok(leadsThere({ kind: 'there', place: here, linked: false }, here, here))
  // Not there for now, it would still be there.
  assert.ok(leadsThere({ kind: 'missing', place: here, linked: false }, here, here))
  assert.ok(leadsThere({ kind: 'there', place: `${here}2`, linked: true }, here, `${here}2`))
  assert.equal(leadsThere({ kind: 'there', place: `${here}2`, linked: true }, here, here), false)
  // Where letters of either case make two names, such a link leads to another folder.
  assert.equal(leadsThere({ kind: 'there', place: windows ? here.toUpperCase() : here, linked: true }, here, here), false)
  for (const way of [{ kind: 'away', place: here }, { kind: 'unclear' }] as const) assert.equal(leadsThere(way, here, here), false)
})

test('a drive with nothing after it is all of the drive, and not where the app is on it', windowsOnly, async () => {
  // The drive the test runs on, in a folder further down: by its letter alone, Windows means that folder.
  const drive = process.cwd().slice(0, 2)
  const top = `${drive}\\`
  assert.notEqual(path.resolve(drive), top)
  assert.equal(writtenOut(drive), top)
  assert.ok(samePlace(drive, top.toLowerCase()))
  assert.deepEqual(await leadsTo(drive), { kind: 'there', place: top, linked: false })
  const folder = worktreeFolder(top, 'one', true)
  for (const settings of [yesTo([top, top]), yesTo([top])]) {
    assert.equal(folderAsked(settings, folder, true), top)
    assert.equal(placeDue(settings, folder, true), folder)
  }
})

test('all of a drive or of a share can be what is not there, by its name and by a link', windowsOnly, async (t) => {
  const base = await scratch(t)
  const top = await noDrive()
  if (top) {
    for (const folder of [top, top.slice(0, 2)]) assert.deepEqual(await leadsTo(folder), { kind: 'missing', place: top, linked: false }, folder)
    const link = path.join(base, 'link')
    await fs.symlink(top, link, 'junction')
    assert.deepEqual(await leadsTo(link), { kind: 'missing', place: top, linked: true })
    const how = await standingOf(yesTo([link, top]), link, windows)
    assert.deepEqual([mayRead(how), whereIs(how), trustTold(how)], [false, 'missing', { kind: 'trusted' }])
  }

  const share = path.join(base, 'share')
  if (!(await linked(t, NAS, share))) return
  const all = `${NAS}\\`
  const off = new Set<string>()
  const asked = network(t, new Map([[all, null]]), off)
  // Behind a link, it is looked at only with a yes to it.
  assert.deepEqual(await leadsTo(share), { kind: 'away', place: all })
  assert.equal(asked.length, 0)
  for (const kind of ['there', 'missing']) {
    assert.deepEqual(await leadsTo(share, all), { kind, place: all, linked: true })
    assert.deepEqual(await leadsTo(NAS), { kind, place: all, linked: false })
    off.add('starbench-nas.invalid')
  }
})

test('a yes holds while the folder leads where it did, and nothing needs to be written down for one with no link', async (t) => {
  const base = await scratch(t)
  const app = path.join(base, 'repo', 'app')
  const outside = path.join(base, 'outside')
  for (const dir of [app, outside]) await fs.mkdir(dir, { recursive: true })
  const look = (settings: StoredSettings, folder = app) => standingOf(settings, folder, windows)
  const none = yesTo()
  const old = yesTo([app])
  const noted = yesTo([app, app])

  // Before anybody was asked.
  const first = await look(none)
  assert.deepEqual([mayRead(first), whereIs(first), trustTold(first)], [false, 'there', { kind: 'ask' }])
  assert.equal(placeAgreed(first, undefined), app)
  for (const settings of [old, noted]) {
    const how = await look(settings)
    assert.deepEqual([mayRead(how), whereIs(how), trustTold(how)], [true, 'there', { kind: 'trusted' }])
  }

  // It is not there for now, which is no change, and it is the same folder once it is back.
  await fs.rename(app, `${app}2`)
  for (const settings of [old, noted]) {
    const how = await look(settings)
    assert.deepEqual([mayRead(how), whereIs(how), trustTold(how)], [false, 'missing', { kind: 'trusted' }])
  }
  const gone = await look(none)
  assert.deepEqual([trustTold(gone), placeAgreed(gone, undefined)], [{ kind: 'ask' }, undefined])

  // A link came to be in its place, or in that of a folder above it: the yes holds no more.
  await fs.symlink(outside, app, 'junction')
  const swapped = await look(noted)
  assert.deepEqual([mayRead(swapped), whereIs(swapped), trustTold(swapped)], [false, 'moved', { kind: 'ask', leads: outside, said: true, before: app }])
  // Nor does one from before it was written down where the folder led. That cannot be told then.
  const unknown = await look(old)
  assert.deepEqual([mayRead(unknown), whereIs(unknown), trustTold(unknown)], [false, 'moved', { kind: 'ask', leads: outside, said: true }])
  assert.deepEqual(trustTold(await look(none)), { kind: 'ask', leads: outside })
  await fs.rm(app)
  await fs.rename(path.join(base, 'repo'), path.join(base, 'real'))
  await fs.mkdir(path.join(base, 'real', 'app'))
  await fs.symlink(path.join(base, 'real'), path.join(base, 'repo'), 'junction')
  assert.deepEqual(trustTold(await look(noted)), { kind: 'ask', leads: path.join(base, 'real', 'app'), said: true, before: app })

  // With their yes to where it leads now, it holds there, and only there.
  const again = model.trustFolder(noted, app, placeAgreed(await look(noted), path.join(base, 'real', 'app')) ?? '', windows)
  assert.equal(mayRead(await look(again)), true)
  await fs.rm(path.join(base, 'repo'))
  await fs.mkdir(app, { recursive: true })
  assert.deepEqual(trustTold(await look(again)), { kind: 'ask', said: true, before: path.join(base, 'real', 'app') })
  assert.equal(mayRead(await look(noted)), true)
})

test('a yes is to the place that was shown, and to no other', async (t) => {
  const base = await scratch(t)
  const app = path.join(base, 'app')
  const one = path.join(base, 'one')
  const two = path.join(base, 'two')
  for (const dir of [one, two]) await fs.mkdir(dir)
  await fs.symlink(one, app, 'junction')
  const look = () => standingOf(yesTo(), app, windows)
  assert.equal(placeAgreed(await look(), one), one)
  if (windows) assert.equal(placeAgreed(await look(), one.toUpperCase()), one)
  // Shown the folder alone, they said yes to no link.
  for (const shown of [undefined, null, 5, '', app, two]) assert.throws(() => placeAgreed({ ...standing, way: { kind: 'there', place: one, linked: true } }, shown), /刚刚又变了/, String(shown))
  const told = trustTold(await look())
  await fs.rm(app)
  await fs.symlink(two, app, 'junction')
  assert.deepEqual(told, { kind: 'ask', leads: one })
  const changed = await look()
  assert.throws(() => placeAgreed(changed, one), /刚刚又变了/)
  // Shown a place, they said no yes to the folder itself.
  await fs.rm(app)
  await fs.mkdir(app)
  const plain = await look()
  assert.throws(() => placeAgreed(plain, two), /刚刚又变了/)
  assert.equal(placeAgreed(plain, undefined), app)
  assert.throws(() => placeAgreed({ ...plain, way: { kind: 'unclear' } }, app), /看不出它通向哪里/)
  assert.deepEqual(trustTold({ ...plain, way: { kind: 'unclear' } }), { kind: 'unclear' })
})
const standing = { said: false, due: '', holds: false }

test('a place on another computer is written down as it was shown, and gone to from then on', windowsOnly, async (t) => {
  const base = await scratch(t)
  const work = path.join(base, 'work')
  if (!(await linked(t, `${NAS}\\work`, work))) return
  const asked = network(t, new Map([[`${NAS}\\work`, `${NAS}\\real`], [`${NAS}\\real`, null]]))

  const first = await standingOf(yesTo(), work, windows)
  assert.deepEqual(trustTold(first), { kind: 'ask', leads: `${NAS}\\work`, away: true })
  assert.throws(() => placeAgreed(first, undefined), /刚刚又变了/)
  const settings = yesTo([work, placeAgreed(first, `${NAS}\\work`)])
  assert.equal(asked.length, 0, 'nobody went there, not even with the yes')

  // It turns out to lead on from there. They are asked once more, and that was all.
  const second = await standingOf(settings, work, windows)
  assert.deepEqual(trustTold(second), { kind: 'ask', leads: `${NAS}\\real`, said: true, before: `${NAS}\\work` })
  const settled = model.trustFolder(settings, work, placeAgreed(second, `${NAS}\\real`) ?? '', windows)
  assert.equal(mayRead(await standingOf(settled, work, windows)), true)
})

test('a worktree goes with the yes to its repository, and is to lie in it wherever that leads', async (t) => {
  const base = await scratch(t)
  const real = path.join(base, 'real')
  const repo = path.join(base, 'repo')
  await fs.mkdir(real)
  await fs.symlink(real, repo, 'junction')
  const folder = worktreeFolder(repo, 'one', windows)
  const settings = yesTo([repo, real])
  assert.equal(folderAsked(settings, folder, windows), repo)
  assert.equal(folderAsked(settings, repo, windows), repo)
  assert.equal(placeDue(settings, folder, windows), worktreeFolder(real, 'one', windows))
  assert.equal(placeDue(settings, repo, windows), real)
  // Without a yes, or with one from before places were written down, everything is to be where its path says.
  for (const without of [yesTo(), yesTo([repo])]) {
    assert.equal(folderAsked(without, folder, windows), repo)
    assert.equal(placeDue(without, folder, windows), folder)
    assert.equal(placeDue(without, repo, windows), repo)
  }
  // An earlier build remembered the folder of a worktree as a workspace of its own, where it was said yes to.
  const own = yesTo([folder, path.join(base, 'elsewhere')], [repo, real])
  assert.equal(folderAsked(own, folder, windows), folder)
  assert.equal(placeDue(own, folder, windows), path.join(base, 'elsewhere'))
})

test('the paths a folder goes by are its own, where it was said yes to, and where it leads now', async (t) => {
  const base = await scratch(t)
  const [real, repo, before] = ['real', 'repo', 'before'].map((name) => path.join(base, name))
  await fs.mkdir(real)
  await fs.symlink(real, repo, 'junction')
  assert.deepEqual(await pathsOf(yesTo(), real, windows), [real])
  assert.deepEqual(await pathsOf(yesTo(), repo, windows), [repo, real])
  assert.deepEqual(await pathsOf(yesTo([repo, real]), `${repo}${path.sep}x${path.sep}..`, windows), [repo, real])
  assert.deepEqual(await pathsOf(yesTo([repo, before]), repo, windows), [repo, before, real])
  // One that is not there, by way of a link or not.
  assert.deepEqual(await pathsOf(yesTo([before, real]), before, windows), [before, real])
  assert.deepEqual(await pathsOf(yesTo(), path.join(repo, 'new'), windows), [path.join(repo, 'new'), path.join(real, 'new')])
  // Where the way to it leads cannot be told.
  await fs.symlink(path.join(base, 'round'), path.join(base, 'about'), 'junction')
  await fs.symlink(path.join(base, 'about'), path.join(base, 'round'), 'junction')
  assert.equal(await pathsOf(yesTo([path.join(base, 'about'), real]), path.join(base, 'about'), windows), null)

  // The system is asked how it writes the place, and not the way to it. A drive letter can stand for a folder.
  const asked: string[] = []
  let says: string | null = path.join(base, 'as written')
  t.mock.method(fs, 'realpath', async (target: string) => {
    asked.push(target)
    if (says === null) throw Object.assign(new Error('not told'), { code: 'EISDIR' })
    return says
  })
  assert.deepEqual(await pathsOf(yesTo([repo, before]), repo, windows), [repo, before, real, says])
  assert.deepEqual(await pathsOf(yesTo([repo, real]), repo, windows), [repo, real, says])
  assert.deepEqual(asked, [real, real])
  // Some drives cannot tell that. Where it may be another place than it is told as, nobody can tell.
  says = null
  assert.deepEqual(await pathsOf(yesTo(), repo, windows), [repo, real])
  says = `${real}${String.fromCharCode(0xfffd)}`
  assert.equal(await pathsOf(yesTo(), repo, windows), null)
  // Nothing is asked of it for what is not there.
  asked.length = 0
  assert.deepEqual(await pathsOf(yesTo(), path.join(repo, 'new'), windows), [path.join(repo, 'new'), path.join(real, 'new')])
  assert.deepEqual(asked, [])
})

test('the paths of a folder are found without going to a computer that nobody said yes to', windowsOnly, async (t) => {
  const base = await scratch(t)
  const work = path.join(base, 'work')
  if (!(await linked(t, `${NAS}\\work`, work))) return
  const asked = network(t, new Map([[`${NAS}\\work`, null]]))
  for (const settings of [yesTo(), yesTo([work, base])]) {
    const [own, ...others] = (await pathsOf(settings, work, windows)) ?? []
    assert.deepEqual([own, others.at(-1)], [work, `${NAS}\\work`])
  }
  // With their yes, but only to be compared with a folder that has no path there: by what is written down, and what the link says.
  const settings = yesTo([work, `${NAS}\\work`])
  const apart = [base, '\\\\third.invalid\\share\\work', '\\\\?\\GLOBALROOT\\Device\\x']
  assert.deepEqual(await pathsOf(settings, work, windows, apart), [work, `${NAS}\\work`])
  assert.deepEqual(asked, [])
  for (const near of [undefined, [...apart, `${NAS.toUpperCase()}\\other`]]) {
    assert.deepEqual(await pathsOf(settings, work, windows, near), [work, `${NAS}\\work`])
    assert.deepEqual([...new Set(asked.splice(0))], ['lstat starbench-nas.invalid', 'realpath starbench-nas.invalid'])
  }
})

test('a path stays with others on this computer, and on another one only where one of them is on that', () => {
  const others = ['D:\\a', '\\\\NAS.invalid\\share', '\\\\?\\GLOBALROOT\\Device\\x']
  for (const path of ['C:\\b', '\\\\?\\C:\\b', '\\\\nas.invalid\\else\\b', '\\\\?\\UNC\\nas.INVALID\\share']) assert.equal(staysWith(path, others, true), true, path)
  for (const path of ['\\\\third.invalid\\share', '\\\\.\\pipe\\x', '\\\\?\\GLOBALROOT\\Device\\x']) assert.equal(staysWith(path, others, true), false, path)
  assert.equal(staysWith('\\\\nas.invalid\\share', [], true), false)
  // Elsewhere a path names no computer.
  assert.equal(staysWith('//nas/share', [], false), true)
})

test('a pull that makes a link of the folder, or of one above it, ends the yes', async (t) => {
  const program = gitProgram()
  if (!program || spawnSync(program, ['--version']).error) return t.skip('there is no git here')
  const base = await scratch(t)
  const env = gitEnv(process.env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(base, 'gitconfig') })
  const git = (cwd: string, ...args: string[]): string => execFileSync(program, args, { cwd, env, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  for (const [key, value] of [['user.name', 'Scratch'], ['user.email', 'scratch@example.invalid'], ['core.symlinks', 'true'], ['commit.gpgsign', 'false']]) git(base, 'config', '--global', key, value)

  for (const [at, target] of [['packages/app', '../../outside'], ['packages', '../outside']]) {
    const theirs = path.join(base, `theirs ${at.length}`)
    const mine = path.join(base, `mine ${at.length}`)
    const outside = path.join(base, 'outside')
    await fs.mkdir(path.join(outside, 'app'), { recursive: true })
    await fs.mkdir(path.join(theirs, 'packages', 'app'), { recursive: true })
    await fs.writeFile(path.join(theirs, 'packages', 'app', 'a.txt'), 'a')
    git(theirs, 'init', '-q', '-b', 'main', '.')
    git(theirs, 'add', '.')
    git(theirs, 'commit', '-q', '-m', 'first')
    git(base, 'clone', '-q', theirs, mine)
    const app = path.join(mine, 'packages', 'app')
    const settings = yesTo([app, app])
    assert.equal(mayRead(await standingOf(settings, app, windows)), true)

    // The link as a commit holds it, made without one on this computer.
    git(theirs, 'rm', '-q', '-r', at)
    await fs.writeFile(path.join(base, 'target'), target)
    const blob = git(theirs, 'hash-object', '-w', '--no-filters', path.join(base, 'target'))
    git(theirs, 'update-index', '--add', '--cacheinfo', `120000,${blob},${at}`)
    git(theirs, 'commit', '-q', '-m', 'a link')
    // It says nothing about it.
    assert.equal(git(mine, 'pull', '-q', '--ff-only'), '')
    if (!(await fs.lstat(path.join(mine, ...at.split('/')))).isSymbolicLink()) return t.skip('git makes no links here')

    const how = await standingOf(settings, app, windows)
    const leads = at === 'packages' ? path.join(outside, 'app') : outside
    assert.deepEqual([mayRead(how), trustTold(how)], [false, { kind: 'ask', leads, said: true, before: app }], at)
  }
})
