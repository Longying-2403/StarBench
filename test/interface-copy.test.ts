import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import type { ViteDevServer } from 'vite'
import { MAX_ATTACHMENTS } from '../src/shared/attachments.ts'
import { UI_LANGUAGES } from '../src/shared/ui-language.ts'
import {
  NOT_SAVED, SESSION_HELD, UNSENT, notRead, notSaved, noteHeldText, reasonAfter, sessionHeldText, unreadNotice
} from '../src/shared/own-files.ts'
import { LOCAL_UNREACHED, isLocalUnreachable, serviceDisplayText } from '../src/shared/types.ts'
import { selectUiLanguage, ui, uiCopy, uiSimplified, uiTemplate } from '../src/shared/ui-text.ts'
import type { UiKey } from '../src/shared/ui-text.ts'
import { whenText } from '../src/shared/when.ts'
import {
  GIT_MISSING, LEFT_COUNTED, LINKED_FOLDER, MODULES_HELD, leftFiles, leftNotice,
  missedText, notAllowedText, uncheckedText, uncheckedWords, unseenText
} from '../src/shared/worktree.ts'
import { ToastStore } from '../src/shared/toasts.ts'
import { itemsFromSession, itemsReducer } from '../src/renderer/src/items.ts'
import { SETTINGS_TEXT } from '../src/renderer/src/settings-text.ts'
import { tempFolder } from './temp-folders.ts'

test('every interface language has exactly the same keys, nonempty values and interpolation slots', () => {
  const keys = [...uiCopy['zh-CN'].keys()].sort()
  assert.equal(uiTemplate('以后新增的界面文字' as UiKey), '以后新增的界面文字')
  const slots = (text: string) => [...text.matchAll(/\{(\d+)\}/g)].map((match) => match[1]).sort()
  for (const { id } of UI_LANGUAGES) {
    assert.deepEqual([...uiCopy[id].keys()].sort(), keys)
    for (const [key, text] of uiCopy[id]) {
      assert.ok(text.trim(), id + ' ' + key)
      assert.deepEqual(slots(text), slots(key), id + ' ' + key)
      if (id === 'zh-CN') assert.equal(text, key)
    }
    const copy = SETTINGS_TEXT[id]
    assert.deepEqual(Object.keys(copy).sort(), Object.keys(SETTINGS_TEXT['zh-CN']).sort())
    assert.deepEqual(Object.keys(copy.tabs).sort(), Object.keys(SETTINGS_TEXT['zh-CN'].tabs).sort())
    assert.ok([...Object.values(copy.tabs), copy.title, copy.back, copy.sections, copy.language, copy.translationNote].every((word) => word.trim()))
  }
})

test('an open transcript, notice and relative date follow language changes without rewriting stored messages', (t) => {
  t.after(() => selectUiLanguage('zh-CN'))
  const original = '删除 · {1} · $&'
  const log = itemsFromSession({
    messages: [{ role: 'user', content: original, memoryContextStart: { reason: 'local', model: original } }],
    failures: [{ turn: 1, at: 123, message: original }]
  })
  const [user, boundary, failure] = log
  assert.ok(user.kind === 'user' && boundary.kind === 'notice' && failure.kind === 'error')
  const [notice] = itemsReducer([], { type: 'event', event: { type: 'notice', code: 'tools-as-text', detail: original, message: 'fallback' } })
  assert.ok(notice.kind === 'notice')
  const toasts = new ToastStore()
  toasts.add(() => ({ title: ui('保存'), text: original, sticky: true }))
  const [toast] = toasts.snapshot()
  selectUiLanguage('en')
  assert.equal(whenText(0, 60000), '1 minute ago')
  assert.equal(whenText(0, 180000), '3 minutes ago')
  assert.match(boundary.text, /cannot be sent to cloud models/)
  assert.ok(boundary.text.includes(original))
  assert.ok(notice.text.endsWith('(service response: ' + original + ')'))
  assert.equal(toast.words?.().title, 'Save')
  selectUiLanguage('zh-Hant')
  assert.equal(whenText(0, 180000), '3 分鐘前')
  assert.match(boundary.text, /記憶/)
  assert.ok(notice.text.includes(original))
  assert.equal(toast.words?.().title, '儲存')
  assert.equal(toast.words?.().text, original)
  assert.equal(user.text, original)
  assert.equal(failure.message, original)
})

