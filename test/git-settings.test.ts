// What the settings of a repository may hold, and what is done with them. Git is not run here: how
// it is kept from what they name is tried in test/git-asked.test.ts, test/git-check.test.ts and
// test/worktrees-git.test.ts.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { saidOfSetting } from '../src/main/git-refusals.ts'
import { NO_SERVER, deciding, fileNamed, formatIn, hangsOnGit, notTaken, ofPerson, ofRepository, overridesFor, readConfigList, readKnown, readSettings, signingAs, stillCounts, unfiltered, verdictOn, whyRefused } from '../src/main/git-settings.ts'
import type { ConfigEntry, Known, Setting } from '../src/main/git-settings.ts'

/** Characters that are kept out of this file, as editors and tools change them. */
const [LINE_END, PARAGRAPH_END, UNREADABLE] = [0x2028, 0x2029, 0xfffd].map((code) => String.fromCharCode(code))

const setting = (key: string, value = 'x'): Setting => ({ key, value })
const entries = (...list: [scope: string, key: string, value: string][]): ConfigEntry[] => list.map(([scope, key, value]) => ({ scope, key, value }))
/** What a git tells that has no more than this. */
const HELP = ['add.ignoreErrors', 'alias.*', 'alias.*.command', 'branch.<name>.remote', 'branch.<name>.newer', 'branch.sort', 'core.abbrev', 'http.<url>.*', 'includeIf.<condition>.path', 'madeUp.name', 'pretty.<name>', 'receive.fsck.badDate', '']
const known = readKnown('git version 2.54.0.windows.1\n', [...HELP, "'git help config' for more information", ''].join('\n'))
const verdict = (key: string, value?: string): string => verdictOn(setting(key, value), known)

test("git's lists of settings are read, with where each stands where that is told", () => {
  const listed = ['user.name\nSome One', 'two.lines\nfirst\nsecond', 'core.sparsecheckout', 'core.unsetenvvars\n', ''].join('\0')
  assert.deepEqual(readSettings(listed), [
    { key: 'user.name', value: 'Some One' },
    // Only the first line feed parts a name from its value.
    { key: 'two.lines', value: 'first\nsecond' },
    // Written without a value, which git reads as "true", and with nothing as its value.
    { key: 'core.sparsecheckout', value: 'true' },
    { key: 'core.unsetenvvars', value: '' }
  ])
  assert.deepEqual(readSettings(''), [])

  const told = ['global', 'user.name\nSome One', 'local', 'core.bare\nfalse', 'worktree', 'core.sparsecheckout', 'command', 'core.hookspath\nC:\\none', ''].join('\0')
  const list = readConfigList(told)
  assert.deepEqual(list, entries(['global', 'user.name', 'Some One'], ['local', 'core.bare', 'false'], ['worktree', 'core.sparsecheckout', 'true'], ['command', 'core.hookspath', 'C:\\none']))
  assert.deepEqual(readConfigList(''), [])
  // What is neither the person's nor given with the command is the repository's, also where git does not say where it stands.
  assert.deepEqual(ofRepository([...list, ...entries(['unknown', 'a.b', 'c'])]), entries(['local', 'core.bare', 'false'], ['worktree', 'core.sparsecheckout', 'true'], ['unknown', 'a.b', 'c']))
  assert.deepEqual(ofPerson([...entries(['system', 'a.b', 'c']), ...list]), entries(['system', 'a.b', 'c'], ['global', 'user.name', 'Some One']))
})

