import type { Attachment } from '../../shared/attachments.ts'
import { ui } from '../../shared/ui-text.ts'

/**
 * What comes back into the message box: a message that was not sent after all, one that was taken
 * back while it waited, or what was left when the work ended (`Returned` of Composer.tsx). The
 * box takes them in the order they came back, each in front of what it holds by then, as a person
 * who gets their words back expects to find them: before what they have typed since.
 *
 * Kept apart from the box so that it can be tried without a page (test/interject.test.ts).
 */
export interface CameBack {
  text: string
  skill?: string
  attachments: Attachment[]
}

/**
 * Why a message is back in the box, and that it is. A reason that does not end as a sentence
 * does (one the main process gives may not: that of a skill, in English) is set apart from what
 * follows by a space, and does not run into it.
 */
export const backWhy = (why: string): string =>
  !why ? ui('你写的内容放回输入框了。') : /[。．.!?！？…」』）)]$/u.test(why.trimEnd()) ? ui('{0}你写的内容放回输入框了。', why) : ui('{0} 你写的内容放回输入框了。', why)

/** The text of the box once these have come back into it, oldest first. */
export function draftWith(draft: string, back: readonly CameBack[]): string {
  let now = draft
  for (const one of back) now = [one.text, now].filter(Boolean).join('\n')
  return now
}

/** The skill picked in the box once these have come back: the one picked there stays, else the first that comes with one. */
export function pickedWith(picked: string | null, back: readonly CameBack[]): string | null {
  let now = picked
  for (const one of back) now = now ?? one.skill ?? null
  return now
}

/**
 * The files of the box once these have come back, and those that found no room: a message carries
 * `max` files and no more. The files of what comes back stand first, so it is the ones that were
 * in the box longest that do not fit. They are named to the person, never dropped in silence.
 */
export function filesWith(files: readonly Attachment[], back: readonly CameBack[], max: number): { files: Attachment[]; lost: Attachment[] } {
  let now = [...files]
  const lost: Attachment[] = []
  for (const one of back) {
    const all = [...one.attachments, ...now]
    now = all.slice(0, max)
    lost.push(...all.slice(max))
  }
  return { files: now, lost }
}
