// The folders a person said a model may read: how the list is kept in the settings.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as model from '../src/main/settings-model.ts'

const windows = true

test('a settings file from before the app asked about folders has no list, and says so by having none', () => {
  const old = model.readSettings({ recentWorkspaces: ['D:\\Work\\App'] })
  assert.equal('trustedFolders' in old, false)
  // The page is given a list either way.
  assert.deepEqual(model.toPublic(old).trustedFolders, [])
  assert.equal(model.isTrusted(old, 'D:\\Work\\App', windows), false)

  // The folders in use by then are written down as trusted, once; an empty list is a list too.
  const seeded = model.trustFolders(old, old.recentWorkspaces ?? [], windows)
  assert.deepEqual(seeded.trustedFolders, ['D:\\Work\\App'])
  assert.deepEqual(model.trustFolders(model.readSettings({}), [], windows).trustedFolders, [])
  assert.deepEqual(model.readSettings(JSON.parse(JSON.stringify(model.trustFolders(model.readSettings({}), [], windows)))).trustedFolders, [])
})

test('a folder is trusted once, however it is spelled, and what is no folder is not kept', () => {
  let settings = model.trustFolders(model.readSettings({}), ['D:\\Work\\App'], windows)
  settings = model.trustFolders(settings, ['d:/work/app/', 'D:\\Work\\APP', ' D:\\Notes ', '', '   '], windows)
  assert.deepEqual(settings.trustedFolders, ['D:\\Work\\App', 'D:\\Notes'])
  assert.deepEqual(model.toPublic(settings).trustedFolders, ['D:\\Work\\App', 'D:\\Notes'])
  assert.ok(model.isTrusted(settings, 'd:/work/app', windows))
  assert.ok(model.isTrusted(settings, 'D:\\Notes\\', windows))
  // A folder inside a trusted one was not asked about, and neither was the one around it.
  assert.equal(model.isTrusted(settings, 'D:\\Work\\App\\sub', windows), false)
  assert.equal(model.isTrusted(settings, 'D:\\Work', windows), false)
  assert.equal(model.isTrusted(settings, '', windows), false)

  // Where the case of a name counts, two spellings are two folders.
  const posix = model.trustFolders(model.readSettings({}), ['/home/me/App', '/home/me/app', '/home/me/App/'], false)
  assert.deepEqual(posix.trustedFolders, ['/home/me/App', '/home/me/app'])
  assert.equal(model.isTrusted(posix, '/home/me/APP', false), false)
})

test('a workspace taken out of the app loses the yes it was given', () => {
  const settings = model.trustFolders(model.readSettings({ recentWorkspaces: ['D:\\Work\\App', 'D:\\Notes'] }), ['D:\\Work\\App', 'D:\\Notes'], windows)
  const gone = model.forgetWorkspace(settings, 'd:\\work\\app\\', windows)
  assert.deepEqual(gone.trustedFolders, ['D:\\Notes'])
  assert.deepEqual(gone.recentWorkspaces, ['D:\\Notes'])
  // The last one leaves an empty list, not none: the folders from before are not seen to a second time.
  assert.deepEqual(model.forgetWorkspace(gone, 'D:\\Notes', windows).trustedFolders, [])
  // In a file that has no list yet, there is still none afterwards.
  const old = model.readSettings({ recentWorkspaces: ['D:\\Work\\App'] })
  assert.equal('trustedFolders' in model.forgetWorkspace(old, 'D:\\Work\\App', windows), false)
})

test('where a folder led is kept with the yes to it, by whichever spelling it is named, and nothing is told of it without one', () => {
  const none = model.trustFolders(model.readSettings({}), [], windows)
  const settings = model.trustFolder(none, ' D:\\Work\\App ', 'E:\\Real\\App', windows)
  assert.deepEqual(settings.trustedFolders, ['D:\\Work\\App'])
  assert.deepEqual(settings.trustedPlaces, { 'd:/work/app': 'E:\\Real\\App' })
  assert.equal(model.placeNoted(settings, 'd:/work/APP/', windows), 'E:\\Real\\App')
  assert.equal(model.placeNoted(settings, 'D:\\Work', windows), undefined)
  // The page is told which folders were said yes to, and asks the main process for the rest.
  assert.equal('trustedPlaces' in model.toPublic(settings), false)

  // Said yes to again, at another place, the later place counts, under the same folder.
  const again = model.trustFolder(settings, 'd:\\work\\app', 'F:\\New\\App', windows)
  assert.deepEqual([again.trustedFolders, again.trustedPlaces], [['D:\\Work\\App'], { 'd:/work/app': 'F:\\New\\App' }])
  // Not there to be looked at, what was known of it stays. One that was never said yes to has nothing known.
  assert.deepEqual(model.trustFolder(again, 'D:\\Work\\App', undefined, windows).trustedPlaces, { 'd:/work/app': 'F:\\New\\App' })
  const stray = { ...none, trustedPlaces: { 'd:/notes': 'E:\\Somewhere', 'd:/kept': 'E:\\Kept' } }
  assert.equal(model.placeNoted(stray, 'D:\\Notes', windows), undefined)
  assert.deepEqual(model.trustFolder(stray, 'D:\\Notes', undefined, windows).trustedPlaces, { 'd:/kept': 'E:\\Kept' })

  // Taken out of the app, the folder leaves no place behind; the last one leaves none at all.
  const two = model.trustFolder(again, 'D:\\Notes', 'D:\\Notes', windows)
  const gone = model.forgetWorkspace(two, 'd:/work/app', windows)
  assert.deepEqual(gone.trustedPlaces, { 'd:/notes': 'D:\\Notes' })
  assert.equal('trustedPlaces' in model.forgetWorkspace(gone, 'D:\\Notes', windows), false)
  assert.equal(model.placeNoted(model.trustFolders(gone, ['D:\\Work\\App'], windows), 'D:\\Work\\App', windows), undefined)
})

