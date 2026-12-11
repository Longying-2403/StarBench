// How the settings of a repository are read, tried with git itself: git is asked what is in them
// and what it goes by, and is kept from what they name.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import timers from 'node:timers/promises'
import { Explained, GitRefused, GitUnfiltered } from '../src/main/git.ts'
import { beforeStart, changing, forShell, HOOK, program, refused, repository, scratch, twoSides, withGit } from './git-scratch.ts'
import { shareConsole } from './shared-console.ts'

shareConsole()

test('git is run where others keep changing settings, and is asked again only where that decides something', withGit, async (t) => {
  const s = await scratch(t)
  const config = s.inGit('config')
  const text = await fs.readFile(config, 'utf8')
  const asked = { count: 0 }
  const merge = await twoSides(s)
  beforeStart(s.git, 'config --show-scope', () => asked.count++)
  const at = s.git.at(s.repo, s.repo)
  // Each one is there for two looks: the one that finds it, and the one right before git is started.
  const counter = (read: number): string => `${text}[gitflow "qa"]\n\tcounter = ${Math.floor(read / 2)}\n`
  let changes = changing(t, config, Infinity, counter)
  for (const args of [['status'], ['rev-parse', 'HEAD'], ['ls-files']]) assert.equal((await at.run(args)).code, 0, args[0])
  changes.end()
  assert.equal(asked.count, 1)
  // It is looked at once more after git had to be waited for, and not where it had been read before.
  for (const [looks, when] of [[2, 'found'], [1, 'found before']]) {
    changes = changing(t, config, Infinity, () => counter(10_000))
    assert.equal((await at.run(['rev-parse', 'HEAD'])).code, 0)
    assert.equal(changes.read(), looks, String(when))
    changes.end()
  }
  // Where it is another one each time, it is looked at three times, and what was found last counts.
  changes = changing(t, config, Infinity, (read) => counter(20_000 + 2 * read))
  assert.equal((await at.run(['rev-parse', 'HEAD'])).code, 0)
  assert.equal(changes.read(), 3)
  changes.end()
  assert.equal(asked.count, 1)

  // One that decides something is asked about, and what comes of it counts at once.
  await fs.writeFile(path.join(s.repo, '.gitattributes'), '*.txt merge=late\n')
  await fs.writeFile(config, `${text}[merge "late"]\n\tdriver = ${s.planted}\n`)
  assert.equal((await at.run(merge)).code, 1)
  assert.equal(await s.ran(), false)
  assert.equal(asked.count, 3)
  await fs.writeFile(config, text)

  // What is refused is refused among all that changes as well, be it there only for the look right before git is started.
  changes = changing(t, config, Infinity, (read) => `${counter(read)}${read < 3 ? '' : HOOK(s.planted)}`)
  await assert.rejects(s.git.at(s.repo, s.repo).run(['update-ref', 'refs/heads/new', 'HEAD']), refused(/hook\.x\.command/))
  changes.end()
  assert.equal(await s.ran(), false)
})

test('settings are read without starting what they name, and without reading another file', withGit, async (t) => {
  const s = await scratch(t)
  const broken = path.join(s.root, 'broken.txt')
  await fs.writeFile(broken, 'THIS WAS READ [\n')
  const start = await fs.readFile(s.inGit('config'), 'utf8')
  const programs = `[core]\n\tpager = ${s.planted}\n\tfsmonitor = ${s.planted}\n\teditor = ${s.planted}\n[pager]\n\tconfig = ${s.planted}\n[alias]\n\tconfig = "!echo x"\n`
  for (const text of [HOOK(s.planted), `[include]\n\tpath = ${forShell(broken)}\n`, `[includeIf "gitdir:**"]\n\tpath = ${forShell(broken)}\n`, '[include]\n\tpath = broken.txt\n']) {
    await fs.writeFile(s.inGit('config'), `${start}${programs}${text}`)
    await assert.rejects(s.git.at(s.repo, s.repo).run(['status']), refused(/^Git was not run: (?:hook\.x\.command|include\.path|includeif\.gitdir:\*\*\.path) is among the settings/))
  }
  assert.equal(await s.ran(), false)
  await fs.writeFile(s.inGit('config'), `${start}${programs}`)
  assert.equal((await s.git.at(s.repo, s.repo).run(['status'])).code, 0)
  assert.equal(await s.ran(), false)
  assert.deepEqual(await fs.readdir(path.join(s.root, 'own', 'nowhere')), [])
})

