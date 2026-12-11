// Calls of tools next to each other in a conversation, drawn as one group once there are enough of
// them (the person's ask of 2026-12-10, after a clickable mock-up): one line that says how many
// calls, of which kinds, and how they ended, which opens to the calls themselves. Nothing here
// draws anything; ToolGroup in App.tsx does.

/** How many calls next to each other become one group. Fewer stay as they are, a line each. */
export const GROUP_FROM = 3

/** Where a group stands among the items of a conversation: from `start` up to `end`, `end` not among them. */
export interface Run {
  start: number
  end: number
  /** How many of its items are calls. The others are the model's thinking between them. */
  calls: number
}

/**
 * What an item of the conversation is to a run: a call ('tool'), a reply of the model with thinking
 * and no words ('thinking'), or anything else. A model that thinks before each step writes such a
 * reply in front of each call; a reply with words in it is something to read, and never one of these.
 */
export function runKind(item: { kind: string; text?: string; reasoning?: string }): string {
  return item.kind === 'assistant' && !item.text && item.reasoning ? 'thinking' : item.kind
}

/**
 * The runs of calls next to each other, one call long or more. `kinds` is the kind of each item of
 * the conversation, in order (`runKind`). A run is made of calls, and of the thinking that stands
 * between two of them, which keeps its place in it: it starts with a call and ends with one, so
 * thinking after the last call, the thinking being written included, stays outside until another
 * call comes. Anything else ends a run, a web search too, since what Google shows with a search
 * has to stay in sight (WebCard in App.tsx). A run is drawn as a group once it holds `GROUP_FROM`
 * calls (`grouped`); until then its items stand one under the other as before. Every run is drawn
 * by the same component either way, so that a call the person has opened stays open when the run
 * grows into a group.
 */
export function toolRuns(kinds: readonly string[]): Run[] {
  const runs: Run[] = []
  let start = -1
  let last = -1
  let calls = 0
  for (let i = 0; i <= kinds.length; i++) {
    const kind = i < kinds.length ? kinds[i] : ''
    if (kind === 'tool') {
      if (start < 0) start = i
      last = i
      calls += 1
    } else if (kind !== 'thinking' && start >= 0) {
      runs.push({ start, end: last + 1, calls })
      start = -1
      calls = 0
    }
  }
  return runs
}

/** Whether a run of `count` calls is drawn as a group. */
export const grouped = (count: number): boolean => count >= GROUP_FROM

/** One call of a group, as its own line tells it. */
export interface GroupCall {
  /** What the line calls it: 编辑文件, 执行命令 and so on. */
  label: string
  how: 'fine' | 'held' | 'failed'
  /** Held because it was stopped, not because the person said no to it. */
  cancelled?: boolean
  /** It has no result yet. */
  running?: boolean
}

export interface GroupSummary {
  /** Each kind once, in the order it first came, with how many calls of it there are. */
  kinds: [string, number][]
  failed: number
  denied: number
  cancelled: number
  running: boolean
}

/** What a group says of its calls. */
export function groupSummary(calls: readonly GroupCall[]): GroupSummary {
  const kinds: [string, number][] = []
  const summary: GroupSummary = { kinds, failed: 0, denied: 0, cancelled: 0, running: false }
  for (const call of calls) {
    const kind = kinds.find(([label]) => label === call.label)
    if (kind) kind[1] += 1
    else kinds.push([call.label, 1])
    if (call.running) summary.running = true
    if (call.how === 'failed') summary.failed += 1
    else if (call.how === 'held') {
      if (call.cancelled) summary.cancelled += 1
      else summary.denied += 1
    }
  }
  return summary
}

/**
 * Whether a group is open before the person opens or closes it: while its turn is under way, so
 * that each step can be followed, and where a call in it failed or was held, so that none of
 * those goes by unseen. Any other group is closed, and closes by itself once its turn ends.
 */
export function opensByItself(summary: GroupSummary, live: boolean): boolean {
  return live || summary.running || summary.failed + summary.denied + summary.cancelled > 0
}
