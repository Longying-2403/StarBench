// Run with: node --test test/net-dispatcher.test.ts
// G6: the main process sends its requests through undici from npm (7.30.4), set as the global
// dispatcher before anything else, so that a reply which fills its buffer and then closes the
// connection does not throw where nothing catches it. The fault is tried in child processes, which
// are let fail; the test process itself is never put at risk.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { pathToFileURL } from 'node:url'
import { Agent, EnvHttpProxyAgent } from 'undici'
import { fixedDispatcher, usesEnvProxy } from '../src/main/net-dispatcher.ts'

const requireHere = createRequire(import.meta.url)
const read = async (rel: string): Promise<string> => (await readFile(path.resolve(rel), 'utf8')).replace(/\r\n/g, '\n')
const DISPATCHER = pathToFileURL(path.resolve('src/main/net-dispatcher.ts')).href
const UNDICI = pathToFileURL(requireHere.resolve('undici')).href

interface Server {
  url: string
  close: () => Promise<void>
}

/**
 * A server that answers every request with `bytes` bytes and no length (Connection: close), and
 * closes the connection a moment later, once the client has stopped taking the reply in: a reply
 * whose end is the connection's end.
 */
async function closingServer(bytes: number): Promise<Server> {
  const sockets = new Set<net.Socket>()
  const server = net.createServer((socket) => {
    sockets.add(socket)
    socket.on('error', () => {})
    socket.once('data', () => {
      socket.write('HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nConnection: close\r\n\r\n')
      socket.write(Buffer.alloc(bytes, 0x61))
      setTimeout(() => socket.end(), 300)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as net.AddressInfo
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy()
        server.close(() => resolve())
      })
  }
}

interface ChildRun {
  code: number | null
  said: Record<string, unknown>
}

/**
 * Runs a module of code in a child process (of this Node, or of `exec`) with the given environment,
 * and gives back its exit code and what it printed, every JSON line of it in one. It says first which
 * Node and which undici of its own it has; an error nothing catches makes it say that, and exit 99.
 */
async function child(code: string, { exec = process.execPath, env = {} }: { exec?: string; env?: Record<string, string> } = {}): Promise<ChildRun> {
  const prelude = [
    `process.on('uncaughtException', (err) => { console.log(JSON.stringify({ uncaught: String(err && (err.code || err.name)), message: String(err && err.message).slice(0, 200) })); process.exit(99) })`,
    `console.log(JSON.stringify({ node: process.versions.node, undici: process.versions.undici ?? null }))`
  ].join('\n')
  // The proxy of the computer the tests run on is none of theirs: what a test does not set is not set, in any spelling.
  const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(?:http_proxy|https_proxy|no_proxy|all_proxy)$/i.test(name)))
  const kid = spawn(exec, ['--input-type=module', '-e', `${prelude}\n${code}`], {
    env: { ...own, NODE_USE_ENV_PROXY: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let out = ''
  let err = ''
  kid.stdout.on('data', (d: Buffer) => (out += d.toString()))
  kid.stderr.on('data', (d: Buffer) => (err += d.toString()))
  const exit = await new Promise<number | null>((resolve) => kid.on('close', (c) => resolve(c)))
  const said: Record<string, unknown> = {}
  for (const line of out.split('\n')) {
    try {
      const value: unknown = JSON.parse(line)
      if (value !== null && typeof value === 'object') Object.assign(said, value)
    } catch {
      // not a line the child wrote for this test
    }
  }
  if (Object.keys(said).length === 0) Object.assign(said, { unreadable: out.trim().slice(0, 400), stderr: err.trim().slice(0, 400) })
  return { code: exit, said }
}

/** One fetch whose reply is left unread until well after the server has closed the connection, and then read. */
const lateRead = (url: string, setUp: string): string => `
${setUp}
const res = await fetch(${JSON.stringify(url)})
await new Promise((resolve) => setTimeout(resolve, 1200))
let outcome
try {
  outcome = { outcome: 'read', bytes: (await res.arrayBuffer()).byteLength }
} catch (err) {
  outcome = { outcome: 'failed', error: String(err && (err.code || err.name)) }
}
console.log(JSON.stringify(outcome))
`

/** Whether an undici of Node's own is one the advisory names (GHSA-h5rf-4xrf-76mc): of 7.x, from 7.26.0 to before 7.30.4. */
function hasFault(version: unknown): boolean {
  const found = /^7\.(\d+)\.(\d+)$/.exec(String(version))
  if (!found) return false
  const [minor, patch] = [Number(found[1]), Number(found[2])]
  return minor >= 26 && (minor < 30 || (minor === 30 && patch < 4))
}

/**
 * For each size, a child without the module (as the main process was before) and one with it, at the
 * same time. Without it, Node's own fetch is on Node's own undici: where that is one with the known
 * fault the child has to go down, elsewhere what happened is told. (That child imports nothing:
 * importing npm's undici at all sets its Agent where no dispatcher is set yet.) With the module the
 * reply is read in full, or fails as a request; either way the child goes on.
 */
async function bothWays(t: TestContext, sizes: number[], exec?: string): Promise<void> {
  const env: Record<string, string> = exec === undefined ? {} : { ELECTRON_RUN_AS_NODE: '1' }
  await Promise.all(
    sizes.map(async (bytes) => {
      const server = await closingServer(bytes)
      try {
        const [before, after] = await Promise.all([
          child(lateRead(server.url, ''), { exec, env }),
          child(lateRead(server.url, `await import(${JSON.stringify(DISPATCHER)})`), { exec, env })
        ])
        const went = before.said.uncaught ? `the child went down (${String(before.said.uncaught)})` : `no fault (${JSON.stringify(before.said)})`
        t.diagnostic(`${bytes} bytes, Node ${String(before.said.node)} with undici ${String(before.said.undici)} of its own, without the module: ${went}`)
        if (hasFault(before.said.undici)) {
          assert.equal(before.code, 99, JSON.stringify(before.said))
          assert.equal(before.said.uncaught, 'ERR_ASSERTION')
        }
        assert.equal(after.code, 0, JSON.stringify(after.said))
        assert.equal(after.said.uncaught, undefined)
        assert.ok(after.said.outcome === 'read' || after.said.outcome === 'failed', JSON.stringify(after.said))
        if (after.said.outcome === 'read') assert.equal(after.said.bytes, bytes)
      } finally {
        await server.close()
      }
    })
  )
}

test('the main process sets the dispatcher before anything else, from npm\'s undici, and changes nothing of fetch itself', async () => {
  const index = await read('src/main/index.ts')
  const first = index.split('\n').find((line) => line.trim() !== '' && !line.trim().startsWith('//'))
  assert.equal(first, "import './net-dispatcher.ts'")
  assert.equal(index.split("import './net-dispatcher.ts'").length - 1, 1)
  const module = await read('src/main/net-dispatcher.ts')
  assert.match(module, /^import \{ Agent, EnvHttpProxyAgent, setGlobalDispatcher \} from 'undici'$/m)
  // Set at the top level of the module, as it is imported: not in a function that might not run.
  assert.match(module, /^setGlobalDispatcher\(fixedDispatcher\(process\.env\)\)$/m)
  // Only the connection layer: no fetch of undici's own, no interceptors, no change to redirects (in the code; the comments say so).
  const code = module.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n')
  assert.doesNotMatch(code, /\bfetch\b\s*[=(]|interceptors|compose\(|redirect/)
})

test('undici 7.30.4 is a direct dependency, at the version and from the place the lock names', async () => {
  const pkg = JSON.parse(await read('package.json')) as { dependencies: Record<string, string> }
  assert.equal(pkg.dependencies.undici, '^7.30.4')
  const lock = JSON.parse(await read('package-lock.json')) as { packages: Record<string, Record<string, unknown>> }
  assert.equal((lock.packages[''].dependencies as Record<string, string>).undici, '^7.30.4')
  const entry = lock.packages['node_modules/undici']
  assert.equal(entry.version, '7.30.4')
  assert.equal(entry.resolved, 'https://registry.npmjs.org/undici/-/undici-7.30.4.tgz')
  assert.equal(entry.integrity, 'sha512-6Rm9gfqCSduFg96dw2p7LwBtT67I8b+5/qYOY9o9+CPdbfs8sEiNvXs7FTn8d7TW5ykMsk+aWE/jIYhDnmNOWg==')
  assert.equal(entry.optional, undefined, 'a direct dependency is not optional')
  const installed = JSON.parse(await readFile(requireHere.resolve('undici/package.json'), 'utf8')) as { version: string }
  assert.equal(installed.version, '7.30.4')
})

test('the dispatcher keeps to the proxy of the environment where Node is told to, as Node would', async () => {
  assert.equal(usesEnvProxy({}), false)
  assert.equal(usesEnvProxy({ NODE_USE_ENV_PROXY: '0' }), false)
  assert.equal(usesEnvProxy({ NODE_USE_ENV_PROXY: 'true' }), false)
  assert.equal(usesEnvProxy({ NODE_USE_ENV_PROXY: '1' }), true)
  const plain = fixedDispatcher({})
  const proxied = fixedDispatcher({ NODE_USE_ENV_PROXY: '1' })
  try {
    assert.ok(plain instanceof Agent)
    assert.ok(!(plain instanceof EnvHttpProxyAgent))
    assert.ok(proxied instanceof EnvHttpProxyAgent)
  } finally {
    await Promise.all([plain.close(), proxied.close()])
  }
})

test('Node\'s own fetch goes through that dispatcher once it is set', async () => {
  const server = await closingServer(1024)
  try {
    const envs: Record<string, string>[] = [{}, { NODE_USE_ENV_PROXY: '1' }]
    for (const env of envs) {
      const { code, said } = await child(
        `
await import(${JSON.stringify(DISPATCHER)})
const undici = await import(${JSON.stringify(UNDICI)})
const dispatcher = undici.getGlobalDispatcher()
let through = 0
const dispatch = dispatcher.dispatch.bind(dispatcher)
dispatcher.dispatch = (options, handler) => (through++, dispatch(options, handler))
const res = await fetch(${JSON.stringify(server.url)})
const bytes = (await res.arrayBuffer()).byteLength
console.log(JSON.stringify({ through, bytes, kind: dispatcher instanceof undici.EnvHttpProxyAgent ? 'env-proxy' : dispatcher instanceof undici.Agent ? 'agent' : 'other' }))
`,
        { env }
      )
      assert.equal(code, 0, JSON.stringify(said))
      assert.equal(said.bytes, 1024)
      assert.ok(Number(said.through) >= 1, `the request went through npm's dispatcher: ${JSON.stringify(said)}`)
      assert.equal(said.kind, 'NODE_USE_ENV_PROXY' in env ? 'env-proxy' : 'agent')
    }
  } finally {
    await server.close()
  }
})

test('a reply that fills its buffer before it is read and then closes the connection does not bring the process down (G6)', async (t) => {
  await bothWays(t, [16 * 1024, 32 * 1024])
})

test('on the Node of this Electron, the main process would go down without the module and does not with it (G6)', async (t) => {
  let electron = ''
  try {
    electron = String(requireHere('electron'))
  } catch {
    // Where npm ci runs with --ignore-scripts, Electron's own program is not fetched.
  }
  if (electron === '' || !existsSync(electron)) {
    t.skip('Electron is not installed here')
    return
  }
  await bothWays(t, [16 * 1024], electron)
})

test('kept to the proxy of the environment, a request goes through the proxy it names, and one to a host that NO_PROXY names goes straight there', async (t) => {
  let viaProxy = 0
  let direct = 0
  // A request through a proxy comes as a tunnel to the place it is for (CONNECT): counted, and passed on.
  const sockets = new Set<net.Socket>()
  const proxy = http.createServer((req, res) => {
    viaProxy++
    req.resume()
    res.end('from the proxy')
  })
  proxy.on('connect', (req: http.IncomingMessage, client: net.Socket, head: Buffer) => {
    viaProxy++
    sockets.add(client)
    const [host, port] = String(req.url).split(':')
    const upstream = net.connect(Number(port), host, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length > 0) upstream.write(head)
      upstream.pipe(client)
      client.pipe(upstream)
    })
    sockets.add(upstream)
    upstream.on('error', () => client.destroy())
    client.on('error', () => upstream.destroy())
  })
  const target = http.createServer((req, res) => {
    direct++
    req.resume()
    res.end('from the target')
  })
  await Promise.all([proxy, target].map((server) => new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))))
  t.after(async () => {
    for (const socket of sockets) socket.destroy()
    for (const server of [proxy, target]) server.closeAllConnections()
    await Promise.all([proxy, target].map((server) => new Promise((resolve) => server.close(resolve))))
  })
  const port = (server: http.Server): number => (server.address() as AddressInfo).port
  const proxyUrl = `http://127.0.0.1:${port(proxy)}`
  const code = `
await import(${JSON.stringify(DISPATCHER)})
const res = await fetch(${JSON.stringify(`http://127.0.0.1:${port(target)}/x`)})
console.log(JSON.stringify({ body: await res.text() }))
`
  // Through the proxy: it was asked once, and the target answered through it.
  const through = await child(code, { env: { NODE_USE_ENV_PROXY: '1', HTTP_PROXY: proxyUrl } })
  assert.equal(through.code, 0, JSON.stringify(through.said))
  assert.equal(through.said.body, 'from the target')
  assert.deepEqual([viaProxy, direct], [1, 1])
  // A host that NO_PROXY names: straight there, the proxy not asked.
  const straight = await child(code, { env: { NODE_USE_ENV_PROXY: '1', HTTP_PROXY: proxyUrl, NO_PROXY: '127.0.0.1' } })
  assert.equal(straight.code, 0, JSON.stringify(straight.said))
  assert.equal(straight.said.body, 'from the target')
  assert.deepEqual([viaProxy, direct], [1, 2])
  // Not told to keep to it: straight there, whatever the environment names.
  const plain = await child(code, { env: { HTTP_PROXY: proxyUrl } })
  assert.equal(plain.code, 0, JSON.stringify(plain.said))
  assert.equal(plain.said.body, 'from the target')
  assert.deepEqual([viaProxy, direct], [1, 3])
})