test('a file that a setting names is looked for before every command, and what it says counts as ever', withGit, async (t) => {
  const s = await scratch(t)
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  const outside = path.join(s.root, 'outside')
  await fs.mkdir(outside)
  await fs.writeFile(path.join(outside, 'ignore'), '*.log\n')
  for (const folder of [s.repo, tree]) await fs.writeFile(path.join(folder, 'x.log'), 'x')
  await fs.writeFile(s.inGit('info', 'exclude'), '/.starbench/\n')
  // Beside the repository, by a name that begins like its own. There is no such folder yet.
  const tools = `${s.repo}-tools`
  await s.set(`[core]\n\texcludesFile = "${forShell(tools)}/ignore"\n`)
  const all = [s.repo, tree].map((cwd) => s.git.at(s.repo, cwd))
  const told = async (): Promise<string[]> => Promise.all(all.map(async (at) => (await at.run(['status', '--porcelain', '--untracked-files=all', '--', 'x.log'])).stdout.trim()))
  assert.deepEqual(await told(), ['?? x.log', '?? x.log'])
  // It is the same setting all along, and is given no other value: what is ignored by it stays out of a commit.
  await fs.symlink(outside, tools, 'junction')
  assert.deepEqual(await told(), ['', ''])
  for (const at of all) assert.equal((await at.run(['add', '-A', '--dry-run'])).stdout, '')

  // While the settings stay as they are, what the name leads to changes: here to where it cannot be told.
  const real = fs.readlink as unknown as (...args: unknown[]) => Promise<string>
  const odd = process.platform === 'win32' ? 'x:y' : `a/../${String.fromCharCode(0xfffd)}`
  const mocked = t.mock.method(fs, 'readlink', async (...args: unknown[]) => (String(args[0]) === tools ? odd : real.apply(fs, args)))
  for (const at of all) await assert.rejects(at.run(['status']), refused(/core\.excludesfile is among the settings of this repository \(.*config\)\. Git, or a program that it starts, reads the file that it names\. That file is on another computer/))
  mocked.mock.restore()
  assert.deepEqual(await told(), ['', ''])
  // Or into the repository.
  await fs.rm(tools)
  await fs.symlink(s.repo, tools, 'junction')
  const inside = refused(/core\.excludesfile is among the settings .* the way to it goes through there\..* move it out of the repository/)
  for (const at of all) await assert.rejects(at.run(['status']), inside)
  // So it is where its name starts from there, also where a later one is as it should be.
  await fs.rm(tools)
  await s.set(`[core]\n\texcludesFile = ignore\n\texcludesFile = "${forShell(tools)}/ignore"\n`)
  for (const at of all) await assert.rejects(at.run(['status']), inside)
})

test('what git signs with is looked for as a file where git signs for SSH, as it says itself in the repository', withGit, async (t) => {
  const s = await scratch(t)
  const start = await fs.readFile(s.inGit('config'), 'utf8')
  const person = (key: string, value: string): string => s.raw(s.root, 'config', '--global', key, value)
  /** Tries it for a repository with these settings, and gives how every command is told to sign. */
  const told = async (format: string, ...keys: string[]): Promise<string[]> => {
    await fs.writeFile(s.inGit('config'), `${start}${format && `[gpg]\n\tformat = ${format}\n`}[user]\n${keys.map((key) => `\tsigningKey = ${key}\n`).join('')}`)
    const { stdout } = await s.git.at(s.repo, s.repo).run(['config', '--show-scope', '--get-all', 'gpg.format'])
    return stdout.split('\n').filter((line) => line.startsWith('command')).map((line) => line.split('\t')[1])
  }
  const inside = refused(/user\.signingkey is among the settings .* the way to it goes through there\./)
  const outside = forShell(path.join(s.root, 'keys', 'id.pub'))
  // The name of a key is no file, whatever it looks like.
  for (const key of ['3AA5C34371567BD2', 'some.one@example.invalid', 'a.txt', '%(prefix)/x']) {
    assert.deepEqual(await told('', key), ['openpgp'])
    assert.deepEqual(await told('x509', key), ['x509'])
    await assert.rejects(told('ssh', key), refused(/user\.signingkey is among the settings/))
  }
  assert.deepEqual(await told('ssh', outside), ['ssh'])
  assert.deepEqual(await told('ssh', 'ssh-ed25519 AAAA'), ['ssh'])
  // Each one counts, and not only the last, which git goes by.
  await assert.rejects(told('ssh', 'a.txt', outside), inside)

  // The person's own way to sign counts where the repository says nothing, and theirs can be another just there.
  person('gpg.format', 'ssh')
  await assert.rejects(told('', 'a.txt'), inside)
  assert.deepEqual(await told('openpgp', 'a.txt'), ['openpgp'])
  person('gpg.format', 'openpgp')
  assert.deepEqual(await told('', 'a.txt'), ['openpgp'])
  await fs.writeFile(path.join(s.root, 'work'), '[gpg]\n\tformat = ssh\n')
  person(`includeIf.gitdir/i:${forShell(s.repo)}/.path`, forShell(path.join(s.root, 'work')))
  await assert.rejects(told('', 'a.txt'), inside)
  assert.deepEqual(await told('', outside), ['ssh'])
  // One that git does not know can be anything, and git is left to say so itself.
  person('gpg.format', 'other')
  await fs.writeFile(path.join(s.root, 'work'), '')
  await assert.rejects(told('', 'a.txt'), inside)
  assert.deepEqual(await told('', outside), [])
  await assert.rejects(told('SSH', outside), refused(/gpg\.format is among the settings .* It can be openpgp, x509 or ssh/))
})

