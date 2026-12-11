// Why a model service did not do what it was asked, in a few words for the person. Each service
// words its refusals its own way, in English and at any length; what tells them apart is the HTTP
// status, a few words most of them use, and the code of a connection that failed. Used where a
// service is asked for its list of models and where a provider is tried out (try-provider.ts). An
// error that ends a turn is shown as the service worded it, and not by way of this file.
// Nothing in this file depends on Electron.

import { ui } from '../shared/ui-text.ts'
import { InterfaceError } from './interface-language.ts'
import { ProviderFailure } from './providers/types.ts'
import { revealHidden } from '../shared/hidden-chars.ts'
import { LOCAL_UNREACHED, isLocalAddress } from '../shared/types.ts'
import type { ProviderTestStep, ServiceProblem } from '../shared/types.ts'
import { cutAt } from '../shared/well-formed.ts'
import { hiding, unusable } from './providers/secrets.ts'
import type { Connection } from './providers/types.ts'
import { NO_KEY } from './settings-model.ts'

/** What a service says beyond this is cut: it can answer with a whole page. */
const SAID_MAX = 300

type Asked = Pick<Connection, 'apiKey' | 'baseURL'>

/**
 * What is wrong with an address that cannot be asked for anything, whatever is there. It can be
 * saved all the same, as it always could. Nothing of the address is repeated: it may hold a password.
 */
export const addressProblem = (baseURL: string): string | undefined => {
  if (!URL.canParse(baseURL)) return ui('这个地址写得不对')
  const key = unusable({ baseURL, apiKey: '' })
  return key && ui(key)
}

/** An error and the ones it came of, itself first. */
function chain(err: unknown): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = []
  for (let at = err; typeof at === 'object' && at !== null && found.length < 8; at = (at as { cause?: unknown }).cause) found.push(at as Record<string, unknown>)
  return found
}

/** The HTTP status the service answered with, where it answered. */
const statusOf = (err: unknown): number | undefined => {
  const status = typeof err === 'object' && err !== null ? (err as { status?: unknown }).status : undefined
  return typeof status === 'number' ? status : undefined
}

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err)).trim()

/**
 * The words in a message that is, or ends with, the JSON a service answered with: Anthropic's
 * client hands that on as it is. The message itself where it holds none, or no words.
 */
function wordsIn(message: string): string {
  const at = message.indexOf('{')
  if (at < 0) return message
  try {
    const body = JSON.parse(message.slice(at)) as { error?: { message?: unknown }; message?: unknown }
    const words = body.error?.message ?? body.message
    return typeof words === 'string' && words.trim() ? message.slice(0, at) + words : message
  } catch {
    return message
  }
}

/**
 * What was said, fit to be shown: on one line, without the characters that would not show or would
 * turn the line around, without the key where the service sent it back, and cut where it is long.
 */
function readable(message: string, asked: Asked): string {
  const shown = revealHidden(hiding(asked)(wordsIn(message))).filter((piece) => typeof piece === 'string')
  return cutAt(shown.join('').replace(/\s+/g, ' ').trim(), SAID_MAX)
}

/** Every service has its own words for a key it does not take, and not all of them answer 401 (Gemini and xAI say 400). */
const BAD_KEY = /\b(?:invalid|incorrect|wrong)\b[^.]{0,40}\b(?:x-)?api[ _-]?key|\bapi[ _-]?key\b[^.]{0,40}\b(?:invalid|incorrect|wrong|expired|revoked|not valid)\b/i
/** There is no money left on the account. DeepSeek answers 402; Anthropic 400. */
const NO_MONEY = /insufficient[ _](?:balance|funds|credits?)|credit balance|out of credits/i
/**
 * What the adapters and the clients under them say of an answer that is none, or not all of one.
 * Of one in another format, chat completions says what it could not find in it.
 */
const NO_ANSWER =
  /\bended before the reply was complete\b|\bended without (?:sending any chunks|producing a message)\b|\bcannot read properties of (?:undefined|null)\b|\bpiece of the reply that could not be read\b|\bmalformed server-sent event\b|\bdid not answer with a reply\b|\bnot valid JSON\b|\bunexpected (?:token|end of JSON)\b/i
/** The model is there, and not behind this kind of interface: some of OpenAI's are in the Responses format only. */
const OTHER_KIND = /\bnot a chat model\b|\bonly (?:supported|available) (?:in|with|through|via)\b/i

/**
 * Whether a service says that there is no model of that name. Most answer 404, each in its own
 * words, all of which speak of the model; where the address is wrong, they speak of the URL.
 * DeepSeek answers 400, and names the ones there are: "The supported API model names are
 * deepseek-flash, deepseek-v4-pro, but you passed …" (2026-11-29).
 */