test('a setting of a repository is let be where it is listed, and refused where git may know it and it is not', () => {
  for (const key of ['core.repositoryformatversion', 'core.autocrlf', 'user.email', 'remote.origin.url', 'branch.main.merge', 'extensions.worktreeconfig', 'lfs.repositoryformatversion', 'http.https://example.invalid/.extraheader']) {
    assert.equal(verdict(key), 'let', key)
  }
  // Whatever it is that stands in the middle: nothing, dots, a sign that git takes for the end of a name elsewhere, and line ends.
  for (const middle of ['', '.', 'a.b', 'feature=a', '名字', LINE_END, `a${PARAGRAPH_END}b`, 'a"b\\c', UNREADABLE, ' ', '*']) {
    assert.equal(verdict(`branch.${middle}.remote`), 'let', JSON.stringify(middle))
  }
  // A section is none of those it begins or ends like, nor is a name.
  for (const key of ['core.unsetenvvars', 'core.worktree', 'core.alternaterefscommand', 'core.gitproxy', 'core.virtualfilesystem', 'core.autocrlf2', 'merge.default', 'pull.twohead', 'interactive.difffilter', 'receive.fsck.x.y2.z', 'transfer.x.batchsize', 'lfs.Transfer.batchsize', 'core.x.autocrlf', 'branch.remote', 'hook.a.command', 'hook..event', 'include.path', 'includeif.gitdir:**.path', 'trace2.eventtarget', 'attr.tree']) {
    assert.equal(verdict(key), 'refused', key)
  }
  for (const key of ['receive.fsck.baddate', 'lfs.transfer.batchsize', 'lfs.ssh.retries', 'notes.rewrite.amend', 'user.anything', 'gui.geometry', 'difftool.vsdiffmerge.keepbackup', 'sendemail.x.y']) assert.equal(verdict(key), 'let', key)
  for (const key of ['lfs.storage', 'lfs.remote.searchall', 'lfs.extension.x.access', 'lfs.Extension.x.access', 'lfs.customtransfer.x.locksverify', 'lfs.extension.a.smudge', 'lfs.customtransfer.a.path', 'lfs.standalonetransferagent', 'lfs.https://example.invalid/.standalonetransferagent', 'lfs.extension.a.access.clean']) {
    assert.equal(verdict(key), 'refused', key)
  }
  // In small letters, as git lists them, or in others: they mean the same. Not so in the middle.
  assert.equal(verdict('CORE.AutoCRLF'), 'let')
  assert.equal(verdict('HOOK.a.Command'), 'refused')
  assert.equal(verdict('GPG.ssh.Program'), 'aside')
  assert.equal(verdict('gpg.SSH.program'), 'refused')
  // What has no section is no setting of anybody's.
  for (const key of ['', 'name', '.name', '..name']) assert.equal(verdict(key), 'refused', JSON.stringify(key))
})

test('some settings may have some values alone', () => {
  for (const value of ['files', 'reftable']) assert.equal(verdict('extensions.refstorage', value), 'let', value)
  for (const value of ['', 'Files', 'files ', 'files://elsewhere', 'reftable:///elsewhere', 'other', 'true']) assert.equal(verdict('extensions.refstorage', value), 'refused', value)
  // Where the repository of a module lies, in this one.
  for (const value of ['.git/modules/lib', 'modules/a.b/c', 'x']) assert.equal(verdict('submodule.lib.gitdir', value), 'let', value)
  for (const value of ['/modules/lib', '../lib', '.git/modules/../../x', 'C:/x', 'C:x', '.git\\modules', '\\\\server\\share', '//server/share']) {
    assert.equal(verdict('submodule.lib.gitdir', value), 'refused', value)
    assert.equal(whyRefused(setting('submodule.lib.gitdir', value)), 'elsewhere')
  }
})

test('eight settings that Git for Windows 2.56.1 added are let be, each by its whole name, and no other that came with them', () => {
  for (const key of [
    'branch.main.deletemerged', 'branch.feature/a.b.deleteMerged', 'core.configlocktimeout', 'fetch.followremotehead', 'log.graphindent',
    'promisor.acceptfromserverurl', 'remote.origin.advertisedas', 'repo.structure.top', 'Repo.structure.Top'
  ]) {
    assert.equal(verdict(key), 'let', key)
    // Listed: no git is asked whether it knows them, and they are let be whatever it tells.
    assert.equal(hangsOnGit(setting(key)), false, key)
    for (const unsure of [null, { ...known, all: false }]) assert.equal(verdictOn(setting(key), unsure), 'let', key)
  }
  // How SHA-1 is worked out: the three ways the documentation names, as it writes them, and no other.
  for (const value of ['c', 'accel', 'rust']) assert.equal(verdict('core.sha1dcbackend', value), 'let', value)
  for (const value of ['', 'C', 'Rust', 'rust ', ' c', 'accel,rust', 'none', 'off', 'false', 'openssl', 'true', 'c\nrust']) {
    assert.equal(verdict('core.sha1dcbackend', value), 'refused', JSON.stringify(value))
    assert.equal(whyRefused(setting('core.sha1dcbackend', value)), 'unknown')
  }
  // The section `repo` holds that one setting. It is git's, so nothing else in it is let be, whichever git is asked and whatever that one knows.
  const older = readKnown('git version 2.53.0.windows.4\n', [...HELP, "'git help config' for more information", ''].join('\n'))
  for (const key of ['repo.structure.bottom', 'repo.structure.top.more', 'repo.Structure.top', 'repo.other.top', 'repo.top', 'repo.structure', 'repo.x']) {
    assert.equal(hangsOnGit(setting(key)), false, key)
    for (const asked of [known, older, null]) assert.equal(verdictOn(setting(key), asked), 'refused', key)
  }
  // The longest path git takes came with them, and stays refused: with it git leaves files behind that it tracked (git-settings.ts, above `LET`).
  assert.equal(verdict('index.maxpathlen', '4096'), 'refused')
  assert.equal(whyRefused(setting('index.maxpathlen', '4096')), 'unknown')
  // What else newer gits tell of in sections that are theirs stays refused.
  for (const key of ['browser.x.cmd', 'man.x.cmd', 'trace2.eventtarget', 'survey.top', 'bundle.x.uri', 'extensions.newone', 'feature.newone', 'core.sha1dcbackend2', 'promisor.acceptfromserverurls', 'log.graphindent2', 'fetch.followremotehead2']) {
    assert.equal(verdict(key), 'refused', key)
  }
})