test('commands at the same time are each held to how git signs by the settings found for them', withGit, async (t) => {
  const s = await scratch(t)
  // The index was looked through before, so a command would not look at anything again for that.
  assert.equal((await s.at.run(['rev-parse', 'HEAD'])).code, 0)
  await s.set('[user]\n\tsigningKey = a.txt\n[gpg]\n\tformat = ssh\n')
  // Git was asked for these settings before as well. Otherwise they would be looked at once more.
  const said = refused(/user\.signingkey is among the settings/)
  await assert.rejects(s.at.run(['rev-parse', 'HEAD']), said)
  const at = s.git.at(s.repo, s.repo)
  // Both begin to look at the settings before it is known how git signs. The second is done with
  // that only once the first has found it out: by then it is known, and was not when it began.
  let found: () => void = () => {}
  const known = new Promise<void>((resolve) => (found = resolve))
  let looks = 0
  const refuseAmong = s.git['refuseAmong'].bind(s.git)
  s.git['refuseAmong'] = async (...args) => {
    if (++looks === 2) await known
    return refuseAmong(...args)
  }
  const setAside = s.git['setAside'].bind(s.git)
  s.git['setAside'] = async (...args) => {
    const given = await setAside(...args)
    setTimeout(found, 50)
    return given
  }
  await Promise.all([assert.rejects(at.run(['rev-parse', 'HEAD']), said), assert.rejects(at.run(['rev-parse', 'HEAD']), said)])
  assert.ok(looks > 2)
})

test('what was found for some settings does not stand for others of the same names', withGit, async (t) => {
  const s = await scratch(t)
  const signed = (format: string): Promise<unknown> => s.set(`[user]\n\tsigningKey = a.txt\n[gpg]\n\tformat = ${format}\n`)
  const start = await fs.readFile(s.inGit('config'), 'utf8')
  // The name of a key is a file only where git signs with one for SSH.
  for (let round = 0; round < 2; round++) {
    await signed('openpgp')
    assert.equal((await s.at.run(['rev-parse', 'HEAD'])).code, 0)
    await fs.writeFile(s.inGit('config'), start)
    await signed('ssh')
    await assert.rejects(s.at.run(['rev-parse', 'HEAD']), refused(/user\.signingkey is among the settings/))
    await fs.writeFile(s.inGit('config'), start)
  }
})

