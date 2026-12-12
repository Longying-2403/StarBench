// The list of models of a service that speaks Anthropic's format comes in pages, and only the
// service says whether there is another. A gateway that always says so must not keep the app
// asking: the list is held to a number of pages and of models and to a time, a next page named
// twice ends it, and it can be given up on (providers/anthropic.ts, `listModels`).
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { MAX_MODEL_PAGES, MAX_MODELS } from '../src/main/providers/anthropic.ts'
import { adapterFor } from '../src/main/providers/index.ts'
import type { Connection } from '../src/main/providers/index.ts'
import { InterfaceError } from '../src/main/interface-language.ts'
import { problemOf, problemText } from '../src/main/service-problem.ts'
import { tryProvider } from '../src/main/try-provider.ts'

interface Page {
  ids: string[]
  /** The id the next page is to begin after; left out, the last of `ids` is said. */
  last?: string
  more: boolean
  /** How long the page takes to come, in milliseconds. */
  after?: number
  retired?: string[]
}

/** Runs a service whose list of models is what `pageFor` says, page by page, for as long as `use` takes. */
async function withList(pageFor: (afterId: string | null, nth: number) => Page, use: (connection: Connection, asked: (string | null)[]) => Promise<void>): Promise<void> {
  const asked: (string | null)[] = []
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '', 'http://service.invalid')
    if (url.pathname !== '/v1/models') return void res.writeHead(404).end()
    const afterId = url.searchParams.get('after_id')
    asked.push(afterId)
    const page = pageFor(afterId, asked.length)
    const body = JSON.stringify({
      data: page.ids.map((id) => ({ type: 'model', id, display_name: `Model ${id}`, created_at: '2026-01-01T00:00:00Z', ...(page.retired?.includes(id) ? { lifecycle: 'retired' } : {}) })),
      has_more: page.more,
      first_id: page.ids[0] ?? null,
      last_id: page.last ?? page.ids.at(-1) ?? null
    })
    const answer = (): void => void res.writeHead(200, { 'content-type': 'application/json' }).end(body)
    if (!page.after) return answer()
    const timer = setTimeout(() => (timers.delete(timer), answer()), page.after)
    timers.add(timer)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  const connection: Connection = { provider: 'fake', kind: 'anthropic', apiKey: 'typed-key', baseURL: `http://127.0.0.1:${port}`, model: 'm1', reasoningEffort: 'default' }
  try {
    await use(connection, asked)
  } finally {
    for (const timer of timers) clearTimeout(timer)
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  }
}

/** What the person is told of a list that failed, in the words of the app. */
const told = async (listing: Promise<unknown>): Promise<string> => {
  const err = await listing.then(
    () => assert.fail('the list was taken'),
    (thrown: unknown) => thrown
  )
  assert.ok(err instanceof InterfaceError, `an error of the app's own, not ${String(err)}`)
  return err.describe()
}

const anthropic = adapterFor('anthropic')

test('a list in several pages is taken whole, in the order of the service, without the retired models', async () => {
  const pages: Record<string, Page> = {
    start: { ids: ['m1', 'm2'], more: true },
    m2: { ids: ['m3', 'old'], more: true, retired: ['old'] },
    old: { ids: ['m4'], more: false }
  }
  await withList(
    (afterId) => pages[afterId ?? 'start'],
    async (connection, asked) => {
      const models = await anthropic.listModels(connection)
      assert.deepEqual(models, ['m1', 'm2', 'm3', 'm4'].map((id) => ({ id, name: `Model ${id}` })))
      assert.deepEqual(asked, [null, 'm2', 'old'], 'each page begins after the last model of the one before')
    }
  )
})

test('a list in one page is asked for once', async () => {
  await withList(
    () => ({ ids: ['m1'], more: false }),
    async (connection, asked) => {
      assert.equal((await anthropic.listModels(connection)).length, 1)
      assert.equal(asked.length, 1)
    }
  )
  // Said to go on, with nothing in the page: there is no model to begin the next page after.
  await withList(
    () => ({ ids: [], more: true }),
    async (connection, asked) => {
      assert.deepEqual(await anthropic.listModels(connection), [])
      assert.equal(asked.length, 1)
    }
  )
})

