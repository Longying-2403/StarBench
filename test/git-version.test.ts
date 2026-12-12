// Run with: node --test test/git-version.test.ts
// The word about a Git for Windows that is older than the one with the security fixes
// (src/shared/git-version.ts, `Git.outdated`, src/renderer/src/OldGit.tsx): which versions it is
// said of, that nothing is said on a guess, and what is said.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { GIT_FOR_WINDOWS_URL, SAFE_GIT_FOR_WINDOWS, SAFE_GIT_FOR_WINDOWS_NAME, oldGitForWindows } from '../src/shared/git-version.ts'
import { selectUiLanguage, ui } from '../src/shared/ui-text.ts'
import { UI_LANGUAGES } from '../src/shared/ui-language.ts'
import { program, scratch, withGit } from './git-scratch.ts'

const source = (file: string): string => readFileSync(fileURLToPath(new URL(`../src/${file}`, import.meta.url)), 'utf8')

test('a Git for Windows is too old by its three numbers, and nothing is said of what does not read as one', () => {
  assert.deepEqual([...SAFE_GIT_FOR_WINDOWS], [2, 56, 1])
  assert.equal(SAFE_GIT_FOR_WINDOWS_NAME, '2.56.1')
  const old = (said: string): string | null => oldGitForWindows(said)
  // As git writes it, with the line end, and with the one Windows writes.
  assert.equal(old('git version 2.53.0.windows.4\n'), '2.53.0.windows.4')
  assert.equal(old('git version 2.53.0.windows.4\r\n'), '2.53.0.windows.4')
  assert.equal(old('git version 2.56.0.windows.1'), '2.56.0.windows.1')
  assert.equal(old('git version 2.9.3.windows.2'), '2.9.3.windows.2', 'numbers, not letters: 9 comes before 56')
  assert.equal(old('git version 1.99.99.windows.1'), '1.99.99.windows.1')
  // One on its way to a release that is older counts by its numbers too.
  assert.equal(old('git version 2.56.0.rc2.windows.1'), '2.56.0.rc2.windows.1')
  // The one with the fixes, any build of it, and what came after.
  for (const fine of ['2.56.1.windows.1', '2.56.1.windows.2', '2.56.2.windows.1', '2.57.0.windows.1', '2.57.0.rc0.windows.1', '3.0.0.windows.1', '2.100.0.windows.1']) {
    assert.equal(old(`git version ${fine}\n`), null, fine)
  }
  // No Git for Windows: nothing here says which of those have the fixes.
  for (const other of ['git version 2.39.5', 'git version 2.39.5 (Apple Git-154)', 'git version 2.53.0.vfs.0.0', 'git version 2.53.0.linux.1']) assert.equal(old(other), null, other)
  // Not what git writes: nothing is said on a guess.
  for (const odd of [
    '', 'git', 'git version', 'git version 2.53.windows.1', 'git version 2.53.0.windows', 'git version 2.53.0.windows.x', 'git version x.53.0.windows.1',
    'version 2.53.0.windows.4', ' git version 2.53.0.windows.4', 'git version 2.53.0.windows.4 and more', 'git version 2.53.0.windows.4\nmore',
    'git version 2.53.0.<b>.windows.1', 'git version 2.53.0.a.b.c.d.windows.1', `git version 2.53.0.${'a'.repeat(17)}.windows.1`, 'git version 999999.0.0.windows.1',
    `git version 2.53.0${String.fromCodePoint(0x202e)}.windows.1`
  ]) {
    assert.equal(old(odd), null, JSON.stringify(odd))
  }
})

test('the app asks the git it would run, in no repository, and says of it what its own word for itself says', withGit, async (t) => {
  const s = await scratch(t)
  const expected = process.platform === 'win32' ? oldGitForWindows(execFileSync(program!, ['version'], { encoding: 'utf8', windowsHide: true })) : null
  const git = s.anew({ allowed: () => false })
  assert.equal(await git.outdated(), expected)
  assert.equal(await git.outdated(), expected, 'asked again, the same')
  // Elsewhere than on Windows nothing is asked and nothing is said; nor where there is no git.
  assert.equal(await s.anew({ platform: 'linux' }).outdated(), null)
  assert.equal(await s.anew({ env: { PATH: s.root, Path: s.root } }).outdated(), null)
})

test('the notice says the version and the one to use, in each language, and leads to the site of Git for Windows and nowhere else', async () => {
  assert.equal(GIT_FOR_WINDOWS_URL, 'https://gitforwindows.org/')
  const page = source('renderer/src/OldGit.tsx')
  // The address is the fixed one, and what main answers is only ever shown as text.
  assert.match(page, /link: \{ label: ui\('前往下载页面'\), href: GIT_FOR_WINDOWS_URL \}/)
  assert.equal(page.match(/href/g)?.length, 2, 'one address, in the type and in the notice')
  assert.match(page, /if \(gone \|\| !version \|\| heardOf\(version\)\) return/)
  assert.match(page, /actions: \[\{ label: ui\('这个版本不再提醒'\), run: \(\) => heard\(version\) \}\]/)
  assert.match(source('main/index.ts'), /pageIpc\.handle\('git:old', \(\) => git\.outdated\(\)\)/)
  assert.match(source('preload/index.ts'), /oldGit: \(\) => ipcRenderer\.invoke\('git:old'\)/)
  assert.match(source('renderer/src/App.tsx'), /useOldGitNotice\(\)/)

  const key = '这台电脑上的 Git for Windows 是 {0}。请使用 {1} 或更新的版本：更早的版本有 git 官方在 2026 年 11 月公布的安全问题。'
  const texts = new Set<string>()
  try {
    for (const { id } of UI_LANGUAGES) {
      selectUiLanguage(id)
      const text = ui(key, '2.53.0.windows.4', SAFE_GIT_FOR_WINDOWS_NAME)
      assert.ok(text.includes('2.53.0.windows.4') && text.includes('2.56.1') && text.includes('2026'), id)
      texts.add(text)
      texts.add(ui('建议更新 Git for Windows'))
    }
  } finally {
    selectUiLanguage('zh-CN')
  }
  assert.equal(texts.size, 6)
})
