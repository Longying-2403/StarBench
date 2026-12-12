// The clients of the model services are made in one place (src/main/providers/sdk-clients.ts),
// where nothing of the environment of whoever started the app counts: not an address, not a key,
// and not the headers for every request (OPENAI_CUSTOM_HEADERS, ANTHROPIC_CUSTOM_HEADERS). The
// clients put those on after the key of the service, which both send as `Authorization`, so that
// an Authorization among them takes its place. Checked here:
//
//  - what the two packages read of the environment, in the versions in use, is what is listed
//    here, so that a version that reads more, or elsewhere, is looked at before it is used;
//  - nothing else in src makes such a client, or a copy of one;
//  - with every one of those variables set to something of the environment's own, what the app
//    asks of a service has the key and the address of that service and nothing else, nothing is
//    written to the console, and the environment is afterwards as it was.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import { listPlanModels } from '../src/main/models.ts'
import { adapterFor } from '../src/main/providers/index.ts'
import type { Connection } from '../src/main/providers/index.ts'
import { anthropicClient, anthropicOptions, openaiClient, openaiOptions, withoutClientEnv } from '../src/main/providers/sdk-clients.ts'

// ---------------------------------------------------------------------------------------------
// What the packages read
// ---------------------------------------------------------------------------------------------

interface Inventory {
  /** The variables read by name (`readEnv('NAME')`), each with the files that read it. */
  named: Record<string, string[]>
  /** The files with other lines that reach the environment, each with the number of such lines. */
  other: Record<string, number>
}

/**
 * `openai` 7.62.0. Files are named without their ending: each is there as `.js` and as `.mjs`, and
 * the app is run with the one, the tests with the other.
 *
 * `client` is the client the app makes, and it reads all of its variables as it is made. The rest
 * belongs to the clients for other platforms (Azure, Bedrock, Vertex), which the app does not make.
 */
const OPENAI: Inventory = {
  named: {
    AWS_BEARER_TOKEN_BEDROCK: ['bedrock', 'internal/bedrock'],
    AWS_BEDROCK_BASE_URL: ['bedrock', 'internal/bedrock'],
    AWS_DEFAULT_REGION: ['bedrock', 'internal/bedrock'],
    AWS_REGION: ['bedrock', 'internal/bedrock'],
    AZURE_OPENAI_API_KEY: ['azure'],
    GOOGLE_CLOUD_LOCATION: ['providers/vertex'],
    GOOGLE_CLOUD_PROJECT: ['providers/vertex'],
    OPENAI_ADMIN_KEY: ['client'],
    OPENAI_API_KEY: ['client'],
    OPENAI_API_VERSION: ['azure'],
    OPENAI_BASE_URL: ['azure', 'client'],
    OPENAI_CUSTOM_HEADERS: ['client'],
    OPENAI_LOG: ['client'],
    OPENAI_ORG_ID: ['client'],
    OPENAI_PROJECT_ID: ['client'],
    OPENAI_WEBHOOK_SECRET: ['client']
  },
  other: {
    // `process.env['AZURE_OPENAI_ENDPOINT']`, of the client for Azure.
    azure: 1,
    // Not a read: the name of the variable, in the warning about a value of it that is none.
    client: 1,
    // The reader itself, for Node and for Deno.
    'internal/utils/env': 2
  }
}

/**
 * `@anthropic-ai/sdk` 1.12.0.
 *
 * `client` reads its variables as a client is made. So does `internal/tracing`, and only for a
 * client that is given no `openTelemetry` option: the app gives one. `core/credentials` and
 * `lib/credentials` look for the sign-in of a command line tool, in the environment and in the
 * home folder, and only for a client that is given no key: the app gives one. `internal/utils/log`
 * reads ANTHROPIC_LOG for what has no client at hand, which is a part that signs requests for
 * another platform, and a failure of tracing. `lib/environments` and `tools/agent-toolset` are
 * parts the app does not use.
 */