test('English sentences and colon labels leave a space before the next fragment', async (t) => {
  selectUiLanguage('en')
  t.after(() => selectUiLanguage('zh-CN'))
  const check = (text: string) => assert.doesNotMatch(text, /[\w”)]\.[A-Za-z]|:[A-Za-z]| {2,}| \.(?: |$)|”“|\w“| +(?:\n|$)/, text)
  const labels = [
    '原来：', '改成：', '网络图片加载失败：', '只加载 https 地址的图片：',
    '图片超过 20 MB，这里不预览：', '这种文件无法在这里预览：', '上一次的运行还没有完全停下来：', '还没有完全停下来：'
  ] as const
  for (const label of labels) {
    const text = ui(label) + 'Example'
    check(text)
    assert.match(text, /: Example$/)
  }
  assert.equal(ui('{0}：{1}', 'Missing image', 'Example'), 'Missing image: Example')

  const marked = ui('这些文件里还留着冲突标记：{0}。', 'first')
  const undecided = ui('这些文件有冲突，但没有标记可改（二进制文件，或者有一边把它删了），还没有选定保留哪一边：{0}。', 'second')
  for (const first of ['', marked]) {
    for (const second of ['', undecided]) check(ui('{0}{1}让模型解决并提交之后再合并。', first, second))
  }

  for (const why of ['missing', 'moved', 'no-repo'] as const) {
    check(uncheckedText({ kind: 'unchecked', why, repo: 'Repo' }, 'Review'))
  }
  const known = { name: 'A', by: { id: 'a', title: 'Alpha' } }
  const older = { name: 'B', by: { id: 'b', title: 'Beta', folderOnly: true as const } }
  for (const left of [[known], [older], [known, older]]) check(leftNotice(left).text)

  const modules = ui(MODULES_HELD)
  for (const unseen of [undefined, 2]) {
    for (const missed of [undefined, { files: 1, first: 'example' }]) {
      const skipped = unseenText(unseen)
      const missing = missedText(missed)
      const work = ui('里有还没合并的改动：{0} 个文件，{1} 个提交。{2}{3}', 3, 1, skipped, missing)
      for (const prefix of ['', ui('里面还有') + modules]) {
        check(ui('worktree「{0}」{1}{2}删除会话会把它们一并丢弃，{3}不能恢复。', 'Review', work, prefix, ''))
      }
      for (const extra of ['', ui('里面还有{0}', modules)]) {
        check(ui('这个会话的 worktree「{0}」里有还没合并的改动（{1} 个文件，{2} 个提交）。{3}{4}{5}先合并，或者从这个会话自己的菜单里删除它：那里会问你要不要丢弃这些改动。', 'Review', 3, 1, skipped, missing, extra))
      }
    }
  }
  check(ui('这个会话的 worktree「{0}」里有{1}从这个会话自己的菜单里删除它：那里会问你要不要连同这些内容一起删除。', 'Review', modules))

  await t.test('optional memory explanations, send results, and permission labels', () => {
    for (const whose of ['', ui('这条是你在记忆页写的。'), ui('这条你在记忆页改过。')]) {
      for (const scope of ['', ui('（全局的会带进所有工作区）')]) {
        const edited = ui('改了以后，从下一个对话起{0}都按新的内容。', scope)
        for (const then of [edited, ui('删除后，从下一轮起不再发给模型。')]) {
          check(whose + then)
          assert.match(whose + then, /^(?:(?:You wrote|You edited).*?page\. )?(?:The revised content|Once deleted)/)
        }
        assert.equal(edited, 'The revised content applies starting with the next conversation' +
          (scope ? ' (global memories are included in every workspace)' : '') + '.')
      }
    }
    for (const why of [
      ui('那个对话的工作文件夹还没有得到你的信任。'),
      ui('文件夹已经信任了，但你已经切换到别的对话，正在使用的模型可能不同，所以没有自动发送。'),
      ui('工作文件夹现在不是 git 仓库的主文件夹，建不了 worktree。'),
      ui('要先允许在那个仓库里运行 git，才能建 worktree。'),
      'System error: {0} $&.'
    ]) {
      assert.equal(ui('{0}你写的内容放回输入框了。', why), why + ' Your text is back in the message box.')
    }
    assert.equal(ui('你写的内容放回输入框了。'), 'Your text is back in the message box.')
    for (const prompt of [
      ui('模型只会看到你写的内容，后面附上应用补充的几行环境信息（工作文件夹、系统、日期）和 Skill 清单。内置提示里的工作守则、模型名和“用你的语言思考”的要求都不再发送。'),
      ui('不勾选时，你写的内容加在内置提示后面，两者模型都会看到。')
    ]) {
      assert.equal(ui('{0}从下一条消息开始生效。', prompt), prompt + ' Applies from the next message.')
    }
    assert.equal(ui('{0}之后就可以使用 worktree。', ui(GIT_MISSING)), ui(GIT_MISSING) + ' You can then use a worktree.')
    for (const gone of [
      ui('这个会话的 worktree 文件夹已经不在了（被删掉或移走了），里面还没提交的改动也跟着一起不在了。已经提交的内容还在它的 git 分支上。'),
      ui('这个会话的 worktree 文件夹还在，里面的文件也都在，但 git 写在里面的 .git 文件不见了（或者指向的不是这个仓库），git 不再把它当作 worktree，所以不能再提交或合并。')
    ]) {
      assert.ok(ui('{0}删除这个会话时，如果还留着文件或没合并的提交，会先问你。', gone).startsWith(gone + ' If '))
    }
    assert.equal(ui('网络图片“{0}”，点击加载', 'Cat {0} $&'), 'Online image “Cat {0} $&”. Click to load')
    assert.equal(ui('网络图片，点击加载'), 'Online image. Click to load')
    assert.equal(ui('允许{0}？', 'Write file'), 'Allow “Write file”?')
    assert.equal(ui('允许调用工具 {0}？', 'my_tool'), 'Allow the tool “my_tool”?')
    assert.equal(ui('内容（一句话，尽量短）{0}', ' ') + 'Example', 'Content (one short sentence) Example')
    const how = ui('git pull、切换分支都可能把文件夹换成链接，或者改掉原来的链接，而且不会提示。')
    const trust = ui('你以前信任过它，但那时还没有记下它的实际位置。现在去那里要经过链接，分不清是你早就建好的，还是后来才有的：{0}', how)
    check(trust)
    assert.match(trust, /later: Running git pull/)
    const choose = ui('这一步没有做：{0} 在文件夹 {1} 里，而这个文件夹其实是链接。{2}再选一次。', 'first', 'second', ui(LINKED_FOLDER))
    check(choose)
    assert.match(choose, /same files\. Choose again\.$/)
  })

  await t.test('worktree names, named and unnamed conversations, and workspace deletion', () => {
    const repo = { kind: 'unchecked', why: 'missing', repo: 'Repo' } as const
    const names = ['A {1}', 'B $&', 'C', 'D', 'E', 'F']
    const one = uncheckedWords(repo, [names[0]])
    assert.ok(one.text.startsWith('This conversation uses worktree “A {1}”,'))
    assert.match(one.text, /unmerged changes in the worktree\.$/)
    for (const count of [1, 2, 6]) {
      const selected = names.slice(0, count)
      const listed = selected.slice(0, 5).map(name => '“' + name + '”').join(', ') + (count > 5 ? ' and others' : '')
      const group = uncheckedWords(repo, selected, count)
      assert.ok(group.text.includes(listed))
      assert.ok(group.text.startsWith(count === 1 ? 'This workspace has 1 conversation using worktree ' : 'This workspace has ' + count + ' conversations using worktrees ('))
      assert.ok(group.text.includes(count === 1 ? 'unmerged changes in the worktree' : 'unmerged changes in these worktrees'))
      check(group.text)
      assert.ok(group.note.includes('every conversation it lists (' + count + ' in total)'))
      const left = leftNotice(selected.map(name => ({ name, by: { id: 'id', title: 'Alpha', folderOnly: true } })))
      assert.equal(left.title, 'Worktrees kept: ' + listed)
      assert.ok(left.text.startsWith('StarBench deleted only conversation records because '))
      assert.match(left.text, /\. The record for conversation “Alpha” does not identify/)
      check(left.text)
    }
    assert.match(leftNotice([{ name: 'A', by: { id: 'id', title: '', folderOnly: true } }]).text,
      /\. The record for a conversation being created does not identify/)
    for (const [title, who] of [[undefined, 'this conversation'], ['Alpha', 'conversation “Alpha”']] as const) {
      assert.ok(notAllowedText('A', title).startsWith('Worktree “A” is used by ' + who + '.'))
    }
  })

  await t.test('counts that can be one, including independent file and commit counts', () => {
    for (const n of [1, 2]) {
      const counts = [
        ui('以上 {0} 条消息已压缩为摘要', n), ui('已清理 {0} 个较早的工具结果', n), ui('摘要后面还附有你说过的 {0} 条原话', n), ui('读过、改过的 {0} 个文件的清单', n),
        ui('确认删除 {0} 个对话？', n), ui('列表里少了 {0} 个对话', n), ui('常见长度的记忆约 {0} 条；每条都写满 {1} 字时约 {2} 条。上下文小于 {3} 的模型按上下文的 {4}% 算。', n, 150, n, '8K', 5),
        ui('{0}，{1} 会带上 {2} 条记忆，约 {3} / {4} token{5}{6}。', 'New chat', 'Example', n, '10', '500', ui('；另有 {0} 条放不下，模型用 recall 仍查得到', n), ''),
        ui('{0}清单上限 {1} token，约 {2} 条', '', '500', n), ui('已经登录了 {0} 个账号，它们不受影响。这里可以登录另一个账号，也可以登录同一个账号的另一个工作空间（比如个人套餐和 Team），在 OpenAI 的登录页面上选。', n), ui('{0} 个新模型', n),
        ui('{0} 次', n), ui('其中 {0} 次服务没有报告用量，没有算进 token 数。', String(n)), ui('，它的 git 分支上还有 {0} 个还没合并的提交', n),
        ui('有一次合并还没完成（{0} 个文件冲突）', n), ui('… 还有 {0} 个文件', n), ui('；它的 git 分支上还有 {0} 个还没合并的提交', n), unseenText(n),
        ui('等了 {0} 秒，还没有回答', n), leftFiles(n)
      ]
      for (const text of counts) {
        check(text)
        assert.ok(text.includes(String(n)), text)
        assert.doesNotMatch(text, /\b1 (?:[a-z-]+ )?(?:files|commits|messages|results|conversations|memories|models|requests|accounts|seconds|times)\b|Another 1 do not/, text)
      }
      assert.equal(leftFiles(n), n === 1 ? '1 file' : '2 files')
      for (const commits of [0, 1, 2]) {
        const pair = '(files: ' + n + ', commits: ' + commits + ')'
        assert.ok(ui('里有还没合并的改动：{0} 个文件，{1} 个提交。{2}{3}', n, commits, '', '').includes(pair))
        assert.ok(ui('这个会话的 worktree「{0}」里有还没合并的改动（{1} 个文件，{2} 个提交）。{3}{4}{5}先合并，或者从这个会话自己的菜单里删除它：那里会问你要不要丢弃这些改动。', 'A', n, commits, '', '', '').includes(pair))
      }
    }
    // The attachment limit and the upper bound on counted files are fixed. One day ago has its own wording.
    assert.equal(ui('一条消息最多带 {0} 个文件', MAX_ATTACHMENTS), 'A message can include up to 10 files')
    assert.equal(leftFiles(LEFT_COUNTED), 'at least 1000 files')
    const now = new Date(2025, 5, 12, 12).getTime()
    assert.equal(whenText(now - 60_000, now), '1 minute ago')
    assert.equal(whenText(now - 120_000, now), '2 minutes ago')
    assert.match(whenText(now - 86_400_000, now), /^Yesterday /)
    assert.equal(whenText(now - 2 * 86_400_000, now), '2 days ago')
    assert.equal(ui('{0} 次，最近：{1}', 2, 'now'), '2 occurrences, latest: now')
  })

  await t.test('optional captions and diagnostics keep punctuation beside the right fragment', () => {
    const first = 'The model now sees this summary in place of the messages above.'
    for (const quotes of [0, 1]) {
      for (const files of [0, 1]) {
        const summary = ui('这是模型现在看到的摘要，代替上面的消息。{0}{1}{2}{3}{4}',
          quotes ? ui('摘要后面还附有你说过的 {0} 条原话', quotes) : '',
          quotes && files ? ui('，以及') : '',
          !quotes && files ? ui('摘要后面还附有') : '',
          files ? ui('读过、改过的 {0} 个文件的清单', files) : '',
          quotes || files ? ui('。') : '')
        check(summary)
        if (quotes || files) assert.ok(summary.startsWith(first + ' The summary also includes '))
        else assert.equal(summary, first)
      }
    }
    const raw = 'Service error: {0} $&.'
    for (const source of ['', ui('下面是上次要到的。'), ui('下面是勾过的和手动添加的。')]) {
      const problem = ui('要不到模型列表：{0}。{1}', raw, source)
      check(problem)
      assert.ok(problem.endsWith(' Reason: ' + raw))
    }
    for (const hint of ['', ui('也可能是某个插件引起的。')]) {
      const text = ui('应用还在运行。如果有功能不正常，请重启应用。{0}\n{1}', hint, raw)
      check(text)
      assert.ok(text.endsWith('.\n' + raw))
    }
    for (const hint of ['', ui('标着“设为全局”的先只用在这个工作区，点了才进入所有工作区。')]) check(ui('新写入和改过的从下一个对话起进入清单，删掉的从下一轮起不再发给模型。{0}', hint))
    for (const why of ['', raw]) {
      const suffix = why ? '\n' + why : ''
      assert.ok(notRead('settings', why).endsWith('Its contents are intact.' + suffix))
      check(ui('没能确认这个 worktree 有没有被锁住，所以还什么都没删。可能有别的程序正占用着仓库 .git 文件夹里的文件，稍后再试一次。{0}', suffix))
    }
    for (const message of [notRead('usage'), sessionHeldText(), noteHeldText(), unreadNotice({ unread: ['usage'], sessions: 1 })?.text]) {
      assert.ok(message?.includes('Another program'))
    }
    for (const hint of ['', ui('那里还有一次没完成的合并：git reset 会结束这次合并，但文件里的冲突标记还在，应用也不会再提醒。提交之前，先把这些标记处理掉，之后还要再合并一次。')]) check(ui('这一步没有做：{0} 没有索引，也就是 git 记录那里有哪些文件的地方。这时如果提交，已经提交过、又被 git 忽略的文件会被当成删除。在那个文件夹里打开终端，运行 git reset，就会重新建一个索引，文件本身不会变，然后再试一次。已经暂存的内容要重新暂存。如果你用 git update-index --assume-unchanged 或 --skip-worktree 标记过文件，运行 git reset 之后、提交之前要重新标记，不然它们的改动也会被提交。{1}', 'Folder', hint))
    const linked = ui(LINKED_FOLDER)
    for (const key of [
      '合并要在主文件夹的这些文件夹里删除文件，但它们其实是链接：{0}。{1}再合并。',
      '撤回要在主文件夹的这些文件夹里恢复或删除文件，但它们其实是链接：{0}。{1}再撤回。',
      '没有并入主文件夹的提交。合并要在这些文件夹里新增或删除文件，但它们其实是链接：{0}。{1}再试一次。'
    ] as const) check(ui(key, 'Example', linked))
    const how = ui('git pull、切换分支都可能把文件夹换成链接，或者改掉原来的链接，而且不会提示。')
    for (const key of [
      '你信任它时，去那里要经过链接；现在不经过了，它就在上面这个路径。',
      '你信任它时，去那里不经过链接；现在要经过了，它实际在上面写的位置。',
      '去这个文件夹的路上，链接和你信任它时不一样了。'
    ] as const) check(ui(key) + how)
    for (const cost of [ui('消耗的套餐用量约为 2 倍'), ui('价格约为 2 倍')]) {
      assert.match(ui('Fast Mode 已开启：回答更快，{0}。点击关闭', cost), /\. It (?:uses|costs) /)
    }
    assert.match(ui('模型用 {0} 自带的搜索查网页、读网页，{1}', 'OpenAI', ui('算在 ChatGPT 套餐额度里')), /\. Usage counts /)
    assert.equal(ui('全局 '), 'Global')
    assert.equal(ui('全部 '), 'All')
  })

  await t.test('plugin failure details and usage rates keep their original values inside localized parentheses', () => {
    // These two components used to write the delimiters around a template or JSX expression directly.
    for (const file of ['PluginsPage.tsx', 'UsagePage.tsx']) {
      const source = readFileSync(new URL('../src/renderer/src/' + file, import.meta.url), 'utf8')
      assert.doesNotMatch(source, /\}（\$\{|>（\{|\}）(?:\\n|<\/)/u, file)
    }
    const message = 'Plugin said：{0} $&（original）'
    const where = 'src/位置：{1}.js'
    for (const { id } of UI_LANGUAGES) {
      selectUiLanguage(id)
      const wrap = (value: string) => id === 'en' ? ' (' + value + ')' : '（' + value + '）'
      const last = whenText(120_000, 180_000)
      const examples = [
        { status: ui('在后台出错'), often: last, location: '' },
        { status: ui('没有在运行，却还在出错，重启 StarBench 就会停'), often: ui('{0} 次，最近：{1}', 2, last), location: where }
      ]
      for (const { status, often, location } of examples) {
        const text = ui('{0}（{1}）', status, often) + '\n' + message + (location ? ui('（{0}）', location) : '')
        assert.equal(text, status + wrap(often) + '\n' + message + (location ? wrap(location) : ''))
      }
      for (const rate of ['45%', '<1%', '0%', '—']) {
        assert.equal('123' + ui('（{0}）', rate), '123' + wrap(rate))
      }
    }
    selectUiLanguage('en')
  })

  await t.test('Chinese punctuation, spacing and the Traditional Chinese local-model term', () => {
    const name = 'A {0} $&'
    for (const lang of ['zh-CN', 'zh-Hant'] as const) {
      selectUiLanguage(lang)
      const simplified = lang === 'zh-CN'
      assert.equal(ui('网络图片，点击加载'), simplified ? '网络图片，点击加载' : '網路圖片，點選載入')
      assert.equal(ui('网络图片“{0}”，点击加载', name),
        (simplified ? '网络图片“' : '網路圖片“') + name + (simplified ? '”，点击加载' : '”，點選載入'))
      assert.equal(ui('你写的内容放回输入框了。'), ui('{0}你写的内容放回输入框了。', ''))
      assert.equal(ui(' worktree'), ' worktree')
      assert.equal(leftFiles(1), ui('{0} 个文件', 1))
      assert.equal(ui('全局 '), ui('全局 {0}', ''))
      assert.equal(ui('全部 '), ui('全部 {0}', ''))
      const entry = { kind: 'unchecked', why: 'missing', repo: 'Repo' } as const
      const named = '「' + name + '」'
      assert.ok(uncheckedWords(entry, [name], 1).text.startsWith(ui('这个工作区里有 {0} 个会话在 worktree 里进行（{1}）', 1, named)))
      const left = leftNotice([name, 'B'].map(name => ({ name, by: { id: 'id', title: 'Title' } })))
      assert.equal(left.title, ui('worktree{0}还留着', named + '「B」'))
      assert.ok(ui('可以添加多个模型服务，各用各的 API Key，也可以用 ChatGPT 套餐登录，或者连接本机或局域网里运行的本地模型。用哪个模型，在输入框右下角点模型名切换。').includes('本地模型'))
    }
    selectUiLanguage('en')
  })
})

