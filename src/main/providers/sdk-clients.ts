// The clients of the model services are made here, and nowhere else (test/sdk-clients.test.ts
// looks). The two packages (`openai`, `@anthropic-ai/sdk`) read settings from the environment of the
// process as a client is made, for whoever uses them from a script: an address, a key, an
// organization, how much to write to the console, and headers to put on every request
// (OPENAI_CUSTOM_HEADERS, ANTHROPIC_CUSTOM_HEADERS). The app is started by somebody for something
// else, and talks to the services the person set up in it, each with its own key: what the
// environment says is for none of them. The headers are the worst of it. Both clients send the key
// of the service as `Authorization` and put these headers on after it, so an Authorization among
// them takes the place of the key the person entered, and the token of one service goes to the
// address of another. And there is no option to leave them unread.
//
// So a client is made with those variables out of the way, and they are put back at once: the
// process keeps its environment, and the MCP servers and the commands it starts get it as before.
// What has an option is switched off by the option as well.
//
// This is done for every client, which is for every request, where the environment has such
// variables at all. The app is built for Windows, where the system takes the reads and writes of
// the environment one at a time. Before it is built for macOS or Linux this is to be looked at
// again: there a variable that is set or taken away while another thread reads the environment
// (`getenv`) is not safe, which holds for everything that writes to `process.env`.

import Anthropic from '@anthropic-ai/sdk'
import type { ClientOptions as AnthropicOptions } from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import type { ClientOptions as OpenAIOptions } from 'openai'

/**
 * The variables the clients read are named like this, whatever case they are written in: to
 * Windows `openai_log` is `OPENAI_LOG`. All of them, and not only those the versions in use
 * read (test/sdk-clients.test.ts keeps a list of those): a later version may read another.
 */
const THEIRS = /^(?:OPENAI|ANTHROPIC)_/i

/**
 * Calls `make` with none of the clients' variables in the environment, and puts them back as
 * they were, also where `make` throws. `make` has to make the client and nothing else: it is
 * called once, at once, and what it returns is a client, never the promise of one, which would be
 * made after the variables are back. Both packages read the environment only as a client is made,
 * and a copy of a client (`withOptions`) is a client made again: the app makes none. Nothing else
 * runs in between, so nobody misses the variables.
 */
export function withoutClientEnv<T extends OpenAI | Anthropic>(make: () => T): T {
  const taken: [name: string, value: string][] = []
  for (const name of Object.keys(process.env)) {
    if (!THEIRS.test(name)) continue
    const value = process.env[name]
    if (value !== undefined) taken.push([name, value])
    delete process.env[name]
  }
  try {
    return make()
  } finally {
    for (const [name, value] of taken) process.env[name] = value
  }
}

/** What the app says of a client for a service that speaks one of OpenAI's formats. All else is settled here. */
export type OpenAIClientOptions = Pick<OpenAIOptions, 'fetch' | 'timeout' | 'maxRetries'> & { apiKey: string; baseURL: string }

/**
 * All that a client for a service that speaks one of OpenAI's formats is made with. Whatever the
 * package would read of the environment and has an option for is said here, so that it is not
 * read: nothing of an account at OpenAI (an organization, a project, an admin key), and nothing
 * written to the console, where a piece of a reply it cannot read would go, and the key with it
 * where the service said it back. A redirect is not followed: the key is for the address the
 * person entered.
 */
export function openaiOptions(options: OpenAIClientOptions): OpenAIOptions {
  return {
    ...options,
    fetchOptions: { redirect: 'manual' },
    organization: null,
    project: null,
    adminAPIKey: null,
    webhookSecret: null,
    logLevel: 'off'
  }
}

/** A client for a service that speaks one of OpenAI's formats, which is many services. It has the key and the address it is given. */
export function openaiClient(options: OpenAIClientOptions): OpenAI {
  return withoutClientEnv(() => new OpenAI(openaiOptions(options)))
}

/** What the app says of a client for a service that speaks Anthropic's format. */
export type AnthropicClientOptions = Pick<AnthropicOptions, 'timeout' | 'maxRetries'> & { apiKey: string; baseURL: string }

/**
 * All that a client for a service that speaks Anthropic's format is made with. The key and the
 * address are given, so neither is looked for anywhere: not in the environment, and not in the
 * files of a signed-in command line tool. Nothing is traced for a tracer the process may hold, and
 * no header of one is put on the requests.
 */
export function anthropicOptions(options: AnthropicClientOptions): AnthropicOptions {
  return {
    ...options,
    fetchOptions: { redirect: 'manual' },
    authToken: null,
    webhookKey: null,
    openTelemetry: { traces: false, propagation: false },
    // It would write a piece of a reply that it cannot read to the console, and the key with it where the service said it back.
    logLevel: 'off'
  }
}

/** A client for a service that speaks Anthropic's format. It has the key and the address it is given. */
export function anthropicClient(options: AnthropicClientOptions): Anthropic {
  return withoutClientEnv(() => new Anthropic(anthropicOptions(options)))
}
