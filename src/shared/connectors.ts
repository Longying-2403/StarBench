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
  /**
   * The second connection, which the person switches on by itself: it has a token of its own, and
   * offers the tools that write (shared/connector-writes.ts) and no others. `server` is what those
   * tools go by, a name nobody else's tools can have (`isReservedToolName`). `address` is the one
   * place the second token is sent to: the same service without the limit to reading. `tokenPage`
   * fills the form in for a token that may write.
   */
  write: { server: string; address: string; tokenPage: string }
}

/** How many days a token lasts as `tokenPage` fills the form in. The person can change that on the page. */
export const TOKEN_DAYS = 90
/** The same for a token that may write: shorter, as more can be done with it. */
export const WRITE_TOKEN_DAYS = 30

export const CONNECTORS: Readonly<Record<ConnectorId, ConnectorPlace>> = {
  github: {
    label: 'GitHub',
    server: 'github',
    address: 'https://api.githubcopilot.com/mcp/readonly',
    tokenPage: `https://github.com/settings/personal-access-tokens/new?name=StarBench&description=Read-only+access+for+the+StarBench+app&expires_in=${TOKEN_DAYS}&contents=read&issues=read&pull_requests=read`,
    tokenSettings: 'https://github.com/settings/personal-access-tokens',
    write: {
      server: 'github-write',
      address: 'https://api.githubcopilot.com/mcp/',
      tokenPage: `https://github.com/settings/personal-access-tokens/new?name=StarBench+write&description=Write+access+for+the+StarBench+app&expires_in=${WRITE_TOKEN_DAYS}&contents=write&issues=write&pull_requests=write`
    }
  }
}

/** What the names of the tools that write through a connector begin with (`mcp__<server>__`), in small letters. */
const RESERVED_PREFIXES: readonly string[] = CONNECTOR_IDS.map((id) => `mcp__${CONNECTORS[id].write.server}__`.toLowerCase())

/**
 * Whether a tool's name is one that only the write connection of a connector gives. Compared
 * without regard to capitals. No plugin registers such a name, and a server of mcp.json whose
 * tools would get such names is not connected: so a tool of that name is the app's own, whichever
 * was there first.
 */
export const isReservedToolName = (name: string): boolean => RESERVED_PREFIXES.some((prefix) => name.toLowerCase().startsWith(prefix))

/** What the names of a connector's tools begin with, with either of its connections (`mcp__<server>__`), in small letters. */
const CONNECTOR_PREFIXES: readonly string[] = CONNECTOR_IDS.flatMap((id) => [CONNECTORS[id].server, CONNECTORS[id].write.server]).map((server) => `mcp__${server}__`.toLowerCase())

/**
 * Whether a name is that of a connector's tool that merges a pull request, whether or not that tool
 * is offered: it begins as a connector's tools do and ends in merge_pull_request. Compared without
 * regard to capitals.
 */
export const isConnectorMergeName = (name: string): boolean => {
  const lower = name.toLowerCase()
  return lower.endsWith('merge_pull_request') && CONNECTOR_PREFIXES.some((prefix) => lower.startsWith(prefix))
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
  /** How it stands with what it may write. */
  write: ConnectorWriteStatus
}

/** How it stands with the write connection of a connector. No token is in it, sealed or not. */
export interface ConnectorWriteStatus {
  /**
   * `none`: no token for writing is kept. `waiting`: one is kept, and as the connection for reading
   * is not there, this one is not either. `error`: one is kept and it is not connected; `error` says why.
   */
  state: 'none' | 'waiting' | 'connecting' | 'connected' | 'error'
  error?: string
  /**
   * With `error`: the person switched writing off, and the token for it could not be deleted here.
   * Nothing is connected with it while the app runs, and nothing is offered but switching it off
   * once more: no other press brings writing back.
   */
  closed?: true
  /** The names of its tools as the model sees them. */
  tools: string[]
  toolTokens?: number
  /** Whether the person allowed merging pull requests as well, which is asked by itself. Not there where they did not. */
  merge?: true
  /** Where merging was taken back and that could not be written down: what the person is told of it. The tool that merges is not offered then. */
  mergeNote?: string
}

export interface ConnectorsState {
  connectors: ConnectorStatus[]
  /** What is kept of them cannot be read for now: nothing can be connected or changed until it can. */
  unread: boolean
}