test('a yes from before it was written down where a folder led gets its place once, and no other yes does', () => {
  const old = model.trustFolders(model.readSettings({}), ['D:\\Work\\App'], windows)
  assert.equal(model.placeNoted(old, 'D:\\Work\\App', windows), undefined)
  const noted = model.notePlace(old, 'd:/work/app', 'D:\\Work\\App', windows)
  assert.deepEqual(noted.trustedPlaces, { 'd:/work/app': 'D:\\Work\\App' })
  assert.equal(model.notePlace(noted, 'D:\\Work\\App', 'E:\\Elsewhere', windows), noted)
  assert.equal(model.notePlace(old, 'D:\\Notes', 'D:\\Notes', windows), old)
})

test('the yes to git goes where a folder has come to lead somewhere else, and stays where it has not', () => {
  const trusted = model.trustFolder(model.trustFolders(model.readSettings({}), [], windows), 'D:\\Repo', 'D:\\Repo', windows)
  const allowed = model.allowGit(model.trustFolder(trusted, 'D:\\Other', 'D:\\Other', windows), 'D:\\Other', windows)
  const both = model.allowGit(allowed, 'D:\\Repo', windows)
  const git = (settings: typeof both): boolean[] => ['D:\\Repo', 'D:\\Other'].map((repo) => model.allowsGit(settings, repo, windows))
  assert.deepEqual(git(both), [true, true])
  // The same place, in whichever spelling, or a folder that is not there.
  for (const place of ['D:\\Repo', 'd:/repo/', undefined]) assert.deepEqual(git(model.trustFolder(both, 'D:\\Repo', place, windows)), [true, true], String(place))
  assert.deepEqual(git(model.trustFolder(both, 'D:\\Repo', 'E:\\Theirs', windows)), [false, true])
  // Nor is it the same place where its name ends in a space, which the key of a folder leaves out.
  assert.deepEqual(git(model.trustFolder(both, 'D:\\Repo', 'D:\\Repo ', windows)), [false, true])
  // With a yes from before it was written down where it led, it was to lead to its own path.
  const { trustedPlaces: _places, ...old } = both
  assert.deepEqual(git(model.trustFolder(old, 'D:\\Repo', 'D:\\Repo', windows)), [true, true])
  assert.deepEqual(git(model.trustFolder(old, 'D:\\Repo', 'E:\\Theirs', windows)), [false, true])
})

test('the places survive the file, cleaned of what is none, and an earlier build keeps the folders without them', () => {
  const odd = JSON.parse('{"trustedFolders":["D:\\\\A","__proto__","constructor"],"trustedPlaces":{"d:/a":"E:\\\\A","__proto__":"E:\\\\P","":"E:\\\\X","d:/b":5,"d:/c":"  ","d:/d":null}}')
  const read = model.readSettings(odd)
  assert.deepEqual(Object.entries(read.trustedPlaces ?? {}), [['d:/a', 'E:\\A'], ['__proto__', 'E:\\P']])
  assert.equal(model.placeNoted(read, '__proto__', windows), 'E:\\P')
  // What every object has is no place of a folder.
  assert.equal(model.placeNoted(read, 'constructor', windows), undefined)
  assert.deepEqual(model.readSettings(JSON.parse(JSON.stringify(read))), read)
  for (const none of [undefined, null, [], 'D:\\A', 5, {}]) assert.equal('trustedPlaces' in model.readSettings({ trustedPlaces: none }), false, String(none))
  // The list of the folders is as it was, so an earlier build goes on with it.
  assert.deepEqual(read.trustedFolders, ['D:\\A', '__proto__', 'constructor'])
})

test('what the file holds as the list is cleaned of what is no folder', () => {
  const read = model.readSettings({ trustedFolders: ['D:\\A', 5, null, '', '  ', { dir: 'x' }, 'D:\\B'] })
  assert.deepEqual(read.trustedFolders, ['D:\\A', 'D:\\B'])
  for (const odd of ['D:\\A', 5, null, {}]) assert.equal('trustedFolders' in model.readSettings({ trustedFolders: odd }), false, String(odd))
})