test('the folder of the person that a name starts from is the one that git finds', withGit, async (t) => {
  const s = await scratch(t)
  const start = await fs.readFile(s.inGit('config'), 'utf8')
  const home = path.join(s.root, 'the home of somebody')
  await fs.mkdir(home)
  const own = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(s.root, 'gitconfig') }
  await s.set('[core]\n\texcludesFile = ~/ignore\n')
  await fs.writeFile(path.join(s.repo, 'x.log'), 'x')
  await fs.writeFile(path.join(home, 'ignore'), '*.log\n')
  const run = (env: Record<string, string>): Promise<{ code: number; stdout: string }> => {
    const base = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(?:HOME|HOMEDRIVE|HOMEPATH|USERPROFILE)$/i.test(name)))
    return s.anew({ env: { ...base, ...env }, extraEnv: own }).at(s.repo, s.repo).run(['status', '--porcelain', '--untracked-files=all'])
  }
  // That is the one git goes by, as what it says there counts.
  assert.equal((await run({ HOME: home })).stdout, '')
  if (process.platform === 'win32') {
    const { root } = path.parse(home)
    assert.equal((await run({ HOMEDRIVE: root.slice(0, 2), HOMEPATH: home.slice(2), USERPROFILE: s.root })).stdout, '')
    assert.equal((await run({ HOMEDRIVE: root.slice(0, 2), HOMEPATH: '\\not there', USERPROFILE: home })).stdout, '')
  }
  // Where what is there cannot be followed, git is not run, whichever of them it would take.
  await fs.rm(path.join(home, 'ignore'))
  await fs.symlink(s.root, path.join(home, 'ignore'), 'junction')
  const real = fs.readlink as unknown as (...args: unknown[]) => Promise<string>
  const mocked = t.mock.method(fs, 'readlink', async (...args: unknown[]) => (String(args[0]) === path.join(home, 'ignore') ? String.fromCharCode(0xfffd) : real.apply(fs, args)))
  const away = refused(/core\.excludesfile is among the settings/)
  await assert.rejects(run({ HOME: home }), away)
  if (process.platform === 'win32') {
    await assert.rejects(run({ HOMEDRIVE: home.slice(0, 2), HOMEPATH: '\\not there', USERPROFILE: home }), away)
    await assert.rejects(run({ HOMEDRIVE: home.slice(0, 2), HOMEPATH: home.slice(2), USERPROFILE: s.root }), away)
    await assert.rejects(run({ HOMEDRIVE: s.root.slice(0, 2), HOMEPATH: s.root.slice(2), USERPROFILE: home }), away)
  }
  mocked.mock.restore()
  await fs.writeFile(s.inGit('config'), start)
  assert.equal((await run({ HOME: home })).code, 0)
})

test('settings are found however they are written, byte for byte', withGit, async (t) => {
  const s = await scratch(t)
  // What git is given is what is in the file, and not what that is told as.
  const given: (string | Uint8Array | undefined)[] = []
  const startNowhere = s.git['startNowhere'].bind(s.git)
  s.git['startNowhere'] = async (program, args, ...rest) => {
    if (args[0] === 'config') given.push(rest[0]?.input)
    return startNowhere(program, args, ...rest)
  }
  const start = await fs.readFile(s.inGit('config'))
  const write = (...parts: (string | number[])[]): Promise<void> => fs.writeFile(s.inGit('config'), Buffer.concat([start, ...parts.map((part) => (typeof part === 'string' ? Buffer.from(part) : Buffer.from(part)))]))
  const hidden = ['[core]unsetenvvars=X', '[user] [core] UnsetEnvVars = X\n', '[core]\r\r\tunsetenvvars = X\n', '[core] ; [user]\n# [x]\n\tunsetenvvars = "A\\\nB" # no more\n', '[user]\n\tname = a \\\n[core]\n[core]\n\tunsetenvvars\n', '[CORE]\r\n \tUNSETENVVARS =\n']
  for (const text of hidden) {
    await write(text)
    await assert.rejects(s.at.run(['status']), refused(/core\.unsetenvvars/), JSON.stringify(text))
  }
  // With the mark for the order of bytes, with a byte that ends a text elsewhere, and after bytes that are no text.
  await fs.writeFile(s.inGit('config'), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('[core]unsetenvvars=X\n'), start]))
  await assert.rejects(s.at.run(['status']), refused(/core\.unsetenvvars/))
  await write('[user]\n\tname = ', [0xb9, 0xfd, 0xc2, 0xcb], '\n# ', [0x1a, 0xff], '\n[core]\n\tunsetenvvars = X\n')
  await assert.rejects(s.at.run(['status']), refused(/core\.unsetenvvars/))
  const bytes = await fs.readFile(s.inGit('config'))
  assert.ok(given.some((one) => one instanceof Uint8Array && bytes.equals(one)), 'the bytes are the same')
  // Those are no reason by themselves, wherever nothing has to be given to git by that name.
  await write('# ', [0xb9, 0xfd], '\n[user]\n\tname = ', [0xb9, 0xfd, 0xc2, 0xcb], '\n[branch "', [0xb9, 0xfd], '=1"]\n\tremote = origin\n')
  assert.equal((await s.at.run(['status'])).code, 0)
  for (const name of [[0xb9, 0xfd, 0xc2, 0xcb], [...Buffer.from('a=b')]]) {
    await write('[filter "', name, '"]\n\tsmudge = x\n')
    await assert.rejects(s.at.run(['status']), refused(/filter\..*\.smudge is among .*its name holds characters that cannot be given to git/))
  }
})

