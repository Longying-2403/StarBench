// What a model does again and again within one turn, with the same answer each time: the same line
// of a file read for ever, or an edit sent anew although its old text is not in the file (GitHub
// issue #8). Left alone it goes on until the steps of the turn are used up, and every step is a
// request that carries the whole conversation. So from the third time on the answer itself says so
// to the model; and where it goes round all the same, the turn ends at the sixth, and the person
// says how to go on.
//
// Only what came back is gone by, not what a call looks like: a call counts as one done before
// where its tool, its arguments and its answer are the same. Reading a file again after a change,
// or running the tests again after one, is how work goes on: once a file was written, what was
// read or run before that is not held against the model.
//
// The answer to a change does not say what became of the file. The same change can go in again and
// again and leave something new each time, such as one more line above a mark. That can be meant
// and ends no turn; but it can also be a model that lost its way, so it is told how often it did so.
//
// Nothing here runs anything or reads any file, and nothing of it outlives the turn.

import { createHash } from 'node:crypto'
import { hasHidden } from '../shared/hidden-chars.ts'
import type { ToolCall } from '../shared/types.ts'
import { ui } from '../shared/ui-text.ts'
import { cutAt } from '../shared/well-formed.ts'

/** From this time on the answer to a call says that it was given before. */
export const TOLD_FROM = 3
/** With this one the turn ends. */
export const STOPPED_AT = 6
/** The longest answer kept for comparing, in characters. The tools answer with far less (tools.ts); only what another program reports as its error can be longer. */
const KEPT_MOST = 100_000

/** The tools that say what the files are: the same call says the same until a file changes. */
const READS: ReadonlySet<string> = new Set(['read_file', 'list_dir', 'search'])
/** The tools that change a file. */
const WRITES: ReadonlySet<string> = new Set(['write_file', 'edit_file'])
/** What these two answer once the file is written (tools.ts). */
const WRITTEN = /^(?:Wrote|Replaced) \d+ /

/** One thing the model has asked for in this turn, with the answer it got. */
interface Asked {
  /** The tool and the arguments, in a form that is the same however they were written down. */
  key: string
  call: ToolCall
  answer: string
  /** The message of the conversation that holds the answer it got last. */
  kept: object
  /** The step it was last asked for in. */
  step: number
  /** In how many steps of the turn; a change that left something new counts each time. */
  times: number
  /** In how many of them since the last time there was reason to ask again (`Repeats.add`). */
  idle: number
  /** What the file said after this change, each time it was made: the hashes of that, and nothing of the file. */
  left: Set<string>
}

/** Arguments with the names in order, so that the same ones read the same. What is no JSON is taken as it stands. */
function inOrder(text: string): string {
  const sorted = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(sorted)
      : typeof value === 'object' && value !== null
        ? Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([name, held]) => [name, sorted(held)])
        : value
  try {
    return JSON.stringify(sorted(JSON.parse(text)))
  } catch {
    return text
  }
}

/** The note under a part of a file that says how many lines the whole has (read-file.ts). */
const PART = /\n\[Lines? \d+(?:-\d+)? of (\d+)\b[^\n]*\]$/

/**
 * Whether two answers to the same call say the same. How much of a long file goes into one answer
 * depends on the room the conversation has left, which is not the same at every step: of two parts
 * of a file with as many lines, where the shorter one ends is no difference.
 */
function sameAnswer(one: string, other: string): boolean {
  if (one === other) return true
  const a = PART.exec(one)
  const b = PART.exec(other)
  if (!a || !b || a[1] !== b[1]) return false
  const [first, second] = [one.slice(0, a.index), other.slice(0, b.index)]
  return first.startsWith(second) || second.startsWith(first)
}

/** Whether this is a change to a file that was not made. */
const notWritten = ({ call, answer }: Pick<Asked, 'call' | 'answer'>): boolean => WRITES.has(call.name) && !WRITTEN.test(answer)

/** What the turn has asked for so far, and what it was told. */
export class Repeats {
  private asked: Asked[] = []

  /**
   * Takes in a call of this step and its answer, before anything is added to it. `kept` is the
   * message that holds the answer in the conversation, and `now` what the file says that the call
   * wrote. Returns how often the same was asked and answered by now, and whether it left something
   * in the file that it had not left there before.
   *
   * What there is reason to ask again for is not counted as going round (`stuck`):
   * - A file was written: whatever was read or run before that may come out otherwise now, and is
   *   forgotten. An edit that failed may fit now.
   * - The model learned something new, or did something that takes time or can change files (a
   *   command, a tool of a plugin or of an MCP server): it may look again. An edit that failed
   *   fails again all the same.
   * - The same change left something new in the file. One that is made and taken back over and over
   *   leaves what it left before, and is going round.
   * So a command by itself never is going round: asking again can be the point of it, such as
   * waiting for a server to answer.
   */
  add(step: number, call: ToolCall, answer: string, kept: object, now?: string): { times: number; anew: boolean } {
    const key = `${call.name}\n${inOrder(call.arguments)}`
    const before = this.asked.find((one) => one.key === key && sameAnswer(one.answer, answer))
    const left = now === undefined ? undefined : createHash('sha256').update(now).digest('base64')
    const anew = before !== undefined && left !== undefined && !before.left.has(left)
    if (WRITES.has(call.name) && WRITTEN.test(answer)) {
      this.asked = this.asked.filter((one) => WRITES.has(one.call.name))
      for (const one of this.asked) if (notWritten(one)) one.idle = 0
    }
    if (!before || anew || !(READS.has(call.name) || WRITES.has(call.name))) for (const one of this.asked) if (!notWritten(one)) one.idle = 0
    if (!before) {
      if (answer.length <= KEPT_MOST) this.asked.push({ key, call, answer, kept, step, times: 1, idle: 0, left: new Set(left === undefined ? [] : [left]) })
      return { times: 1, anew }
    }
    if (left !== undefined) before.left.add(left)
    if (anew) before.times++
    // Asked for twice in one reply, it was asked for once: the first answer had not been read yet.
    else if (before.step !== step) {
      before.times++
      before.idle++
    }
    Object.assign(before, { answer, kept, step })
    return { times: before.times, anew }
  }

