// A file the person put with a message of theirs, pressed in the conversation: which places count as
// such a file, and what is done with one (workspace-files.ts, the 'attachments:open' handler in index.ts).
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { attachedIn, openAttached } from '../src/main/workspace-files.ts'

/** A shell that only notes what it was asked to do. */
function noted() {
  const done: string[] = []
  return {
    done,
    shell: {
      openPath: async (full: string) => {
        done.push(`open ${full}`)
        return ''
      },
      showItemInFolder: (full: string) => {
        done.push(`show ${full}`)
      }
    }
  }
}

test('only a place the person put a file from, with a message of theirs, counts as attached', () => {
  const messages = [
    {
      role: 'user',
      content: 'look',
      attachments: [
        { kind: 'file', name: 'a.docx', size: 1, path: 'C:\\x\\a.docx' },
        { kind: 'pdf', name: 'b.pdf', type: 'application/pdf', data: '', size: 1, path: 'C:\\x\\b.pdf' },
        { kind: 'image', name: 'c.png', type: 'image/png', data: '' },
        { kind: 'text', name: 'd.txt', text: 'C:\\x\\d.txt' }
      ]
    },
    { role: 'assistant', content: 'C:\\x\\e.txt' },
    { role: 'tool', content: '', attachments: [{ kind: 'file', name: 'f.txt', size: 1, path: 'C:\\x\\f.txt' }] }
  ]
  assert.equal(attachedIn(messages, 'C:\\x\\a.docx'), true)
  assert.equal(attachedIn(messages, 'C:\\x\\b.pdf'), true)
  // Not one the person attached: what the words of a message or a file name, what is not theirs, nothing, another spelling.
  for (const place of ['C:\\x\\d.txt', 'C:\\x\\e.txt', 'C:\\x\\f.txt', '', 'c:\\x\\a.docx', 'C:\\x\\a.docx ']) assert.equal(attachedIn(messages, place), false, place)
  // A file whose place the app never knew is no place to open.
  const unknown = [{ role: 'user', content: '', attachments: [{ kind: 'file', name: 'g', size: 0, path: '' }] }]
  assert.equal(attachedIn(unknown, ''), false)
})

test('a file put with a message is opened where it only shows what is in it, and else pointed out in its folder', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'starbench-attached-'))
  after(() => rm(dir, { recursive: true, force: true }))
  for (const name of ['notes.txt', 'report.PDF', 'photo.png', 'letter.docx', 'sheet.xlsx', 'run.cmd', 'tool.exe', 'page.html', 'link.lnk']) await writeFile(path.join(dir, name), 'x')
  await mkdir(path.join(dir, 'folder.txt'))
  // What is opened is where the file is as the system writes it: the temporary folder may be named by a short name.
  const real = await realpath(dir)
  const cases: [string, 'opened' | 'revealed'][] = [
    ['notes.txt', 'opened'],
    ['report.PDF', 'opened'],
    ['photo.png', 'opened'],
    ['letter.docx', 'revealed'],
    ['sheet.xlsx', 'revealed'],
    ['run.cmd', 'revealed'],
    ['tool.exe', 'revealed'],
    ['page.html', 'revealed'],
    ['link.lnk', 'revealed']
  ]
  for (const [name, how] of cases) {
    const { shell, done } = noted()
    assert.deepEqual(await openAttached(shell, path.join(dir, name)), { ok: true, how }, name)
    assert.deepEqual(done, [`${how === 'opened' ? 'open' : 'show'} ${path.join(real, name)}`], name)
  }
  // Gone since, a folder by now, a path that says nothing of where it is: nothing is done.
  for (const place of [path.join(dir, 'gone.txt'), path.join(dir, 'folder.txt'), 'notes.txt', '']) {
    const { shell, done } = noted()
    assert.deepEqual(await openAttached(shell, place), { ok: false, reason: 'missing' }, place)
    assert.deepEqual(done, [], place)
  }
})

test('a file on another computer is not gone to', { skip: process.platform !== 'win32' }, async () => {
  for (const place of ['\\\\server\\share\\notes.txt', '//server/share/notes.txt', '\\\\?\\UNC\\server\\share\\notes.txt', '\\\\.\\C:\\notes.txt']) {
    const { shell, done } = noted()
    assert.deepEqual(await openAttached(shell, place), { ok: false, reason: 'remote' }, place)
    assert.deepEqual(done, [], place)
  }
})

test('the main process opens only a file of the conversation that was put with a message of the person', async () => {
  const main = (await readFile('src/main/index.ts', 'utf8')).replace(/\r\n/g, '\n')
  assert.match(
    main,
    /ipcMain\.handle\('attachments:open', async \(_e, id: unknown, file: unknown\): Promise<OpenOutcome> => \{\n\s*const place = typeof file === 'string' \? file : ''\n\s*const session = typeof id === 'string' && id !== '' \? await store\.loadSession\(id\)\.catch\(\(\) => null\) : null\n\s*if \(!session \|\| !attachedIn\(session\.messages, place\)\) return \{ ok: false, reason: 'missing' \}\n\s*return openAttached\(shell, place\)\n\s*\}\)/
  )
  // In the page: a picture or a text file is what the message kept, and is shown by the page itself; any other goes to that handler with the conversation.
  const app = (await readFile('src/renderer/src/App.tsx', 'utf8')).replace(/\r\n/g, '\n')
  assert.match(app, /<AttachmentRow files=\{item\.attachments\} sent onOpen=\{onOpenFile\} \/>/)
  assert.match(app, /if \(file\.kind === 'image' \|\| file\.kind === 'text'\) return setViewing\(file\)/)
  assert.match(app, /api\.openAttachment\(sessionId, file\.path\)/)
})