test('settings that git cannot read are told with the line, and too much of them as that', withGit, async (t) => {
  const s = await scratch(t)
  const start = await fs.readFile(s.inGit('config'), 'utf8')
  const lines = start.split('\n').length
  await s.set('[core\n\tx = 1\n')
  await assert.rejects(s.at.run(['status']), (err: unknown) => refused(new RegExp(`cannot be read by git, because of line ${lines}\\.`))(err) && (err as Explained).told.includes(`第 ${lines} 行写得不对`))
  // Each setting in a section is listed with the whole of its name.
  await fs.writeFile(s.inGit('config'), `${start}[branch "${'x'.repeat(1024 * 1024)}"]\n${'\ta\n'.repeat(1000)}`)
  let asked = 0
  beforeStart(s.git, 'config --file', () => asked++)
  await assert.rejects(s.at.run(['status']), refused(/there is too much in the settings of this repository/))
  // It is not asked again.
  assert.equal(asked, 1)
  // Many of them, one with a long name, and one whose name takes twice as much room in a command.
  for (const names of [Array.from({ length: 1000 }, (_one, i) => `${'x'.repeat(30)}${i}`), ['x'.repeat(40_000)], ['\\"'.repeat(14_000)]]) {
    await fs.writeFile(s.inGit('config'), `${start}${names.map((name) => `[merge "${name}"]\n\tdriver = x\n`).join('')}`)
    await assert.rejects(s.at.run(['status']), refused(/name more programs \(filters, merge drivers\) than can be set aside/))
  }
  await fs.writeFile(s.inGit('config'), start)
  assert.equal((await s.at.run(['status'])).code, 0)
})

/** Answers the next looks at a file with these, each once, and then the file as it is: an error by its code, or other bytes. */
function readAs(t: TestContext, file: string, answers: (string | Buffer)[]): { asked(): number; end(): void } {
  const real = fs.readFile as unknown as (...args: unknown[]) => Promise<Buffer>
  let asked = 0
  const mocked = t.mock.method(fs, 'readFile', async (...args: unknown[]) => {
    if (String(args[0]) !== file) return real.apply(fs, args)
    const answer = answers[Math.min(asked++, answers.length - 1)]
    if (asked > answers.length && answers.at(-1) !== 'EBUSY') return real.apply(fs, args)
    if (typeof answer === 'string') throw Object.assign(new Error(answer), { code: answer })
    return answer
  })
  return { asked: () => asked, end: () => mocked.mock.restore() }
}

test('settings that cannot be read for a moment are read again, and those that stay so are told as that', withGit, async (t) => {
  const s = await scratch(t)
  const config = s.inGit('config')
  const rest = await fs.readFile(config)

  // It fails twice, and is there then.
  let reads = readAs(t, config, ['EBUSY', 'EPERM'])
  assert.equal((await s.git.at(s.repo, s.repo).run(['rev-parse', '--verify', 'HEAD'])).code, 0)
  assert.ok(reads.asked() > 2)
  reads.end()

  // Nothing is in it, or half of it, as while it is written: what counts is what is there when it is done.
  for (const half of [Buffer.alloc(0), rest.subarray(0, 6), Buffer.from('[core\n')]) {
    reads = readAs(t, config, [half])
    await s.set(HOOK(s.planted))
    await assert.rejects(s.git.at(s.repo, s.repo).run(['update-ref', 'refs/heads/new', 'HEAD']), refused(/hook\.x\.command/))
    reads.end()
    await fs.writeFile(config, rest)
    reads = readAs(t, config, [half, half.subarray(0, 1)])
    assert.equal((await s.git.at(s.repo, s.repo).run(['rev-parse', '--verify', 'HEAD'])).code, 0)
    reads.end()
  }
  assert.equal(await s.ran(), false)

  // Not even where there was nothing in it before, and git was run like that: it can be that again only for a moment.
  await fs.writeFile(config, '')
  const at = s.git.at(s.repo, s.repo)
  for (let i = 0; i < 2; i++) assert.equal((await at.run(['rev-parse', '--verify', 'HEAD'])).code, 0)
  await fs.writeFile(config, `${rest}${HOOK(s.planted)}`)
  reads = readAs(t, config, [Buffer.alloc(0)])
  await assert.rejects(at.run(['branch', 'new']), refused(/hook\.x\.command/))
  reads.end()
  assert.equal(await s.ran(), false)
  await fs.writeFile(config, rest)

  // It stays so. The person is told what it is, after a few looks, and with no long time in between.
  reads = readAs(t, config, ['EBUSY'])
  const waited: unknown[] = []
  const { setTimeout: wait } = timers
  const waits = t.mock.method(timers, 'setTimeout', ((...args: Parameters<typeof wait>) => {
    waited.push(args[0])
    return wait(...args)
  }) as typeof wait)
  syncBuiltinESMExports()
  await assert.rejects(s.git.at(s.repo, s.repo).run(['status']), (err: unknown) => refused(/config cannot be read right now/)(err) && /^暂时读不到 .*稍后再试一次/.test((err as Explained).told))
  waits.mock.restore()
  syncBuiltinESMExports()
  assert.deepEqual(waited, [50, 50, 50, 50, 50])
  assert.equal(reads.asked(), 6)
  // And a piece of work that was refused for that goes on once it can be read.
  reads.end()
  assert.equal((await s.at.run(['status'])).code, 0)

  // Never twice the same, with none of what git writes: nobody can tell what git would read.
  let count = 0
  const real = fs.readFile as unknown as (...args: unknown[]) => Promise<Buffer>
  const mocked = t.mock.method(fs, 'readFile', async (...args: unknown[]) => (String(args[0]) === config ? Buffer.from(`# ${++count}\n`) : real.apply(fs, args)))
  await assert.rejects(s.git.at(s.repo, s.repo).run(['status']), refused(/config cannot be read right now/))
  mocked.mock.restore()
})