test('what every command is given is let be, as long as that has the last word', () => {
  const given = ['core.hookspath', 'core.fscache', 'core.fsmonitor', 'core.askpass', 'core.quotepath', 'credential.helper', 'diff.orderfile', 'gc.auto', 'i18n.commitencoding', 'lfs.url', 'log.mailmap', 'merge.ff', 'merge.autostash', 'status.showuntrackedfiles']
  for (const key of given) {
    assert.equal(verdict(key), 'given', key)
    assert.deepEqual(overridesFor([setting(key)], []), [], key)
    assert.equal(stillCounts(entries(['local', key, 'x'], ['command', key, 'y']), known), null, key)
    assert.equal(stillCounts(entries(['local', key, 'x']), known)?.key, key)
    assert.equal(stillCounts(entries(['command', key, 'y'], ['local', key, 'x']), known)?.key, key)
  }
  // Only by their whole names, and not those that are like them.
  for (const key of ['credential.https://example.invalid/.helper', 'i18n.other', 'lfs.https://example.invalid/.access']) assert.equal(verdict(key), 'let', key)
})

test('the files that settings name are told, and which of them must not lie in the repository', () => {
  const late = ['core.excludesfile', 'core.attributesfile', 'Core.ExcludesFile', 'user.signingkey']
  for (const key of [...late, 'gpg.ssh.allowedsignersfile', 'gpg.ssh.revocationfile']) {
    assert.equal(verdict(key), 'let', key)
    for (const name of ['~/.gitignore', '', '//server/share/x']) assert.deepEqual(fileNamed(setting(key, name), 'ssh'), { name, outside: late.includes(key) }, key)
    // Git takes this off the name, once. For a key it does not.
    assert.equal(fileNamed(setting(key, ':(optional):(optional)x'), 'ssh')?.name, key === 'user.signingkey' ? ':(optional):(optional)x' : ':(optional)x', key)
    // How git signs makes a difference for a key alone, and what could be one is a file anywhere else.
    if (key !== 'user.signingkey') for (const format of [null, 'openpgp', 'ssh']) assert.equal(fileNamed(setting(key, 'ssh-rsa AAAA'), format)?.name, 'ssh-rsa AAAA', key)
  }
  for (const key of ['user.name', 'user.x.signingkey', 'core.hookspath', 'core.x.excludesfile', 'gpg.SSH.revocationfile', 'mailmap.file', 'x.excludesfile']) assert.equal(fileNamed(setting(key), 'ssh'), null, key)
})

test('what git signs with is a file only where it signs for SSH, and where the key is not there itself', () => {
  const fileFor = (format: string | null, key: string): string | null => fileNamed(setting('user.signingkey', key), format)?.name ?? null
  const names = ['3AA5C34371567BD2', 'some.one@example.invalid', 'Some One <x>', '0x3AA5C343!', '~/.ssh/id_ed25519.pub', '/x/y', '//server/share/x', 'sk-ssh-ed25519@openssh.com AAAA', 'ecdsa-sha2-nistp256 AAAA', 'KEY::ssh-rsa AAAA', 'SSH-rsa AAAA', ' ssh-rsa AAAA', 'key:ssh-rsa']
  const keys = ['key::ssh-ed25519 AAAA', 'key::', 'ssh-ed25519 AAAA', 'ssh-']
  // Nothing is signed before it is known how.
  for (const format of ['openpgp', 'x509', null]) for (const name of [...names, ...keys]) assert.equal(fileFor(format, name), null, name)
  // What git does not know may be anything.
  for (const format of ['ssh', 'SSH', 'OpenPGP', 'X509', ' openpgp', 'openpgp ', '', 'true', 'x']) {
    for (const name of names) assert.equal(fileFor(format, name), name, `${format} ${name}`)
    for (const name of keys) assert.equal(fileFor(format, name), null, `${format} ${name}`)
  }

  // The last one counts, whoever set it.
  assert.equal(formatIn([]), 'openpgp')
  assert.equal(formatIn([setting('gpg.format', 'openpgp'), setting('gpg.format', 'ssh'), setting('gpg.ssh.format', 'x509'), setting('user.format', 'x509')]), 'ssh')
  assert.equal(formatIn([setting('gpg.format', 'ssh'), setting('gpg.format', '')]), '')
  for (const format of ['openpgp', 'x509', 'ssh']) {
    assert.deepEqual(signingAs(format), ['-c', `gpg.format=${format}`])
    assert.equal(verdict('gpg.format', format), 'let', format)
  }
  // Git ends with an error for any other as it signs. It is not to be a repository that has it do so.
  for (const format of ['SSH', ' ssh', 'ssh ', 'OpenPGP', '', 'true', 'x', 'ssh\n']) {
    assert.deepEqual(signingAs(format), [], JSON.stringify(format))
    assert.deepEqual([verdict('gpg.format', format), whyRefused(setting('gpg.format', format))], ['refused', 'format'], JSON.stringify(format))
  }
})