test('the provider form, the sources of an answer and the compaction mark render in each interface language', async (t) => {
  const cacheDir = await tempFolder('starbench-ui-copy-')
  let server: ViteDevServer | undefined
  t.after(async () => {
    try {
      await server?.close()
    } finally {
    }
  })
  server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    cacheDir,
    configFile: false,
    define: { window: '{ harness: {} }' },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [{
      name: 'test-compaction-mark',
      transform(source, id) {
        // Expose the private component only on this test import.
        if (id.endsWith('/App.tsx?test-compaction-mark')) return source + '\nexport { MarkLine }'
        // An answer is drawn once here, without a page: what it would keep watching is read as it is just then.
        if (/\/(?:ui-nodes\.tsx|trust-count\.ts)$/.test(id)) return source.replaceAll('useSyncExternalStore(', '((_, now) => now())(')
      }
    }]
  })
  const { SettingsPage } = await server.ssrLoadModule('/src/renderer/src/Settings.tsx')
  const { MarkLine } = await server.ssrLoadModule('/src/renderer/src/App.tsx?test-compaction-mark')
  const { AnswerText } = await server.ssrLoadModule('/src/renderer/src/AnswerText.tsx')
  const { CitedList } = await server.ssrLoadModule('/src/renderer/src/Cited.tsx')
  const copy = await server.ssrLoadModule('/src/shared/ui-text.ts')
  const cited = {
    pages: [{ url: 'https://a.example/x?y=1', title: 'A <b>page</b>' }, { url: 'https://b.example/' }, { title: 'Lost' }],
    marks: [{ at: 8, page: 0 }, { at: 8, page: 2 }]
  }
  const sources = {
    'zh-CN': { count: '3 个来源', label: '来源 1：', none: '没有可以打开的网址' },
    'zh-Hant': { count: '3 個來源', label: '來源 1：', none: '沒有可以開啟的網址' },
    en: { count: 'Sources: 3', label: 'Source 1: ', none: 'No address to open' }
  }
  const provider = { id: 'example', name: 'Example', kind: 'openai-responses', baseURL: '', model: '', hasApiKey: false, keyHint: '' }
  const expected = [
    ['openai-responses', 'OpenAI（Responses API）', 'OpenAI (Responses API)'],
    ['anthropic', 'Anthropic（Messages API）', 'Anthropic (Messages API)'],
    ['gemini', 'Gemini（Gemini API）', 'Gemini (Gemini API)']
  ] as const
  const text = {
    'zh-CN': {
      hint: '使用系统凭据加密后保存在本机，不会写入项目文件。没有 API Key？点“返回”，可以改用 ChatGPT 套餐登录。',
      saved: '8.2K → 约 2.8K token'
    },
    'zh-Hant': {
      hint: '使用系統認證資訊加密後儲存在本機，不會寫入專案檔案。沒有 API Key？點「返回」，可以改用 ChatGPT 方案登入。',
      saved: '8.2K → 約 2.8K token'
    },
    en: {
      hint: 'Encrypted with your system credentials and saved on this computer, outside project files. No API key? Select “Back” to sign in with your ChatGPT plan instead.',
      saved: '8.2K → about 2.8K tokens'
    }
  }
  for (const uiLanguage of ['zh-CN', 'en', 'zh-Hant'] as const) {
    copy.selectUiLanguage(uiLanguage)
    const settings = { ready: false, uiLanguage, activeProviderId: provider.id, providers: [provider] }
    const html = renderToStaticMarkup(createElement(SettingsPage, { settings }))
    const options = new Map([...html.matchAll(/<option\b[^>]*\bvalue="([^"]+)"[^>]*>([^<]*)<\/option>/g)]
      .map(([, value, label]) => [value, label] as const))
    for (const [value, chinese, english] of expected) {
      assert.equal(options.get(value), uiLanguage === 'en' ? english : chinese, uiLanguage + ' ' + value)
    }
    const hint = renderToStaticMarkup(createElement('span', { className: 'hint' }, text[uiLanguage].hint))
    assert.ok(html.includes(hint), uiLanguage + ' API key hint')
    for (const [detail, saved] of [[{ rough: true }, text[uiLanguage].saved], [{ window: 10_000 }, '82% → 28%']] as const) {
      const mark = { role: 'compaction', at: 1, before: 8200, after: 2800, cleared: 1, ...detail }
      const line = renderToStaticMarkup(createElement(MarkLine, { mark, workspace: '', faded: false }))
      assert.equal(line.match(/class="compact-saved">([^<]*)<\/span>/)?.[1], saved, uiLanguage)
    }
    // A number of an answer, and the list under it: links that name no address the window could go to by itself.
    const { count, label, none } = sources[uiLanguage]
    const answer = renderToStaticMarkup(createElement(AnswerText, { text: 'It rains. Go.', workspace: '', cited }))
    const title = 'A &lt;b&gt;page&lt;/b&gt;'
    const number = `<a class="cited-number web-link" role="link" tabindex="0" aria-label="${label}${title}" data-tip="${title}\nhttps://a.example/x?y=1">1</a>`
    assert.ok(answer.includes('<p>It rains.<span class="cited-mark">' + String.fromCharCode(0x2060) + number + '</span>'), uiLanguage + ' ' + answer)
    assert.ok(answer.includes(`data-tip="Lost\n${none}">3</span></span> Go.</p>`), uiLanguage + ' ' + answer)
    const list = renderToStaticMarkup(createElement(CitedList, { cited }))
    assert.ok(list.includes(`</svg>${count}<svg`), uiLanguage + ' ' + list)
    assert.deepEqual([...list.matchAll(/<li>([^]*?)<\/li>/g)].map(([, row]) => row.replace(/<[^>]*>/g, '|').replace(/\|+/g, '|')), [`|1|${title}|a.example|`, '|2|b.example|', `|3|Lost|${none}|`])
    assert.ok(!/href/.test(answer + list), uiLanguage)
  }
})

