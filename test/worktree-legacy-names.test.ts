import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Worktrees } from '../src/main/worktrees.ts'
import { appBranches, feed, scratch, usedBy, whereIs, withGit, worktree } from './worktree-scratch.ts'

for (const cache of ['true', 'false']) {
  test('Windows worktrees refuse legacy names before checkout or staging, fscache=' + cache, withGit, async (t) => {
    const s = await scratch(t)
    s.raw(s.repo, 'config', 'core.fscache', cache)
    const trees = new Worktrees({ git: s.git, whereIs, usedBy, windows: true })
    await s.put(s.repo, '中文�.txt', 'valid UTF-8')
    s.raw(s.repo, 'add', '.')
    s.raw(s.repo, 'commit', '-qm', 'UTF-8 names')
    const valid = await trees.create(s.repo, 'valid')
    assert.equal((await trees.commit(valid, 'clean')).commit, null)
    const blob = s.raw(s.repo, 'rev-parse', 'HEAD:a.txt').trim()
    const entry = Buffer.concat([Buffer.from('100644 ' + blob + '\t'), Buffer.from([0xb9, 0xfd]), Buffer.from('.txt\0')])
    feed(s, s.repo, entry, 'update-index', '-z', '--add', '--index-info')
    s.raw(s.repo, 'commit', '-qm', 'older filename')
    const branches = appBranches(s)
    await assert.rejects(trees.create(s.repo, 'new'), /not UTF-8/)
    assert.equal(appBranches(s), branches)
    const old = await worktree(s, 'older')
    const folder = trees.folderOf(old)
    await s.put(folder, 'normal.txt', 'keep this change')
    const before = s.raw(folder, 'write-tree')
    const head = s.raw(folder, 'rev-parse', 'HEAD')
    await assert.rejects(trees.commit(old, 'save'), /not UTF-8/)
    assert.equal(s.raw(folder, 'write-tree'), before)
    assert.equal(s.raw(folder, 'rev-parse', 'HEAD'), head)
  })
}

for (const cache of ['true', 'false']) {
  test('Windows refuses a legacy directory component in the checkout commit or the staging index, fscache=' + cache, withGit, async t => {
    const s = await scratch(t)
    s.raw(s.repo, 'config', 'core.fscache', cache)
    const trees = new Worktrees({ git: s.git, whereIs, usedBy, windows: true })
    const existing = await trees.create(s.repo, 'existing')
    const work = trees.folderOf(existing)
    const initial = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
    const blob = s.raw(s.repo, 'rev-parse', 'HEAD:a.txt').trim()
    // Only the middle component has legacy bytes. The leading directory and the leaf are ordinary UTF-8.
    const entry = Buffer.concat([Buffer.from('100644 ' + blob + '\tdocs/'), Buffer.from([0xb9, 0xfd]), Buffer.from('/readme.txt\0')])
    const stage = (folder: string) => feed(s, folder, entry, 'update-index', '-z', '--add', '--index-info')

    stage(work)
    const staged = s.raw(work, 'write-tree')
    await assert.rejects(trees.commit(existing, 'save'), /not (?:in )?UTF-8/)
    assert.equal(s.raw(work, 'write-tree'), staged)
    assert.equal(s.raw(work, 'rev-parse', 'HEAD').trim(), initial)
    s.raw(work, 'read-tree', initial)

    stage(s.repo)
    s.raw(s.repo, 'commit', '-qm', 'older directory name')
    // Restore only the main index. The legacy directory now exists solely in the commit that would be checked out.
    s.raw(s.repo, 'read-tree', initial)
    const index = s.raw(s.repo, 'write-tree')
    const branches = appBranches(s)
    await assert.rejects(trees.create(s.repo, 'new'), /not (?:in )?UTF-8/)
    assert.equal(appBranches(s), branches)
    assert.equal(s.raw(s.repo, 'write-tree'), index)
  })
}