function lacksModel(status: number, said: string): boolean {
  if (status === 404) return /\bmodels?\b/i.test(said) && !/\burl\b|\bcannot (?:get|post)\b/i.test(said)
  return status === 400 && /\bmodel\b[\s\S]{0,120}\b(?:not exist|doesn't exist|not found|unknown)\b|\bunknown model\b|\bsupported (?:api )?model names\b/i.test(said)
}

/** Why a service that answered with `status` did not do it. Undefined for a status that says nothing by itself. */
function refusal(status: number, said: string, step: ProviderTestStep, hasKey: boolean): string | undefined {
  if (status === 402 || (status < 500 && NO_MONEY.test(said))) return ui('余额不足')
  if (status === 401 || ((status === 400 || status === 403) && BAD_KEY.test(said))) return hasKey ? ui('API Key 无效') : ui('这个服务需要 API Key')
  if (step === 'model' && (status === 400 || status === 404) && OTHER_KIND.test(said)) return ui('这个模型不能用这种接口类型')
  if (step === 'model' && lacksModel(status, said)) return ui('没有这个模型')
  if (status === 403) return ui('没有权限')
  if (status === 404 || status === 405 || status === 501) return step === 'list' ? ui('这个地址没有模型列表') : ui('没有这个接口，接口地址或接口类型可能不对')
  if (status === 429) return ui('额度用完了，或者请求太频繁')
  if (status === 503 || status === 529) return ui('服务太忙')
  if (status >= 500) return ui('服务出了问题')
  return status >= 400 ? ui('服务拒绝了请求') : status >= 300 ? ui('这个地址转到了别处') : undefined
}

/** Why nothing came back, from the codes and names of the errors underneath. Undefined where this was no matter of the connection. */
function unreached(err: unknown, local: boolean): string | undefined {
  const errors = chain(err)
  const codes = errors
    // A name with several addresses fails at each of them; the first says why.
    .flatMap((one) => [one.code, Array.isArray(one.errors) ? (one.errors[0] as { code?: unknown } | undefined)?.code : undefined])
    .filter((code): code is string => typeof code === 'string')
  const any = (pattern: RegExp): boolean => codes.some((code) => pattern.test(code))
  if (any(/^(?:ENOTFOUND|EAI_AGAIN|EAI_NODATA|ENODATA)$/)) return ui('找不到这个地址')
  if (any(/CERT|SELF_SIGNED|UNABLE_TO_(?:VERIFY|GET)/)) return ui('这个地址的证书有问题，没有连接')
  const said = errors.map((one) => `${String(one.name ?? '')} ${String(one.message ?? '')}`).join('\n')
  if (any(/TIMEOUT|ETIMEDOUT/) || /\btimed out\b|\bTimeoutError\b/i.test(said)) return ui('一直没有回应')
  // There was a server, and it, or something on the way to it, hung up.
  if (any(/^(?:ECONNRESET|EPIPE|UND_ERR_SOCKET)$/) || /\b(?:terminated|other side closed|socket hang up|premature close)\b/i.test(said)) return ui('连接中途断了')
  const failed = any(/^(?:ECONN|EHOST|ENET|EPROTO|ERR_SSL|UND_ERR)/) || /\bfetch failed\b|\bconnection error\b/i.test(said)
  return failed ? (local ? LOCAL_UNREACHED : ui('连不上这个地址')) : undefined
}

/**
 * Whether a service that was asked for its models has no list to give: no such endpoint, or an
 * answer that is none. Its models can be used all the same, by their names.
 */
export function offersNoList(err: unknown): boolean {
  const status = statusOf(err)
  if (status !== undefined) return status === 404 || status === 405 || status === 501
  return err instanceof SyntaxError || /\bdid not answer with\b/i.test(messageOf(err))
}

/** What went wrong when a service was asked for its models (`list`) or for an answer of one (`model`), for the person. */
export function problemOf(err: unknown, asked: Asked, step: ProviderTestStep): ServiceProblem {
  const said = readable(err instanceof InterfaceError ? err.describe() : err instanceof ProviderFailure && err.pageMessage !== undefined ? err.pageMessage : messageOf(err), asked)
  if ((err as { hint?: unknown } | null)?.hint === 'chatgpt-sign-in') return { reason: ui('登录已经失效，需要重新登录') }
  const status = statusOf(err)
  if (status !== undefined) {
    const reason = refusal(status, messageOf(err), step, asked.apiKey !== NO_KEY)
    if (reason) return { reason: ui('{0}（{1}）', reason, status), ...(said ? { said } : {}) }
  }
  // Neither "Connection error." and "fetch failed" nor what is said of an address, which may be all of it, add anything to these.
  const key = unusable(asked)
  const reason = addressProblem(asked.baseURL) ?? (key && ui(key)) ?? unreached(err, isLocalAddress(asked.baseURL))
  if (reason) return { reason }
  const more = said ? { said } : {}
  if (step === 'list' && offersNoList(err)) return { reason: ui('返回的不是模型列表'), ...more }
  if (step === 'model' && (err instanceof SyntaxError || NO_ANSWER.test(messageOf(err)))) return { reason: ui('返回的不是完整的回答，接口地址或接口类型可能不对'), ...more }
  return { reason: ui('请求没有成功'), ...more }
}

/** The problem as the message of an error, which is all of it that reaches the page: the reason on the first line, what was said after it. */
export const problemText = (problem: ServiceProblem): string => [problem.reason, problem.said].filter(Boolean).join('\n')