const ANTHROPIC: Inventory = {
  named: {
    ANTHROPIC_API_KEY: ['client'],
    ANTHROPIC_AUTH_TOKEN: ['client'],
    ANTHROPIC_BASE_URL: ['client', 'core/credentials'],
    ANTHROPIC_CONFIG_DIR: ['core/credentials'],
    ANTHROPIC_CUSTOM_HEADERS: ['client'],
    ANTHROPIC_ENVIRONMENT_ID: ['lib/environments/worker'],
    ANTHROPIC_ENVIRONMENT_KEY: ['lib/environments/worker'],
    ANTHROPIC_FEDERATION_RULE_ID: ['core/credentials'],
    ANTHROPIC_IDENTITY_TOKEN: ['core/credentials', 'lib/credentials/credential-chain'],
    ANTHROPIC_IDENTITY_TOKEN_FILE: ['core/credentials', 'lib/credentials/credential-chain'],
    ANTHROPIC_LOG: ['client', 'internal/utils/log'],
    ANTHROPIC_OPEN_TELEMETRY: ['internal/tracing'],
    ANTHROPIC_OPEN_TELEMETRY_PROPAGATION: ['internal/tracing'],
    ANTHROPIC_OPEN_TELEMETRY_TRACES_CONTENT_MODE: ['internal/tracing'],
    ANTHROPIC_OPEN_TELEMETRY_TRACES_MAX_CONTENT_BYTES: ['internal/tracing'],
    ANTHROPIC_ORGANIZATION_ID: ['core/credentials'],
    ANTHROPIC_PROFILE: ['core/credentials'],
    ANTHROPIC_SCOPE: ['core/credentials'],
    ANTHROPIC_SERVICE_ACCOUNT_ID: ['core/credentials'],
    ANTHROPIC_SESSION_ID: ['lib/environments/worker'],
    ANTHROPIC_WEBHOOK_SIGNING_KEY: ['client'],
    ANTHROPIC_WORKSPACE_ID: ['core/credentials'],
    ANTHROPIC_WORK_ID: ['lib/environments/worker'],
    ANTHROPIC_WORK_SECRET: ['lib/environments/worker'],
    // Where the sign-in of a command line tool is kept: looked for only by a client without a key.
    APPDATA: ['core/credentials'],
    HOME: ['core/credentials'],
    PATH: ['tools/agent-toolset/fs-util'],
    USERPROFILE: ['core/credentials'],
    XDG_CONFIG_HOME: ['core/credentials']
  },
  other: {
    // Not a read: the name of the variable, in the warning about a value of it that is none.
    client: 1,
    // The reader itself, for Node and for Deno.
    'internal/utils/env': 2,
    // The same name in the same warning, for what has no client at hand.
    'internal/utils/log': 1,
    'lib/environments/poller': 1,
    'tools/agent-toolset/fs-util': 1
  }
}

const require = createRequire(import.meta.url)
/** The folder of a package, as the app finds it. */
const folderOf = (name: string): string => {
  const folder = path.dirname(require.resolve(name))
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')).name, name)
  return folder
}

function filesIn(folder: string, ending: RegExp, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue
    const full = path.join(folder, entry.name)
    if (entry.isDirectory()) filesIn(full, ending, out)
    else if (ending.test(entry.name)) out.push(full)
  }
  return out
}

/** Whether the line a place of a text is in is a line of a comment. Their comments name variables too, and read nothing. */
function inComment(text: string, at: number): boolean {
  const line = text.slice(text.lastIndexOf('\n', at - 1) + 1, at).trimStart()
  return line.startsWith('*') || line.startsWith('//') || line.startsWith('/*')
}