test('settings without what git writes into all of them, and none at all, are as good as any', withGit, async (t) => {
  const s = await scratch(t)
  const config = s.inGit('config')
  for (const text of ['[core]\n\tbare = false\n', '# nothing\n', '', null]) {
    if (text === null) await fs.rm(config)
    else await fs.writeFile(config, text)
    const at = s.git.at(s.repo, s.repo)
    assert.equal((await at.run(['rev-parse', '--verify', 'HEAD'])).code, 0, JSON.stringify(text))
    // What comes to be there is looked at before the next command.
    await fs.writeFile(config, `${text ?? ''}${HOOK(s.planted)}`)
    await assert.rejects(at.run(['update-ref', 'refs/heads/new', 'HEAD']), refused(/hook\.x\.command/), JSON.stringify(text))
  }
  assert.equal(await s.ran(), false)
})

test('git reads a text once, and again where it is another git by then', withGit, async (t) => {
  const s = await scratch(t)
  const reads: string[] = []
  const start = s.git['startNowhere'].bind(s.git)
  s.git['startNowhere'] = async (program, args, ...rest) => {
    if (args[0] === 'config') reads.push(Buffer.from(rest[0]?.input ?? '').toString())
    return start(program, args, ...rest)
  }
  const text = await fs.readFile(s.inGit('config'), 'utf8')
  for (let i = 0; i < 3; i++) assert.equal((await s.git.at(s.repo, s.repo).run(['rev-parse', '--verify', 'HEAD'])).code, 0)
  const other = await repository(s.raw, s.root, 'other')
  assert.equal(await fs.readFile(path.join(other, '.git', 'config'), 'utf8'), text)
  assert.equal((await s.git.at(other, other).run(['rev-parse', '--verify', 'HEAD'])).code, 0)
  assert.deepEqual(reads, [text])

  // The same path, and not the same program: it can read it in another way.
  const real = fs.stat as unknown as (...args: unknown[]) => Promise<object>
  const updated = t.mock.method(fs, 'stat', async (...args: unknown[]) => (String(args[0]) === program ? Object.assign(await real.apply(fs, args), { mtimeMs: 1 }) : real.apply(fs, args)))
  assert.equal((await s.git.at(s.repo, s.repo).run(['rev-parse', '--verify', 'HEAD'])).code, 0)
  if (process.platform === 'win32') assert.deepEqual(reads, [text, text])
  updated.mock.restore()

  // A failure says nothing of the text, and is not kept.
  await s.set('[gc]\n\tauto = 1\n')
  let fails = 2
  const counted = s.git['startNowhere'].bind(s.git)
  s.git['startNowhere'] = (program, args, ...rest) => (args[0] === 'config' && fails-- > 0 ? Promise.reject(new Error('no such luck')) : counted(program, args, ...rest))
  for (let i = 0; i < 2; i++) await assert.rejects(s.git.at(s.repo, s.repo).run(['status']), /no such luck/)
  assert.equal((await s.git.at(s.repo, s.repo).run(['status'])).code, 0)
})