test('a service that names the same next page again is asked no further', async () => {
  await withList(
    () => ({ ids: ['m1', 'm2'], more: true }),
    async (connection, asked) => {
      assert.equal(await told(anthropic.listModels(connection)), '这个服务的模型列表没有尽头：它两次指向同一个下一页。')
      assert.deepEqual(asked, [null, 'm2'], 'the page it named twice was asked for once')
    }
  )
})

test('a list that always has another page ends at the number of pages it is held to', async () => {
  await withList(
    (_afterId, nth) => ({ ids: [`m${nth}`], more: true }),
    async (connection, asked) => {
      assert.equal(await told(anthropic.listModels(connection)), `这个服务的模型列表超过 ${MAX_MODEL_PAGES} 页。`)
      assert.equal(asked.length, MAX_MODEL_PAGES)
    }
  )
})

test('a list of more models than it is held to is not used', async () => {
  const perPage = 1000
  await withList(
    (_afterId, nth) => ({ ids: Array.from({ length: perPage }, (_, i) => `m${nth}-${i}`), more: true }),
    async (connection, asked) => {
      assert.equal(await told(anthropic.listModels(connection)), `这个服务列出的模型超过 ${MAX_MODELS} 个。`)
      assert.equal(asked.length, MAX_MODELS / perPage + 1, 'asked until the number was passed, and not once more')
    }
  )
})

test('the whole list has its time, however promptly each page comes', async () => {
  // Each page comes well within the time of a page, and there is always another.
  await withList(
    (_afterId, nth) => ({ ids: [`m${nth}`], more: true, after: 300 }),
    async (connection, asked) => {
      const began = Date.now()
      // Said as the time of the list, whether that was found over before a page or cut a page short.
      assert.equal(await told(anthropic.listModels(connection, { timeoutMs: 1000 })), '这个服务在 1 秒内没有列完它的模型。')
      assert.ok(asked.length >= 2 && asked.length < MAX_MODEL_PAGES, `${asked.length} pages were asked for`)
      assert.ok(Date.now() - began < 10_000)
      const then = asked.length
      await new Promise((resolve) => setTimeout(resolve, 400))
      assert.equal(asked.length, then, 'and nothing is asked afterwards')
    }
  )
})

test('given up on, the list is asked for no further', async () => {
  const stop = new AbortController()
  await withList(
    (_afterId, nth) => ({ ids: [`m${nth}`], more: true, after: nth === 3 ? 60_000 : 0 }),
    async (connection, asked) => {
      const listing = anthropic.listModels(connection, { signal: stop.signal })
      // Until the third page is being waited for.
      while (asked.length < 3) await new Promise((resolve) => setTimeout(resolve, 10))
      stop.abort()
      await assert.rejects(listing)
      await new Promise((resolve) => setTimeout(resolve, 200))
      assert.equal(asked.length, 3, 'no fourth page')
    }
  )
})

test('the test of a form ends its look at the list when the form is left', async () => {
  const stop = new AbortController()
  await withList(
    () => ({ ids: ['m1'], more: false, after: 60_000 }),
    async (connection, asked) => {
      const trying = tryProvider(connection, 'list', { signal: stop.signal })
      while (asked.length < 1) await new Promise((resolve) => setTimeout(resolve, 10))
      const began = Date.now()
      stop.abort()
      assert.deepEqual(await trying, { problem: { reason: '测试中断了' } })
      assert.ok(Date.now() - began < 5000, 'without waiting for the page')
    }
  )
})

test('the person is told why a list without an end was not taken', async () => {
  await withList(
    () => ({ ids: ['m1'], more: true }),
    async (connection) => {
      const err = await anthropic.listModels(connection).catch((thrown: unknown) => thrown)
      assert.equal(problemText(problemOf(err, connection, 'list')), '请求没有成功\n这个服务的模型列表没有尽头：它两次指向同一个下一页。')
      assert.deepEqual(await tryProvider(connection, 'list'), { problem: { reason: '请求没有成功', said: '这个服务的模型列表没有尽头：它两次指向同一个下一页。' } })
    }
  )
})