test('what is in a section that git does not have is let be, as long as git tells all of them', () => {
  const others = ['gitflow.branch.master', 'svn.authorsfile', 'svn-remote.svn.url', 'tgit.icon', 'made-up.Some Thing.key-1', 'extensions-of-mine.key']
  for (const key of others) {
    assert.equal(hangsOnGit(setting(key)), true, key)
    assert.equal(verdict(key), 'let', key)
    for (const unsure of [null, { ...known, all: false }]) assert.equal(verdictOn(setting(key), unsure), 'refused', key)
  }
  // Git has this one, which those who wrote the list did not know.
  for (const key of ['madeup.name', 'madeup.other', 'madeup.x.name', 'MadeUp.x']) {
    assert.equal(hangsOnGit(setting(key)), true, key)
    assert.equal(verdict(key), 'refused', key)
  }
  // Those that are listed are asked of nobody, and neither is what has no section.
  for (const key of ['core.autocrlf', 'core.new', 'hook.x.command', 'lfs.storage', 'Include.path', 'filter.x.smudge', '', 'x', '.x']) assert.equal(hangsOnGit(setting(key)), false, key)
})

test('names that other tools add for one branch or one remote are let be where git does not know them', () => {
  const others = ['branch.main.vscode-merge-base', `branch.${LINE_END}.gk-last-accessed`, 'branch.a=b.x', 'remote.origin.gh-resolved', 'remote..annex-uuid']
  for (const key of others) {
    assert.equal(hangsOnGit(setting(key)), true, key)
    assert.equal(verdict(key), 'let', key)
    for (const unsure of [null, { ...known, all: false }]) assert.equal(verdictOn(setting(key), unsure), 'refused', key)
  }
  // This git knows these, and they are not listed. What is not of one branch, or one remote, is git's alone.
  for (const key of ['branch.main.newer', 'Branch.main.Newer', 'branch.other', 'remote.other', 'core.other', 'merge.x.other', 'submodule.lib.other', 'gui.x.other']) assert.equal(verdict(key), 'refused', key)
  // These name programs, and another way to merge: that is known of them, also where a git does not tell of them, as this one.
  for (const key of ['remote.origin.uploadpack', 'remote.origin.receivepack', 'remote.x.vcs', 'remote..UploadPack']) {
    assert.deepEqual([verdict(key), hangsOnGit(setting(key)), whyRefused(setting(key))], ['refused', false, 'program'], key)
  }
  assert.deepEqual([verdict('branch.main.mergeoptions'), whyRefused(setting('branch.main.mergeoptions'))], ['refused', 'merge'])
  // Those that are listed are asked of nobody here either.
  for (const key of ['branch.main.remote', 'remote.origin.url', 'gui.encoding', 'user.name']) assert.equal(hangsOnGit(setting(key)), false, key)
})

test('what is another setting, or holds one, to a program that reads them line by line is refused', () => {
  const smuggled = ['lfs.extension.x.smudge=evil', 'lfs.storage=D:/x', ' lfs.storage = x', '\tcore.hooksPath=x', 'LFS.storage=x', 'a-1.b=', 'x.=']
  for (const key of ['user.name', 'branch.main.description', 'gitflow.x.y', 'filter.a.clean', 'remote.origin.url']) {
    for (const line of smuggled) {
      for (const value of [`x\n${line}`, `\n${line}\n`, `x\nmore\r\n${line}`, `x=y\n\n\n${line}`]) {
        assert.equal(verdict(key, value), 'refused', JSON.stringify([key, value]))
        assert.equal(whyRefused(setting(key, value)), 'hidden')
      }
    }
    // Text of several lines is nothing of the kind, nor is anything in the first line, which is told with its name.
    for (const value of ['one\ntwo\n\nthree', 'lfs.storage=x', 'see\nhttps://example.invalid/issues?id=12\n', 'x\na = b', 'x\nv1 = v2.3', 'x\n=lfs.storage=x', 'x\nlfs.storage', 'x\n.b=c', 'x\n名字.b=c', 'x\rlfs.storage=x']) {
      assert.notEqual(verdict(key, value), 'refused', JSON.stringify([key, value]))
    }
  }
  // A name of Git LFS's that ends earlier to it is another one. In other sections it can only be one of the same section.
  for (const key of ['lfs.extension.x.smudge=evil #.access', 'lfs.storage=D:/x.access', 'lfs.=.locksverify']) assert.equal(verdict(key, 'basic'), 'refused', key)
  for (const key of ['lfs.https://example.invalid/x.access', 'http.https://example.invalid/?a=b.sslverify', 'credential.https://example.invalid/?a=b.username', 'branch.a=b.remote']) assert.equal(verdict(key, 'gh:'), 'let', key)
})