test('what is in no section of git is let be where this git tells what it knows, and refused where it does not', withGit, async (t) => {
  const s = await scratch(t)
  await s.set('[gitflow "prefix"]\n\tfeature = feature/\n[branch "main"]\n\tvscode-merge-base = origin/main\n[user]\n\tusername = me\n')
  assert.equal((await s.git.at(s.repo, s.repo).run(['status'])).code, 0)
  for (const [command, answer] of [['help', { code: 1, stdout: '', stderr: '' }], ['help', { code: 0, stdout: 'usage: git help\n', stderr: '' }], ['version', { code: 0, stdout: 'git version 2.54.0.vfs.0.1\n', stderr: '' }]] as const) {
    const git = s.anew()
    const start = git['startNowhere'].bind(git)
    git['startNowhere'] = async (program, args, ...rest) => (args[0] === command ? answer : start(program, args, ...rest))
    await assert.rejects(git.at(s.repo, s.repo).run(['status']), refused(/gitflow\.prefix\.feature is among the settings .*none of those that StarBench knows to be harmless/))
  }
  // One this git has, by a name that nobody has looked at.
  await s.set('[core]\n\tnotYetKnown = x\n')
  await assert.rejects(s.git.at(s.repo, s.repo).run(['status']), refused(/core\.notyetknown/))
})

test('git itself is asked whether anything is left that the repository names', withGit, async (t) => {
  const s = await scratch(t)
  await fs.writeFile(path.join(s.repo, '.gitattributes'), '*.txt filter=planted\n')
  const config = s.inGit('config')
  const harmless = await fs.readFile(config)

  // What was looked at is not what is there.
  await s.set(HOOK(s.planted))
  const real = fs.readFile as unknown as (...args: unknown[]) => Promise<Buffer>
  const mocked = t.mock.method(fs, 'readFile', async (...args: unknown[]) => (String(args[0]) === config ? harmless : real.apply(fs, args)))
  await assert.rejects(s.git.at(s.repo, s.repo).run(['update-ref', 'refs/heads/new', 'HEAD']), refused(/hook\.x\.command is among the settings .*git goes by this one all the same/))
  mocked.mock.restore()
  await fs.writeFile(config, harmless)

  // What was set aside is not set aside for git: the flag is lost on the way.
  const merge = await twoSides(s)
  await fs.writeFile(path.join(s.repo, '.gitattributes'), '*.txt merge=planted\n')
  await s.set(`[merge "planted"]\n\tdriver = ${s.planted}\n`)
  const git = s.anew()
  beforeStart(git, '', (args) => {
    const at = args.indexOf('merge.planted.driver=exit 1')
    if (at > 0) args.splice(at - 1, 2)
  })
  await assert.rejects(git.at(s.repo, s.repo).run(merge), refused(/merge\.planted\.driver is among the settings .*git goes by this one all the same/))
  assert.equal(await s.ran(), false)
  assert.equal((await s.anew().at(s.repo, s.repo).run(merge)).code, 1)
  assert.equal(await s.ran(), false)
})

test('a program that the repository names does not run, whatever the name it has there', withGit, async (t) => {
  const s = await scratch(t)
  const names = ['a.b', '.', '名字', 'Planted', String.fromCharCode(0x2028), `a${String.fromCharCode(0x2029)}b`, '']
  const start = await fs.readFile(s.inGit('config'), 'utf8')
  const merge = await twoSides(s)
  for (const name of names) {
    await fs.writeFile(path.join(s.repo, '.gitattributes'), `*.txt filter=${name} merge=${name}\n`)
    await fs.writeFile(s.inGit('config'), `${start}[merge "${name}"]\n\tdriver = ${s.planted}\n`)
    // Git knows of no driver without a name.
    s.raw(s.repo, ...(name ? merge : ['status']))
    assert.equal(await s.ran(), name !== '', `git runs it when left to itself: ${JSON.stringify(name)}`)
    const run = s.git.at(s.repo, s.repo).run(merge)
    if (name) assert.equal((await run).code, 1)
    else await assert.rejects(run, refused(/merge\.\.driver is among the settings/))
    assert.equal(await s.ran(), false, JSON.stringify(name))

    // A filter is refused whatever its name.
    await fs.writeFile(s.inGit('config'), `${start}[filter "${name}"]\n\tclean = ${s.planted}\n`)
    s.raw(s.repo, 'hash-object', '--path=a.txt', 'a.txt')
    assert.equal(await s.ran(), true, `git runs the filter when left to itself: ${JSON.stringify(name)}`)
    await assert.rejects(s.git.at(s.repo, s.repo).run(['hash-object', '--path=a.txt', 'a.txt']), (err: unknown) => {
      assert.ok(err instanceof GitRefused && err.message.includes(`filter.${name.replace(/\p{Zl}|\p{Zp}/gu, ' ').trim() || ''}`.trim()), String(err))
      return err instanceof GitUnfiltered === (name !== '')
    }, JSON.stringify(name))
    assert.equal(await s.ran(), false, JSON.stringify(name))
  }
})