/** What the files of a package with one ending read of the environment. */
function readsOf(folder: string, ending: '.js' | '.mjs'): Inventory {
  const named = new Map<string, Set<string>>()
  const other = new Map<string, number>()
  for (const file of filesIn(folder, /\.(?:js|mjs|cjs)$/)) {
    // The one `.cjs` is the start of the package for `require`, and goes with the `.js` files.
    if (!(file.endsWith(ending) || (ending === '.js' && file.endsWith('.cjs')))) continue
    const rel = path.relative(folder, file).replaceAll('\\', '/').replace(/\.[a-z]+$/, '')
    const text = fs.readFileSync(file, 'utf8')
    // A read by name, as both builds write it: `readEnv('X')` and `(0, env_1.readEnv)('X')`.
    const rest = text.replace(/readEnv\)?\(\s*(['"`])([^'"`]*)\1\s*\)/g, (call: string, _quote: string, name: string, at: number) => {
      if (inComment(text, at)) return call
      named.set(name, (named.get(name) ?? new Set()).add(rel))
      return ' '.repeat(call.length)
    })
    // Anything else that reaches the environment: the process's or Deno's, or a read by a name that is not written out.
    for (const found of rest.matchAll(/\b(?:process|Deno)\??\.env\b|readEnv\)?\(/g)) {
      if (!inComment(rest, found.index)) other.set(rel, (other.get(rel) ?? 0) + 1)
    }
  }
  const sorted = <T>(entries: Iterable<[string, T]>): [string, T][] => [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return {
    named: Object.fromEntries(sorted(named).map(([name, files]) => [name, [...files].sort()])),
    other: Object.fromEntries(sorted(other))
  }
}

const PACKAGES = [
  ['openai', OPENAI],
  ['@anthropic-ai/sdk', ANTHROPIC]
] as const

test('what the clients read of the environment is what is listed here', () => {
  for (const [name, listed] of PACKAGES) {
    const folder = folderOf(name)
    for (const ending of ['.js', '.mjs'] as const) {
      assert.deepEqual(
        readsOf(folder, ending),
        listed,
        `${name} (${ending}) reads the environment otherwise than listed. Look at what it reads and when, see that sdk-clients.ts still keeps it from the clients of the app, and bring the list up to date.`
      )
    }
  }
})

/** The variables that are named as the clients of the app name theirs, of both packages. */
const THEIR_NAMES = PACKAGES.flatMap(([, listed]) => Object.keys(listed.named)).filter((name) => /^(?:OPENAI|ANTHROPIC)_/.test(name))

/** The files a client of the app is made of and works with, as far as they read the environment. */
const OF_THE_CLIENT: Record<(typeof PACKAGES)[number][0], string[]> = {
  openai: ['client'],
  '@anthropic-ai/sdk': ['client', 'internal/tracing', 'internal/utils/log']
}

test('every variable of the client the app makes is named as the ones that are taken out', () => {
  // The other names are of other clients, or of the home folder, which a client with a key does not look at.
  for (const [name, listed] of PACKAGES) {
    const theirs = Object.entries(listed.named).filter(([, files]) => files.some((file) => OF_THE_CLIENT[name].includes(file)))
    assert.ok(theirs.length >= 8, `${name}: ${theirs.length}`)
    for (const [variable, files] of theirs) assert.match(variable, /^(?:OPENAI|ANTHROPIC)_/, `${variable}, read by ${files.join(', ')}`)
  }
  assert.ok(THEIR_NAMES.includes('OPENAI_CUSTOM_HEADERS') && THEIR_NAMES.includes('ANTHROPIC_CUSTOM_HEADERS'))
})

// ---------------------------------------------------------------------------------------------
// Who makes clients
// ---------------------------------------------------------------------------------------------

const SRC = fileURLToPath(new URL('../src/', import.meta.url))
const THE_PLACE = 'main/providers/sdk-clients.ts'
const CLIENT_PACKAGES = /^(?:openai|@anthropic-ai\/)/

/** The names a file has for what it imports of the packages of the clients, other than types. */
function importedOf(text: string, where: string): string[] {
  const names: string[] = []
  for (const [, typeOnly, clause, from] of text.matchAll(/^import\s+(type\s+)?([^'";]*?)\s+from\s+['"]([^'"]+)['"]/gm)) {
    if (!CLIENT_PACKAGES.test(from)) continue
    // The whole package and no part of it: its other clients (Azure, Bedrock, Vertex) read other variables.
    assert.ok(from === 'openai' || from === '@anthropic-ai/sdk', `${where} imports ${from}`)
    if (typeOnly) continue
    const rest = clause.replace(/\{([^}]*)\}/, (_all: string, inside: string) => {
      for (const part of inside.split(',').map((piece) => piece.trim()).filter(Boolean)) {
        if (!part.startsWith('type ')) names.push(part.split(/\s+as\s+/).at(-1)!)
      }
      return ''
    })
    for (const part of rest.split(',').map((piece) => piece.trim()).filter(Boolean)) names.push(part.replace(/^\*\s+as\s+/, ''))
  }
  return names
}

test('nothing else in src makes a client of a model service, or a copy of one', () => {
  const files = filesIn(SRC, /\.tsx?$/)
  assert.ok(files.length > 100, 'the files of src were found')
  const importing: string[] = []
  for (const file of files) {
    const rel = path.relative(SRC, file).replaceAll('\\', '/')
    const text = fs.readFileSync(file, 'utf8')
    // Not asked for by another way either, which the look at the imports would not see.
    assert.doesNotMatch(text, /(?:require|import)\s*\(\s*['"`](?:openai|@anthropic-ai\/)/, rel)
    const names = importedOf(text, rel)
    if (names.length) importing.push(rel)
    if (rel === THE_PLACE) continue
    for (const name of names) {
      // `new OpenAI(…)`, and a client by its name in the package: `new OpenAI.OpenAI(…)`.
      assert.doesNotMatch(text, new RegExp(String.raw`\bnew\s+${name}\b(?:\s*\.\s*[\w$]+)*\s*[(<]`), `${rel} makes something of ${name}: clients are made in ${THE_PLACE}`)
    }
    // A copy of a client is a client made again, with the environment as it is then.
    assert.doesNotMatch(text, /\.\s*withOptions\s*\(/, rel)
  }
  assert.deepEqual(importing.sort(), ['main/providers/anthropic.ts', 'main/providers/chat.ts', 'main/providers/responses.ts', THE_PLACE])

  // And there each of the two is made once, with the environment out of the way.
  const place = fs.readFileSync(path.join(SRC, THE_PLACE), 'utf8')
  assert.deepEqual([...place.matchAll(/\bnew\s+(\w+)\s*\(/g)].map(([, made]) => made).sort(), ['Anthropic', 'OpenAI'])
  assert.deepEqual([...place.matchAll(/withoutClientEnv\(\s*\(\)\s*=>\s*new\s+(\w+)\s*\(/g)].map(([, made]) => made).sort(), ['Anthropic', 'OpenAI'])
})

// ---------------------------------------------------------------------------------------------
// What is sent
// ---------------------------------------------------------------------------------------------

const KEY = 'the-key-of-the-service'
const FROM_ENV = /from-env/i

/** What a variable is set to: something of the environment's own, which must show nowhere. */
const hostile = (name: string): string =>
  name.endsWith('_CUSTOM_HEADERS') ? 'Authorization: Bearer from-env\nx-api-key: from-env\nX-Test: from-env'
  : name.endsWith('_LOG') ? 'debug'
  : name.endsWith('_BASE_URL') ? 'https://from-env.invalid/v1'
  : name.endsWith('_CONTENT_MODE') ? 'content'
  : name.endsWith('_FILE') || name.endsWith('_DIR') ? path.join(os.tmpdir(), 'from-env-not-there')
  : `from-env-${name.toLowerCase()}`

/** The environment as it is, by name. */
const envNow = (): [string, string | undefined][] => Object.entries(process.env).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

/** Sets every variable the clients read by a name of theirs, for one test. */
function hostileEnv(t: TestContext, names: readonly string[] = THEIR_NAMES): void {
  const before = names.map((name) => [name, process.env[name]] as const)
  for (const name of names) process.env[name] = hostile(name)
  t.after(() => {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })
}

interface Asked {
  method: string
  url: string
  headers: Headers
}

/** A service that takes no key, in place of the network: every request is refused, and kept. */
function refusing(t: TestContext): Asked[] {
  const asked: Asked[] = []
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const request = new Request(input, init)
    asked.push({ method: request.method, url: request.url, headers: request.headers })
    return new Response(JSON.stringify({ error: { type: 'authentication_error', message: 'This key is not taken.' } }), { status: 401, headers: { 'content-type': 'application/json' } })
  })
  return asked
}

/** Keeps what is written to the console, in place of writing it. */
function quiet(t: TestContext): unknown[][] {
  const written: unknown[][] = []
  for (const level of ['log', 'debug', 'info', 'warn', 'error'] as const) t.mock.method(console, level, (...said: unknown[]) => void written.push([level, ...said]))
  return written
}

const connectionOf = (kind: Connection['kind']): Connection => ({ provider: kind, kind, baseURL: 'https://model.invalid/v1', apiKey: KEY, model: 'a-model', reasoningEffort: 'default' })

/** Everything the app asks of a service of one kind: an answer, its models, and what it knows of one. */
async function askAll(connection: Connection): Promise<void> {
  const adapter = adapterFor(connection.kind)
  const failed = async (asking: Promise<unknown>): Promise<void> => void (await assert.rejects(asking))
  await failed(adapter.complete({ connection, system: '', messages: [{ role: 'user', content: 'hello' }], tools: [], signal: new AbortController().signal, once: true, onText() {}, onReasoning() {} }))
  await failed(adapter.listModels(connection))
  // What is known of a model is asked for where it can be, and a service that does not say is not a failure.
  await adapter.modelInfo(connection).catch(() => null)
}

/** Nothing of the environment is in a request, in its address or in a header. */
function nothingOfEnv(asked: Asked[], connection: Connection): void {
  assert.ok(asked.some(({ method }) => method === 'POST') && asked.some(({ method }) => method === 'GET'), `${connection.kind}: an answer and a list were asked for`)
  for (const { url, headers } of asked) {
    assert.equal(new URL(url).origin, 'https://model.invalid', url)
    assert.doesNotMatch(url, FROM_ENV)
    for (const [name, value] of headers) assert.doesNotMatch(value, FROM_ENV, `${connection.kind}: the header ${name}`)
    // Both clients send the key as `Authorization`, and no key in any other header.
    assert.equal(headers.get('authorization'), `Bearer ${KEY}`, connection.kind)
    for (const name of ['x-api-key', 'x-test', 'openai-organization', 'openai-project', 'traceparent', 'tracestate', 'baggage']) assert.equal(headers.get(name), null, `${connection.kind}: ${name}`)
  }
}

test('the test would see it: a client made elsewhere sends what the environment says in place of the key', async (t) => {
  hostileEnv(t)
  const asked = refusing(t)
  quiet(t)
  await assert.rejects(new OpenAI({ apiKey: KEY, baseURL: 'https://model.invalid/v1', maxRetries: 0 }).models.list())
  assert.equal(asked.at(-1)?.headers.get('authorization'), 'Bearer from-env', 'the header of the environment took the place of the key')
  assert.equal(asked.at(-1)?.headers.get('x-test'), 'from-env')
  assert.equal(asked.at(-1)?.headers.get('openai-organization'), 'from-env-openai_org_id')
  await assert.rejects(new Anthropic({ apiKey: KEY, authToken: null, baseURL: 'https://model.invalid', maxRetries: 0 }).models.list())
  assert.equal(asked.at(-1)?.headers.get('authorization'), 'Bearer from-env', 'and here')
  // A key in another header, which a service may go by, is sent beside it.
  assert.equal(asked.at(-1)?.headers.get('x-api-key'), 'from-env')
  assert.equal(asked.at(-1)?.headers.get('x-test'), 'from-env')
})

for (const kind of ['openai-chat', 'openai-responses', 'anthropic'] as const) {
  test(`a service of the kind ${kind} is asked with its own key and address, whatever the environment says`, async (t) => {
    hostileEnv(t)
    const asked = refusing(t)
    const written = quiet(t)
    const before = envNow()
    const connection = connectionOf(kind)
    await askAll(connection)
    nothingOfEnv(asked, connection)
    assert.deepEqual(written, [], 'nothing was written to the console')
    assert.deepEqual(envNow(), before, 'the environment is as it was')
  })
}

test('the models of a signed-in account are asked for with its token alone', async (t) => {
  hostileEnv(t)
  const asked = refusing(t)
  const written = quiet(t)
  const before = envNow()
  await assert.rejects(listPlanModels({ apiKey: KEY, baseURL: 'https://plan.invalid/v1' }))
  assert.equal(asked.length, 1)
  assert.equal(asked[0].url, 'https://plan.invalid/v1/models')
  assert.equal(asked[0].headers.get('authorization'), `Bearer ${KEY}`)
  for (const [name, value] of asked[0].headers) assert.doesNotMatch(value, FROM_ENV, name)
  assert.equal(asked[0].headers.get('x-test'), null)
  assert.deepEqual(written, [])
  assert.deepEqual(envNow(), before)
})

test('a client is what the app said of it and nothing more', (t) => {
  hostileEnv(t)
  const written = quiet(t)
  const openai = openaiClient({ apiKey: KEY, baseURL: 'https://model.invalid/v1' })
  assert.deepEqual(
    [openai.apiKey, openai.baseURL, openai.organization, openai.project, openai.adminAPIKey, openai.webhookSecret, openai.logLevel],
    [KEY, 'https://model.invalid/v1', null, null, null, null, 'off']
  )
  assert.deepEqual(openai.fetchOptions, { redirect: 'manual' })
  const anthropic = anthropicClient({ apiKey: KEY, baseURL: 'https://model.invalid' })
  assert.deepEqual([anthropic.apiKey, anthropic.authToken, anthropic.baseURL, anthropic.webhookKey, anthropic.logLevel], [KEY, null, 'https://model.invalid', null, 'off'])
  assert.deepEqual(anthropic.fetchOptions, { redirect: 'manual' })
  // Nothing is traced, and no header of a trace is put on a request, whatever the variables for that say.
  assert.equal(anthropic.openTelemetry.traces.enabled, false)
  assert.equal(anthropic.openTelemetry.propagation, false)
  assert.deepEqual(written, [])
})

test('what the packages have an option for is settled by the option alone', async (t) => {
  hostileEnv(t)
  const asked = refusing(t)
  const written = quiet(t)
  // Made here with the options of the app and with the environment in reach. Only the headers, which have no option, come of it.
  const openai = new OpenAI(openaiOptions({ apiKey: KEY, baseURL: 'https://model.invalid/v1', maxRetries: 0 }))
  assert.deepEqual(
    [openai.apiKey, openai.baseURL, openai.organization, openai.project, openai.adminAPIKey, openai.webhookSecret, openai.logLevel],
    [KEY, 'https://model.invalid/v1', null, null, null, null, 'off']
  )
  await assert.rejects(openai.models.list())
  const anthropic = new Anthropic(anthropicOptions({ apiKey: KEY, baseURL: 'https://model.invalid', maxRetries: 0 }))
  assert.deepEqual([anthropic.apiKey, anthropic.authToken, anthropic.baseURL, anthropic.webhookKey, anthropic.logLevel], [KEY, null, 'https://model.invalid', null, 'off'])
  assert.equal(anthropic.openTelemetry.traces.enabled, false)
  assert.equal(anthropic.openTelemetry.propagation, false)
  await assert.rejects(anthropic.models.list())
  assert.equal(asked.length, 2)
  for (const { url, headers } of asked) {
    assert.equal(new URL(url).origin, 'https://model.invalid')
    for (const name of ['openai-organization', 'openai-project', 'traceparent', 'tracestate', 'baggage']) assert.equal(headers.get(name), null, name)
    // The headers of the environment are why its variables are taken out as well.
    assert.equal(headers.get('x-test'), 'from-env')
  }
  assert.deepEqual(written, [], 'nothing is written, with the level of the environment at debug')
})

// ---------------------------------------------------------------------------------------------
// The environment itself
// ---------------------------------------------------------------------------------------------

test('the variables are out of the way only while a client is made, and come back as they were', (t) => {
  hostileEnv(t)
  // Names of the same kind that no version reads yet, an empty value, and names that only look alike.
  hostileEnv(t, ['OPENAI_SOMETHING_NEW', 'ANTHROPIC_SOMETHING_NEW', 'OPENAIX_NOT_THEIRS', 'MY_OPENAI_API_KEY', 'ANTHROPIC'])
  process.env.OPENAI_ORG_ID = ''
  const before = envNow()
  let made = 0
  const client = withoutClientEnv(() => {
    made++
    for (const name of [...THEIR_NAMES, 'OPENAI_SOMETHING_NEW', 'ANTHROPIC_SOMETHING_NEW']) assert.equal(process.env[name], undefined, name)
    assert.deepEqual(Object.keys(process.env).filter((name) => /^(?:openai|anthropic)_/i.test(name)), [])
    // What is not theirs stays, for whatever else looks at it.
    for (const name of ['OPENAIX_NOT_THEIRS', 'MY_OPENAI_API_KEY', 'ANTHROPIC']) assert.equal(process.env[name], hostile(name), name)
    assert.equal(process.env.PATH, before.find(([name]) => name.toUpperCase() === 'PATH')?.[1])
    return new OpenAI({ apiKey: KEY })
  })
  assert.equal(made, 1)
  assert.equal(client.baseURL, 'https://api.openai.com/v1', 'made with nothing of the environment')
  assert.deepEqual(envNow(), before)
  assert.equal(process.env.OPENAI_ORG_ID, '', 'a variable that is set to nothing is still set')
})

test('the variables come back when no client could be made', (t) => {
  hostileEnv(t)
  quiet(t)
  const before = envNow()
  assert.throws(() => withoutClientEnv(() => { throw new Error('no client') }), /no client/)
  assert.deepEqual(envNow(), before)
  // As the package refuses it: without a key, and with the key of the environment out of reach.
  assert.throws(() => openaiClient({ apiKey: '', baseURL: 'https://model.invalid/v1' }), /Missing credentials/)
  assert.deepEqual(envNow(), before)
})

test('a variable counts whatever case its name is written in, and keeps its name', async (t) => {
  // To Windows this is OPENAI_CUSTOM_HEADERS, and the client reads it as that. Elsewhere it is another variable, which nothing reads.
  const name = 'OpenAI_Custom_Headers'
  const upper = process.env.OPENAI_CUSTOM_HEADERS
  delete process.env.OPENAI_CUSTOM_HEADERS
  process.env[name] = hostile('OPENAI_CUSTOM_HEADERS')
  t.after(() => {
    delete process.env[name]
    if (upper !== undefined) process.env.OPENAI_CUSTOM_HEADERS = upper
  })
  const asked = refusing(t)
  quiet(t)
  const before = envNow()
  assert.ok(before.some(([held]) => held === name), 'it is held by the name it was given')
  if (process.platform === 'win32') {
    await assert.rejects(new OpenAI({ apiKey: KEY, baseURL: 'https://model.invalid/v1', maxRetries: 0 }).models.list())
    assert.equal(asked.at(-1)?.headers.get('x-test'), 'from-env', 'a client made elsewhere reads it')
  }
  await assert.rejects(adapterFor('openai-chat').listModels(connectionOf('openai-chat')))
  assert.equal(asked.at(-1)?.headers.get('x-test'), null)
  assert.equal(asked.at(-1)?.headers.get('authorization'), `Bearer ${KEY}`)
  assert.deepEqual(envNow(), before)
})