test('an address that would stand for the one that keeps Git LFS off the network is refused', () => {
  for (const name of ['insteadof', 'pushinsteadof', 'InsteadOf']) {
    for (const value of [NO_SERVER, NO_SERVER.slice(0, -1), 'http://127.0.0.1', 'http://', 'http', 'h', '']) {
      assert.equal(verdict(`url.https://example.invalid/.${name}`, value), 'refused', value)
      assert.equal(whyRefused(setting(`url.https://example.invalid/.${name}`, value)), 'address')
    }
    for (const value of ['https://', 'git@example.invalid:', 'http://example.invalid/', 'http://127.0.0.1:80', `${NO_SERVER}x`, 'HTTP://', 'gh:']) assert.equal(verdict(`url.ssh://example.invalid/.${name}`, value), 'let', value)
  }
})

test('what a git knows is read from what it tells, and not trusted where it does not tell all', () => {
  const help = [...HELP, "'git help config' for more information", ''].join('\n')
  const told: Known = readKnown('git version 2.54.0.windows.1\n', help)
  assert.deepEqual(
    [...told.names].map(([section, names]) => `${section}: ${[...names].join(' ')}`),
    ['add: ignoreerrors', 'alias: * *.command', 'branch: *.remote *.newer sort', 'core: abbrev', 'http: *.*', 'includeif: *.path', 'madeup: name', 'pretty: *', 'receive: *.baddate']
  )
  assert.equal(told.all, true)
  assert.equal(readKnown('git version 2.54.0\n', help.replace(/\n/g, '\r\n')).all, true)
  // The git of Microsoft's knows settings that it does not tell of.
  assert.equal(readKnown('git version 2.54.0.vfs.0.1\n', help).all, false)
  // It told nothing, or something else, or not which git it is.
  assert.equal(readKnown('git version 2.54.0\n', '').all, false)
  assert.equal(readKnown('git version 2.54.0\n', 'usage: git help [-a|--all]\n').all, false)
  assert.equal(readKnown('', help).all, false)
})

test('what is given hangs on those settings alone that are set aside, on filters, on how git signs, and on where the repository is from', () => {
  const all = ['core.autocrlf', 'filter.x.clean', 'filter.x.smudge', 'filter.x.process', 'filter.x.required', 'filter.x.extrakeys', 'merge.x.driver', 'diff.x.command', 'gpg.program', 'gpg.ssh.program', 'gpg.format', 'remote.origin.url', 'remote.origin.fetch', 'branch.main.merge', 'branch.main.description', 'user.name', 'user.signingkey', 'gitflow.prefix.feature', 'core.hookspath']
  const some = deciding(all.map((key) => setting(key, 'x'))).map(({ key }) => key)
  assert.deepEqual(some, ['filter.x.clean', 'filter.x.smudge', 'filter.x.process', 'filter.x.required', 'merge.x.driver', 'diff.x.command', 'gpg.program', 'gpg.ssh.program', 'gpg.format', 'remote.origin.url'])
  // As they are, and as often as they are there.
  assert.deepEqual(deciding([setting('Filter.X.Clean', 'a'), setting('user.name', 'b'), setting('Filter.X.Clean', 'c')]), [setting('Filter.X.Clean', 'a'), setting('Filter.X.Clean', 'c')])
})