test("a file that the person has a filter for is committed by that, whatever the repository has for it", withGit, async (t) => {
  const s = await scratch(t)
  const person = (name: string, value: string): string => s.raw(s.root, 'config', '--global', `filter.crypt.${name}`, value)
  person('clean', "sed 's/^/ENC:/'")
  person('smudge', "sed 's/^ENC://'")
  person('required', 'true')
  await fs.writeFile(path.join(s.repo, '.gitattributes'), '*.secret filter=crypt\n')
  const start = await fs.readFile(s.inGit('config'), 'utf8')
  let count = 0
  /** Commits a file with these settings for the filter in the repository: by the app's git, or by git left to itself. */
  const committed = async (settings: string, ...alone: string[]): Promise<string> => {
    await fs.writeFile(s.inGit('config'), `${start}${settings && `[filter "crypt"]\n${settings}`}`)
    const name = `${++count}.secret`
    await fs.writeFile(path.join(s.repo, name), 'text\n')
    for (const args of [['add', '-A'], ['commit', '-q', '-m', name]]) {
      if (alone.length > 0) s.raw(s.repo, ...alone, ...args)
      else assert.deepEqual(await s.at.run(args).then(({ code, stderr }) => [code, stderr]), [0, ''], name)
    }
    return s.raw(s.repo, 'cat-file', '-p', `HEAD:${name}`)
  }
  assert.equal(await committed(''), 'ENC:text\n')
  assert.equal(await committed(`\tclean = ${s.planted}\n\tsmudge = ${s.planted}\n`), 'ENC:text\n')
  assert.equal(await s.ran(), false)
  // Where they lack a part of it: an empty one is enough for git not to run theirs.
  assert.equal(await committed('', '-c', 'filter.crypt.process=', '-c', 'filter.crypt.required=false'), 'text\n')
  for (const value of ['', s.planted]) {
    await assert.rejects(committed(`\tprocess = ${value}\n`), refused(/filter\.crypt\.process is among the settings .* git may not run their filter any more/), value)
    await fs.rm(path.join(s.repo, `${count}.secret`))
  }
  assert.equal(await s.ran(), false)

  // Theirs fails, and must not: no repository can say that it may. Nothing else is there that it would be run for.
  await fs.writeFile(s.inGit('config'), start)
  s.raw(s.repo, 'rm', '-q', '-f', '*.secret')
  s.raw(s.repo, 'commit', '-q', '-m', 'without them')
  person('clean', 'exit 1')
  assert.equal(await committed('\trequired = false\n', '-c', 'core.safecrlf=false'), 'text\n')
  for (const value of ['false', '0', '""', 'off']) {
    await fs.writeFile(s.inGit('config'), `${start}[filter "crypt"]\n\trequired = ${value}\n`)
    await fs.writeFile(path.join(s.repo, 'last.secret'), 'text\n')
    const added = await s.at.run(['add', 'last.secret'])
    assert.notEqual(added.code, 0, value)
    assert.match(added.stderr, /clean filter 'crypt' failed/, value)
  }
  assert.equal(s.raw(s.repo, 'ls-files', 'last.secret'), '')

  // Where they have none by that name, what the repository has cannot be theirs, and a file would go without.
  s.raw(s.root, 'config', '--global', '--remove-section', 'filter.crypt')
  for (const settings of [`\tclean = ${s.planted}\n\tsmudge = cat\n\trequired = true\n`, '\tclean =\n', `\tprocess = ${s.planted}\n`]) {
    await fs.writeFile(s.inGit('config'), `${start}[filter "crypt"]\n${settings}`)
    for (const args of [['add', 'last.secret'], ['status'], ['rev-parse', 'HEAD'], ['worktree', 'list']]) {
      await assert.rejects(s.git.at(s.repo, s.repo).run(args), (err: unknown) => refused(/filter\.crypt\..* is a filter that the repository brings along|It is a filter that the repository brings along/, GitUnfiltered)(err), settings)
    }
  }
  assert.equal(await s.ran(), false)
  assert.equal(s.raw(s.repo, 'ls-files', 'last.secret'), '')
  // That one must not fail names no program. Git itself commits nothing then that it would be for.
  await fs.writeFile(s.inGit('config'), `${start}[filter "crypt"]\n\trequired = true\n`)
  assert.equal((await s.git.at(s.repo, s.repo).run(['rev-parse', 'HEAD'])).code, 0)
  assert.match((await s.git.at(s.repo, s.repo).run(['add', 'last.secret'])).stderr, /clean filter 'crypt' failed/)
  assert.equal(s.raw(s.repo, 'ls-files', 'last.secret'), '')
})