test('main-process interface language does not cross into concurrent model work', async () => {
  const { forInterface, forModel, installInterfaceLanguage, setInterfaceLanguage } = await import('../src/main/interface-language.ts')
  const { problemOf } = await import('../src/main/service-problem.ts')
  const read = () => problemOf({ status: 401 }, { apiKey: 'test', baseURL: 'https://example.invalid' }, 'list').reason
  installInterfaceLanguage()
  setInterfaceLanguage('en')
  const [page, background] = await Promise.all([
    forInterface(async () => {
      await Promise.resolve()
      const original = await forModel(async () => { await Promise.resolve(); return read() })
      assert.match(original, /API Key 无效/)
      return read()
    }),
    Promise.resolve().then(read)
  ])
  assert.match(page, /Invalid API key/)
  assert.match(background, /API Key 无效/)
})

test('page error routing and plugin session errors survive all nine sender and reader language pairs', async () => {
  const { forInterface, installInterfaceLanguage, setInterfaceLanguage, errorForPage } = await import('../src/main/interface-language.ts')
  const { SessionAccessError } = await import('../src/main/session-access-error.ts')
  const { problemOf } = await import('../src/main/service-problem.ts')
  installInterfaceLanguage()
  for (const sender of UI_LANGUAGES) {
    setInterfaceLanguage(sender.id)
    const sent = forInterface(() => {
      const held = new SessionAccessError('held')
      const reason = (errorForPage(held) as Error).message
      const down = problemOf(new Error('fetch failed'), { apiKey: '', baseURL: 'http://127.0.0.1' }, 'list')
      return { held, missing: new SessionAccessError('missing'), invalid: new SessionAccessError('invalid'),
        reason, unsent: UNSENT + reason, save: notSaved('settings'), local: down.reason }
    })
    for (const reader of UI_LANGUAGES) {
      setInterfaceLanguage(reader.id)
      forInterface(() => {
        assert.equal(reasonAfter(sent.unsent, UNSENT), sent.reason)
        assert.ok(reasonAfter(sent.save, NOT_SAVED))
        assert.equal(reasonAfter(sent.unsent, NOT_SAVED), undefined)
        assert.ok(isLocalUnreachable(sent.local))
        assert.equal(serviceDisplayText(sent.local + '\noriginal'), ui(LOCAL_UNREACHED) + '\noriginal')
        assert.equal(sent.held.kind, 'held')
        assert.equal(sent.held.message, SESSION_HELD)
        assert.equal(sent.missing.kind, 'missing')
        assert.equal(sent.missing.message, 'This session no longer exists.')
        assert.equal(sent.invalid.kind, 'invalid')
        assert.equal(sent.invalid.message, 'Invalid session id')
      })
    }
  }
})

