// The connections of every request the main process makes with Node's own fetch (the model
// services, remote MCP servers, the GitHub connector, the update check) go through undici from npm,
// a patch release newer than the one built into this Electron's Node. That one throws where nothing
// catches it when a server answers without a length, fills the reply's buffer before it is read, and
// then closes the connection (G6, GHSA-h5rf-4xrf-76mc). Only the connection layer is replaced: fetch
// itself, with its handling of redirects, stays Node's own. This module is imported first by the
// main process (index.ts), before anything that could make a request.

import { Agent, EnvHttpProxyAgent, setGlobalDispatcher } from 'undici'
import type { Dispatcher } from 'undici'

/**
 * Whether Node is told to take its proxy from the environment (HTTP_PROXY, HTTPS_PROXY, NO_PROXY):
 * then the dispatcher has to do so too, as the one Node would have set up does.
 */
export const usesEnvProxy = (env: NodeJS.ProcessEnv): boolean => env.NODE_USE_ENV_PROXY === '1'

/** The dispatcher for the main process's requests: a plain one, or one that keeps to the environment's proxy. */
export function fixedDispatcher(env: NodeJS.ProcessEnv): Dispatcher {
  return usesEnvProxy(env) ? new EnvHttpProxyAgent() : new Agent()
}

setGlobalDispatcher(fixedDispatcher(process.env))