  /** What the model goes round with: the same reading or writing of a file, for the sixth time and with no reason to try again. */
  stuck(): { call: ToolCall; answer: string; times: number } | undefined {
    return this.asked.find((one) => one.idle >= STOPPED_AT - 1)
  }

  /** Forgets the answers that are no longer sent to the model, such as after a compaction: those it may well ask for again. */
  keepSent(sent: ReadonlySet<object>): void {
    this.asked = this.asked.filter((one) => sent.has(one.kept))
  }

  /** Forgets everything: the person has said something, which can be to do it again. */
  clear(): void {
    this.asked = []
  }
}

/**
 * What the model is told with an answer it was given before, `times` times by now; `anew` where the
 * file was changed by it once more all the same. In English, as everything that is said to a model.
 */
export function repeatedNote(call: ToolCall, answer: string, times: number, anew = false): string {
  if (anew) return `[Repeated: this same change has now been made ${times} times in this turn, and went into the file each time. If that is more often than you meant, read the file and take out what is too much.]`
  if (notWritten({ call, answer })) {
    const way = answer.includes('old_string was not found')
      ? 'Read that part of the file again and copy old_string from it exactly, or make a smaller edit.'
      : 'Go by the reason given above, or do something different.'
    return `[Repeated: this same change to the file has now failed ${times} times in this turn, each time in the same way. Do not send it again as it is. ${way} If this goes on, the turn is stopped.]`
  }
  const files = READS.has(call.name) || WRITES.has(call.name)
  return `[Repeated: this same call has now given this same answer ${times} times in this turn. ${
    files ? 'Making it again brings nothing new. Go on with what you have, or do something different. If this goes on, the turn is stopped.' : 'Unless you are waiting for something to change, go on with what you have, or do something different.'
  }]`
}

/**
 * An answer with a note in it. The note goes under the answer, but above a last line in square
 * brackets: by that line the model and the page know how a command or a part of a file ended. What
 * an answer begins with stays where it is, since that tells one that failed.
 */
export function withNote(answer: string, note: string): string {
  const last = answer.lastIndexOf('\n') + 1
  return /^\[.*\]$/.test(answer.slice(last)) ? `${answer.slice(0, last)}${note}\n${answer.slice(last)}` : `${answer}\n${note}`
}

/** Whether a text can stand in a line for the person to read: it is one line and shows as it is. */
const fits = (text: string): boolean => text.trim() !== '' && !/[\t\r\n]/.test(text) && !hasHidden(text)

/** What a call was about, for the person to read: a path or what was searched for. */
function aboutWhat(call: ToolCall): string | undefined {
  try {
    const args: unknown = JSON.parse(call.arguments)
    const { path, pattern } = (typeof args === 'object' && args !== null ? args : {}) as { path?: unknown; pattern?: unknown }
    const about = call.name === 'search' ? pattern : path
    return typeof about === 'string' && about.length <= 200 && fits(about) ? about : undefined
  } catch {
    return undefined
  }
}

/** What the person is told of a turn that ended because the model went round, in the names its calls have on the page, and with what a failed one failed with. */
export function stuckText({ call, answer, times }: { call: ToolCall; answer: string; times: number }): string {
  const name = {
    read_file: ui('读取文件'),
    list_dir: ui('列出目录'),
    search: ui('搜索'),
    write_file: ui('写入文件'),
    edit_file: ui('编辑文件')
  }[call.name]
  const about = aboutWhat(call)
  const failed = /^Error: ([^\r\n]+)/.exec(answer)?.[1] ?? ''
  const short = failed.length > 300 ? `${cutAt(failed, 299)}…` : failed
  const error = fits(short) ? `\n${ui('最后的错误：{0}', short)}` : ''
  const text = about
    ? ui('“{0}”（{1}）重复了 {2} 次，每次结果都一样，已停止。可以告诉模型换个做法，或者让它继续。', name ?? call.name, about, times)
    : ui('“{0}”重复了 {1} 次，每次结果都一样，已停止。可以告诉模型换个做法，或者让它继续。', name ?? call.name, times)
  return text + error
}