test('a Git refusal keeps its English log and tool wording when the permission warning changes language', async () => {
  const { forInterface, installInterfaceLanguage, setInterfaceLanguage } = await import('../src/main/interface-language.ts')
  const { saidOfFolder } = await import('../src/main/git-refusals.ts')
  const path = '原样 {0}'
  installInterfaceLanguage()
  const original = saidOfFolder('commondir', path)
  const warnings = new Set<string>()
  for (const { id } of UI_LANGUAGES) {
    setInterfaceLanguage(id)
    const [log, warning] = forInterface(() => saidOfFolder('commondir', path))
    assert.equal(log, original[0])
    assert.ok(warning.includes(path))
    assert.ok(warning.includes('git status'))
    warnings.add(warning)
  }
  assert.equal(warnings.size, 3)
})

test('简体中文 for a text written in English is for a person only: code, models, logs and files get the original wording', async () => {
  const { InterfaceError, errorForPage, forInterface, forModel, installInterfaceLanguage, setInterfaceLanguage } = await import('../src/main/interface-language.ts')
  const { parseMcpConfig } = await import('../src/main/mcp.ts')
  const { redirectNotice } = await import('../src/main/providers/redirect.ts')
  const han = /\p{Script=Han}/u
  const slots = (text: string) => [...text.matchAll(/\{(\d+)\}/g)].map((match) => match[1]).sort()
  assert.ok(uiSimplified.size >= 22)
  for (const [key, text] of uiSimplified) {
    // A key of the tables whose original is the English wording, with Chinese words that take the same values.
    assert.equal(uiCopy['zh-CN'].get(key), key, key)
    assert.equal(uiCopy.en.get(key), key, key)
    assert.ok(!han.test(key), key)
    assert.ok(han.test(text) && text.trim() === text, key)
    assert.deepEqual(slots(text), slots(key), key)
    // No letters of the other Chinese: each of the two is written in its own.
    assert.notEqual(text, uiCopy['zh-Hant'].get(key), key)
  }

  installInterfaceLanguage()
  const closed = 'Connection closed'
  const untouched = 'No model was named.'
  assert.ok(!uiSimplified.has(untouched))
  for (const { id } of UI_LANGUAGES) {
    setInterfaceLanguage(id)
    // Whatever the person reads the interface in: what nobody asked for through it reads as it was written.
    assert.equal(ui(closed), closed, id)
    assert.equal(forModel(() => ui(closed)), closed, id)
    assert.equal(forInterface(() => forModel(() => ui(closed))), closed, id)
    assert.equal(await forInterface(async () => { await Promise.resolve(); return forModel(async () => { await Promise.resolve(); return ui(closed) }) }), closed, id)
  }
  setInterfaceLanguage('zh-CN')
  assert.equal(forInterface(() => ui(closed)), '连接已关闭')
  assert.equal(forInterface(() => ui(untouched)), untouched, 'one without words of its own reads as before')
  setInterfaceLanguage('zh-Hant')
  assert.equal(forInterface(() => ui(closed)), '連線已關閉')
  setInterfaceLanguage('en')
  assert.equal(forInterface(() => ui(closed)), closed)

  // An error of the app's own: its message, which a log or a tool gets, is the original; the page gets the person's words.
  setInterfaceLanguage('zh-CN')
  const refused = (): unknown => {
    try {
      parseMcpConfig('{"mcpServers":{"a":{}}}')
    } catch (err) {
      return err
    }
    return undefined
  }
  for (const err of [refused(), forInterface(refused)]) {
    assert.ok(err instanceof InterfaceError)
    assert.equal(err.message, 'Server "a" needs either "command" or "url"')
    assert.equal((errorForPage(err) as Error).message, 'Server "a" 需要 "command" 或 "url"，两样只写一样')
  }
  // A service that sends the request on: the same two sides.
  const sent = redirectNotice(307, 'https://elsewhere.example/v1?key=1', 'https://api.example/v1')
  assert.equal(sent.message, 'The service sent the request on to https://elsewhere.example (HTTP 307). StarBench does not follow it there with the API key; if that is the right address, enter it in Settings.')
  assert.equal(sent.page, '服务把请求转到了 https://elsewhere.example（HTTP 307）。StarBench 不会带着 API Key 跟过去；如果那才是正确的地址，请在设置里填写它。')
  assert.match(redirectNotice(302, null, 'https://api.example/v1').page, /^服务把请求转到了别的地方（HTTP 302）。StarBench 不会带着 API Key 跟过去；/)
  setInterfaceLanguage('zh-CN')
})