test('what is refused is told with what it does', () => {
  const why = {
    'hook.qa.command': 'program',
    'core.alternaterefscommand': 'program',
    'interactive.difffilter': 'program',
    'pull.twohead': 'merge',
    'gpg.format': 'format',
    'lfs.extension.qa.smudge': 'lfs-program',
    'lfs.customtransfer.qa.path': 'lfs-program',
    'lfs.standalonetransferagent': 'lfs-program',
    'lfs.http://127.0.0.1:9/.standalonetransferagent': 'lfs-program',
    'include.path': 'include',
    'includeif.gitdir:**.path': 'include',
    'core.worktree': 'elsewhere',
    'lfs.storage': 'elsewhere',
    'extensions.refstorage': 'elsewhere',
    'core.unsetenvvars': 'opens',
    'attr.tree': 'attributes',
    'filter.a=b.smudge': 'name',
    'lfs.storage=x.access': 'hidden',
    'core.virtualfilesystem': 'unknown',
    'trace2.eventtarget': 'unknown'
  } as const
  for (const [key, expected] of Object.entries(why)) assert.equal(whyRefused(setting(key)), expected, key)
  // The place of a file, and what git itself goes by, are found out elsewhere.
  const others = { 'core.excludesfile': 'away', 'user.signingkey': 'inside', 'filter.x.clean': 'counts', 'filter.x.process': 'weakens' } as const
  // A filter is told of in its own way: it must not just be taken out, and nothing of it be copied.
  const [filter, filterTold] = saidOfSetting('filter.x.clean', 'D:\\r\\.git\\config', 'filter')
  assert.match(filter, /^Git was not run: filter\.x\.clean is among the settings of this repository \(D:\\r\\\.git\\config\)\. .*must not copy.*Only where they are sure that no file needs the filter/)
  assert.doesNotMatch(filter, /\p{Script=Han}/u)
  assert.match(filterTold, /^没有运行 git：这个仓库的设置文件（D:\\r\\\.git\\config）里有 filter\.x\.clean。.*全局安装方式，再试一次；不要把这里写的命令抄到你自己的设置里。只有确定没有文件还需要它，才可以从这个文件里删掉它。.*自己删除 worktree 的文件夹，再删除会话；它的 git 分支会留在仓库里。/)
  for (const [key, expected] of [...Object.entries(why), ...Object.entries(others)]) {
    const [english, told] = saidOfSetting(key, 'D:\\r\\.git\\config', expected)
    for (const said of [english, told]) assert.ok(said.includes(key) && said.includes('D:\\r\\.git\\config'), said)
    assert.doesNotMatch(english, /\p{Script=Han}/u)
    assert.match(told, /^没有运行 git：这个仓库的设置文件（.*）里有 .*。.*用文本编辑器把它从这个文件里删掉，再试一次。/)
    // Nobody is told to run git there, or to copy what is there into their own settings. A tool has its own way to get there.
    assert.equal(/先不要自己在这个仓库里运行 git/.test(told) && /do not run git there by hand/.test(english), expected !== 'format', key)
    assert.doesNotMatch(told, /全局设置/)
    assert.equal(/全局安装方式/.test(told), ['program', 'lfs-program', 'name'].includes(expected), key)
    // There is another way out where the file is still needed.
    if (expected === 'inside') assert.match(told, /移到仓库外面.*完整路径.*~\//)
  }
})

test('a program that the settings of a repository name is set aside; one the person named takes its place', () => {
  const named = (...keys: string[]): Setting[] => keys.map((key) => setting(key, 'evil'))
  // Nothing of the repository's names a program: nothing is added.
  assert.deepEqual(overridesFor(named('core.bare', 'user.name'), named('filter.lfs.smudge')), [])
  // Where the person has a filter of that name, theirs is put back in place of the repository's.
  assert.deepEqual(overridesFor(named('filter.lfs.smudge'), [setting('filter.lfs.smudge', 'git-lfs smudge -- %f')]), ['-c', 'filter.lfs.smudge=git-lfs smudge -- %f'])
  // The later of the person's own settings is the one that counts, as it does for git.
  assert.deepEqual(overridesFor(named('gpg.program'), [setting('gpg.program', 'gpg-a'), setting('gpg.program', 'gpg-b')]), ['-c', 'gpg.program=gpg-b'])
  // A merge driver is replaced by one that runs nothing and reports the file as in conflict.
  assert.deepEqual(overridesFor(named('merge.planted.driver'), []), ['-c', 'merge.planted.driver=exit 1'])
  // The programs for comparing and for signing.
  const programs = named('diff.external', 'diff.img.textconv', 'diff.img.command', 'gpg.program', 'gpg.openpgp.program', 'gpg.ssh.program', 'gpg.x509.program', 'gpg.ssh.defaultkeycommand')
  assert.deepEqual(
    overridesFor(programs, []).filter((flag) => flag !== '-c'),
    ['diff.external=', 'diff.img.textconv=', 'diff.img.command=', 'gpg.program=gpg', 'gpg.openpgp.program=gpg', 'gpg.ssh.program=ssh-keygen', 'gpg.x509.program=gpgsm', 'gpg.ssh.defaultkeycommand=']
  )
  // A setting named twice is answered once.
  assert.deepEqual(overridesFor(named('merge.m.driver', 'merge.m.driver'), []), ['-c', 'merge.m.driver=exit 1'])
})

test("a filter of the person's own is kept in use, and must not fail where either of the two says so", () => {
  const of = (...list: [name: string, value: string][]): Setting[] => list.map(([name, value]) => setting(`filter.crypt.${name}`, value))
  const theirs = of(['clean', 'their clean'], ['smudge', 'their smudge'])
  const given = (repository: Setting[], person = theirs): string[] => overridesFor(repository, person).filter((flag) => flag !== '-c')
  const found = (repository: Setting[], person = theirs): [key: string, why: string] | null => {
    const lone = unfiltered(repository, person)
    return lone && [lone.setting.key, lone.why]
  }
  const weaker = (repository: Setting[], person = theirs): string | null => {
    const lone = found(repository, person)
    if (lone) assert.equal(lone[1], 'weakens')
    return lone && lone[0]
  }
  // What the repository names and they name as well is theirs. Nothing else of it changes.
  assert.equal(weaker(of(['clean', 'evil'], ['smudge', 'evil'])), null)
  assert.deepEqual(given(of(['clean', 'evil'])), ['filter.crypt.clean=their clean'])
  // What they do not name cannot be taken away again: git would run neither of the others, be it empty.
  for (const value of ['evil', '']) assert.equal(weaker(of(['clean', 'evil'], ['process', value])), 'filter.crypt.process')
  for (const name of ['clean', 'smudge']) assert.equal(weaker(of([name, 'evil']), of(['process', 'theirs'])), `filter.crypt.${name}`)
  // One that they have emptied is none, and by a name in other letters it is another one.
  assert.equal(weaker(of(['clean', 'evil']), [...theirs, ...of(['clean', ''])]), 'filter.crypt.clean')
  assert.deepEqual(found([setting('filter.CRYPT.process', 'evil')]), ['filter.CRYPT.process', 'filter'])
  // Where they have no filter by that name, files could go without one, whatever the repository names, be it empty.
  for (const person of [[], of(['required', 'true']), of(['clean', '']), [setting('filter.other.clean', 'x')]]) {
    for (const name of ['clean', 'smudge', 'process']) {
      for (const value of ['evil', '']) assert.deepEqual(found(of(['required', 'false'], [name, value]), person), [`filter.crypt.${name}`, 'filter'])
    }
    // No program is named by these.
    assert.equal(found(of(['required', 'true'], ['extrakeys', 'x']), person), null)
  }
  // Each of several counts.
  assert.deepEqual(found([...of(['clean', 'evil']), setting('filter.other.smudge', 'evil')]), ['filter.other.smudge', 'filter'])
  assert.equal(found([setting('merge.crypt.driver', 'evil'), setting('core.autocrlf', 'true')]), null)

  // Neither can make less of what the other says. Only what surely turns it off does.
  const said: [repository: string | null, person: string | null, given: string | null][] = [
    [null, 'true', null],
    ['false', 'true', 'true'],
    ['true', 'false', 'true'],
    ['', 'true', 'true'],
    ['false', null, 'false'],
    ['0', 'No', 'false'],
    ['OFF', '', 'false'],
    ['true', null, 'true'],
    ['1', 'false', 'true'],
    ['0x0', 'false', 'true'],
    ['maybe', 'off', 'true']
  ]
  for (const [repository, person, expected] of said) {
    const own = [...theirs, ...(person === null ? [] : of(['required', person]))]
    const flags = expected === null ? [] : [`filter.crypt.required=${expected}`]
    assert.deepEqual(given(repository === null ? [] : of(['required', repository]), own), flags, `${repository}, ${person}`)
  }
  // It counts as well where the repository says nothing of that, and names a program; and the last one does.
  assert.deepEqual(given(of(['clean', 'evil']), [...theirs, ...of(['required', 'true'])]), ['filter.crypt.clean=their clean', 'filter.crypt.required=true'])
  // Not so in the repository: what comes last can be about another worktree.
  for (const order of [['true', 'false'], ['false', 'true']]) assert.deepEqual(given(of(...order.map((value): [string, string] => ['required', value]))), ['filter.crypt.required=true'])
  assert.deepEqual(given(of(['required', 'false']), [...theirs, ...of(['required', 'true'], ['required', 'no'])]), ['filter.crypt.required=false'])
  // Nothing is said of it where they have no such filter, and the repository names no program for it.
  assert.deepEqual(given(of(['required', 'true']), []), [])
  // What cannot be given by its name cannot be said to be so.
  // Where there is no such filter, it says nothing of one.
  for (const name of ['a=b', '', UNREADABLE]) assert.equal(weaker([setting(`filter.${name}.required`, 'false')], []), null)
  for (const name of ['a=b', '', UNREADABLE]) assert.equal(weaker([setting(`filter.${name}.required`, 'false')], [setting(`filter.${name}.clean`, 'x')]), `filter.${name}.required`)

  // Git has to go by all that it was given.
  const flags = ['-c', 'filter.crypt.clean=a=b', '-c', 'filter.crypt.required=true']
  const taken = entries(['global', 'filter.crypt.clean', 'x'], ['command', 'filter.crypt.clean', 'a=b'], ['command', 'filter.crypt.required', 'true'])
  assert.equal(notTaken([], []), null)
  assert.equal(notTaken(flags, taken), null)
  assert.equal(notTaken(flags, taken.slice(0, -1))?.key, 'filter.crypt.required')
  assert.equal(notTaken(flags, [...taken, ...entries(['worktree', 'filter.crypt.clean', 'evil'])])?.key, 'filter.crypt.clean')
})

test('a program is set aside by whatever name it has, and refused where that name cannot be given to git', () => {
  for (const name of ['demo', '.', 'a.', 'a.b', '名字', 'Demo', 'a"b\\c', LINE_END, `a${LINE_END}b`, `a${PARAGRAPH_END}`, ' ', '%', '-c']) {
    assert.equal(verdict(`filter.${name}.smudge`), 'aside', JSON.stringify(name))
    assert.deepEqual(overridesFor([setting(`filter.${name}.smudge`)], [setting(`filter.${name}.smudge`, 'theirs')]), ['-c', `filter.${name}.smudge=theirs`], JSON.stringify(name))
    assert.deepEqual(overridesFor([setting(`merge.${name}.driver`)], []), ['-c', `merge.${name}.driver=exit 1`], JSON.stringify(name))
    assert.deepEqual(overridesFor([setting(`diff.${name}.textconv`)], []), ['-c', `diff.${name}.textconv=`], JSON.stringify(name))
  }
  // Git would take what comes before the sign for the whole name; the mark stands for bytes that
  // are no text; and nobody gives a filter no name.
  for (const name of ['', '=', 'a=b', 'a=', '=b', UNREADABLE, `a${UNREADABLE}b`]) {
    for (const key of [`filter.${name}.clean`, `filter.${name}.process`, `merge.${name}.driver`, `diff.${name}.command`]) {
      assert.equal(verdict(key), 'refused', JSON.stringify(key))
      assert.equal(whyRefused(setting(key)), 'name', JSON.stringify(key))
    }
    // What is let be can have any name: it does not have to be given.
    assert.equal(verdict(`branch.${name}.remote`), 'let')
  }
  assert.equal(verdict('filter..required'), 'let')
  // What has no name in the middle has none to be empty.
  for (const key of ['gpg.program', 'diff.external']) assert.equal(verdict(key), 'aside', key)
})

test('nothing of the repository counts that is neither let be nor set aside, whatever it was read as', () => {
  const left = (...list: [string, string, string][]): string | null => stillCounts(entries(...list), known)?.key ?? null
  assert.equal(left(), null)
  assert.equal(left(['local', 'core.autocrlf', 'true'], ['worktree', 'core.longpaths', 'true'], ['local', 'gitflow.prefix.feature', 'x']), null)
  // What the person has is theirs, and what was given with the command is the app's.
  assert.equal(left(['system', 'filter.lfs.smudge', 'git-lfs'], ['global', 'hook.mine.command', 'mine'], ['command', 'core.unsetenvvars', '']), null)
  // Set aside: what was given with the command comes last. It has to be by just the same name.
  assert.equal(left(['local', 'filter.a.smudge', 'evil'], ['command', 'filter.a.smudge', '']), null)
  assert.equal(left(['local', 'filter.a.smudge', 'evil']), 'filter.a.smudge')
  assert.equal(left(['command', 'filter.a.smudge', ''], ['local', 'filter.a.smudge', 'evil']), 'filter.a.smudge')
  assert.equal(left(['local', 'filter.a.smudge', 'evil'], ['global', 'filter.a.smudge', 'mine']), 'filter.a.smudge')
  assert.equal(left(['local', 'filter..smudge', 'evil'], ['command', 'filter.smudge', '']), 'filter..smudge')
  assert.equal(left(['local', 'filter.A.smudge', 'evil'], ['command', 'filter.a.smudge', '']), 'filter.A.smudge')
  assert.equal(left(['local', `filter.${LINE_END}.smudge`, 'evil'], ['command', `filter.${PARAGRAPH_END}.smudge`, '']), `filter.${LINE_END}.smudge`)
  // What is refused is so though the command is given something else for it: git may take both.
  assert.equal(left(['local', 'core.unsetenvvars', 'PATH'], ['command', 'core.unsetenvvars', '']), 'core.unsetenvvars')
  assert.equal(left(['local', 'hook.a.command', 'evil']), 'hook.a.command')
  // Where git does not say where a setting stands, it is the repository's.
  assert.equal(left(['unknown', 'filter.b.process', 'evil']), 'filter.b.process')
  assert.equal(stillCounts(entries(['local', 'gitflow.prefix.feature', 'x']), null)?.key, 'gitflow.prefix.feature')
})
