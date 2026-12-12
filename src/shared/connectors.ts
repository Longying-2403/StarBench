// Connectors: services the app knows how to reach by itself, so that the person only gives a
// token. Each is an MCP server underneath (main/connectors.ts, main/mcp.ts). What is fixed about
// one is written here, where the page reads it to show it and the main process goes by it: its
// address is the code's, and is in no file and no setting.
// Nothing in this file depends on Electron.

export const CONNECTOR_IDS = ['github'] as const
export type ConnectorId = (typeof CONNECTOR_IDS)[number]
export const isConnectorId = (value: unknown): value is ConnectorId => (CONNECTOR_IDS as readonly unknown[]).includes(value)

export interface ConnectorPlace {
  /** What the person knows it by. A name, the same in every language. */
  label: string
  /** What its tools go by: `mcp__<server>__<tool>`. */
  server: string
  /** The one address its token is sent to. Read-only: the server offers no tool there that writes. */
  address: string
  /**
   * Where the person makes a token, the form filled in as far as that can be: a name, how long the
   * token lasts, and the permissions, every one of them to read. Which repositories it is for is
   * chosen on that page. Nothing of the person is in this address.
   */
  tokenPage: string
  /** Where the person's tokens are listed, to revoke one. */
  tokenSettings: string
}

/** How many days a token lasts as `tokenPage` fills the form in. The person can change that on the page. */
export const TOKEN_DAYS = 90

export const CONNECTORS: Readonly<Record<ConnectorId, ConnectorPlace>> = {
  github: {
    label: 'GitHub',
    server: 'github',
    address: 'https://api.githubcopilot.com/mcp/readonly',
    tokenPage: `https://github.com/settings/personal-access-tokens/new?name=StarBench&description=Read-only+access+for+the+StarBench+app&expires_in=${TOKEN_DAYS}&contents=read&issues=read&pull_requests=read`,
    tokenSettings: 'https://github.com/settings/personal-access-tokens'
  }
}

/** Why a token is not taken. */
export type TokenRefusal = 'empty' | 'classic' | 'other-kind' | 'unknown'

/**
 * What is wrong with a token, as it was pasted with the blanks around it taken off. Null where it
 * has the form of a fine-grained personal access token, the only kind that is taken: what such a
 * token may do, and in which repositories, is set on GitHub one by one. A classic token (`ghp_`)
 * that reads private repositories can write to every one of them as well, and the other kinds
 * (`gho_`, `ghu_`, `ghs_`, `ghr_`) are an app's, not a person's.
 */
export function tokenRefusal(token: string): TokenRefusal | null {
  if (token === '') return 'empty'
  if (/^github_pat_[A-Za-z0-9_]{20,255}$/.test(token)) return null
  if (token.startsWith('ghp_')) return 'classic'
  if (/^gh[ousr]_/.test(token)) return 'other-kind'
  return 'unknown'
}

/**
 * A GitHub account's name in the form GitHub gives them: letters, digits and hyphens, 39 at most,
 * no hyphen first. Whatever else a server says of whose token it is, is not shown and not kept.
 */
export const isAccountName = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(value)

/** How it stands with one connector, as the page is told. No token is in it, sealed or not. */
export interface ConnectorStatus {
  id: ConnectorId
  /**
   * `none`: no token is kept. `disabled`: one is kept, and the connector is switched off. `error`:
   * one is kept, and it is not connected; `error` says why.
   */
  state: 'none' | 'disabled' | 'connecting' | 'connected' | 'error'
  /** Whose token it is, as the service said when it was connected. */
  account?: string
  error?: string
  /** The names of its tools as the model sees them (`mcp__server__tool`). */
  tools: string[]
  /** Once connected: a guess at the tokens its tools take in every request. */
  toolTokens?: number
}

export interface ConnectorsState {
  connectors: ConnectorStatus[]
  /** What is kept of them cannot be read for now: nothing can be connected or changed until it can. */
  unread: boolean
}
