// Run with: node --test test/about.test.ts
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ABOUT, buildLabel, runningLabel } from '../src/shared/about.ts'

test('what the About page says of the project is what the project says of itself', async () => {
  const manifest = JSON.parse(await readFile('package.json', 'utf8')) as { homepage: string; repository: { url: string }; author: string; version: string }
  // Where the code is: the same place the package names.
  assert.equal(ABOUT.repo.url, manifest.homepage)
  assert.equal(manifest.repository.url, `git+${ABOUT.repo.url}.git`)
  assert.equal(ABOUT.issues.url, `${ABOUT.repo.url}/issues`)
  // Who makes it: the author the package names comes first, then the team that tests it.
  assert.equal(ABOUT.authors[0].name, manifest.author)
  assert.deepEqual(
    ABOUT.authors.map((who) => who.role),
    ['作者', '参与测试的团队']
  )
  // The code, its issues and its author are pages on GitHub, written without a slash at their end;
  // the team that tests it is at its own site.
  for (const { url } of [ABOUT.repo, ABOUT.issues, ABOUT.authors[0]]) assert.match(url, /^https:\/\/github\.com\/[\w-]+(\/[\w-]+)*$/, url)
  assert.equal(ABOUT.authors[1].url, 'https://projectstars.net')
  assert.equal(ABOUT.authors[1].name, '星空计划 Team Project Stars')
  // The page shows the version of the running app; the package has one to show.
  assert.match(manifest.version, /^\d+\.\d+\.\d+/)
  assert.equal(ABOUT.stage, 'Beta')
  // Beside the version stands the revision: a whole number, counted from one.
  assert.ok(Number.isInteger(ABOUT.revision) && ABOUT.revision >= 1, String(ABOUT.revision))
  // A build is named by both, with "-r." between them: the hyphen and the dot are the author's.
  assert.equal(buildLabel('0.1.0', 11), '0.1.0-r.11')
  assert.equal(buildLabel(manifest.version), `${manifest.version}-r.${ABOUT.revision}`)
  // A build given out to try has a word after that; a revision has none. The word is one plain
  // word, so that the name stays a name.
  assert.equal(runningLabel('0.1.0-r.16', 'preview'), '0.1.0-r.16-preview')
  assert.equal(runningLabel('0.1.0-r.16', ''), '0.1.0-r.16')
  assert.match(ABOUT.trial, /^([a-z][a-z0-9_.]*)?$/, ABOUT.trial)
})

test('the stage is marked once at the head of the sidebar and once on the About page, and nowhere else there', async () => {
  const source = async (file: string) => (await readFile(`src/renderer/src/${file}`, 'utf8')).replace(/\r\n/g, '\n')
  const sidebar = await source('Sidebar.tsx')
  assert.match(sidebar, /\{!folded && <span className="sidebar-name">StarBench<\/span>\}\n\s*\{!folded && <span className="badge sidebar-stage">\{ABOUT\.stage\}<\/span>\}/)
  const settings = await source('Settings.tsx')
  const about = settings.slice(settings.indexOf('function AboutTab('), settings.indexOf('export function SettingsPage('))
  assert.equal(about.match(/ABOUT\.stage/g)?.length, 1, 'one mark, beside the name at the head')
  assert.match(about, /<span className="about-name">StarBench<\/span>\s*<span className="badge">\{ABOUT\.stage\}<\/span>/)
  // The version is written without the stage, and neither the look for updates nor its switch has a mark of its own.
  assert.match(about, /\{version \? runningLabel\(buildLabel\(version\)\) : '…'\}/)
  assert.doesNotMatch(await source('UpdateCheck.tsx'), /update-beta|BetaMark|>Beta</)
  // The links: GitHub's mark for pages there, an issue's for the issues, a globe and the name for a site of its own; the address in the tip.
  assert.match(about, /<dd>\{link\(ABOUT\.repo\.url, <GitHubIcon \/>, 'GitHub'\)\}<\/dd>/)
  assert.match(about, /link\(ABOUT\.issues\.url, <IssueIcon \/>, ABOUT\.issues\.label\)/)
  assert.match(about, /\{author\.name\}\s*\{link\(author\.url, <GitHubIcon \/>, 'GitHub'\)\}/)
  assert.match(about, /link\(author\.url, <GlobeIcon \/>, author\.name\)/)
  assert.match(about, /data-tip=\{url\}/)
})
