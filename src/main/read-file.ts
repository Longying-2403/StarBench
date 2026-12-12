// Formats a read_file result while the original line numbers and the model's budget are both known.

import { charsWithin, estimateTokens } from '../shared/stats.ts'
import { cutAt } from '../shared/well-formed.ts'

/** Said first in what read_file shows of a file that is not UTF-8 text. */
const NOT_UTF8_READ =
  '[This file is not UTF-8 text: what could not be read is shown as U+FFFD. Do not change it with edit_file, and do not write it back with write_file from what is shown here: what could not be read would be lost.]'

/** Said first in what read_file shows of a file in UTF-16 (D23): its words come as they read, but it is no UTF-8 file. */
const UTF16_READ =
  '[This file is UTF-16 text, not UTF-8: it is shown as it reads. Do not change it with edit_file, and do not write it back with write_file from what is shown here: write_file writes UTF-8, so the file would no longer be the same file.]'

/**
 * The words of a file in UTF-16 that says so by its mark (FF FE or FE FF), or null for any other
 * file (D23). Some programs of Windows write text this way, PowerShell 5.1 and the export of the
 * registry among them. Without the mark a file is not taken for UTF-16 here: what tells text from
 * other files stays as strict as it was (not-text.ts).
 */
export function utf16Text(bytes: Uint8Array): string | null {
  const label = bytes.length < 2 ? null : bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null
  // The mark is no part of the words, and the decoder leaves it out. What cannot be read is U+FFFD.
  return label ? new TextDecoder(label).decode(bytes) : null
}

/**
 * A page of whole numbered lines, including its note within both limits. Offsets start at one.
 * `utf8` is true for a file in UTF-8, 'utf-16' for one in UTF-16 (`utf16Text`), false for any other.
 */
export function readFilePage(text: string, utf8: boolean | 'utf-16', offset: number, limit: number, maxChars: number, maxTokens?: number): string {
  if (!text || text === '\uFEFF') return '[EOF: 0 lines]'
  const warning = utf8 === true ? '' : `${utf8 === 'utf-16' ? UTF16_READ : NOT_UTF8_READ}\n`
  const lines = text.split(/\r?\n/)
  // A final newline terminates the preceding line. Earlier empty lines still have line numbers.
  if (lines.at(-1) === '') lines.pop()
  const total = lines.length
  if (offset > total) return `${warning}[EOF. Total lines: ${total}. No lines at offset=${offset}.]`

  const rows: string[] = []
  let length = warning.length
  const last = Math.min(total, offset + limit - 1)
  for (let n = offset; n <= last; n++) {
    const row = `${n}\t${lines[n - 1]}`
    length += row.length + (rows.length ? 1 : 0)
    if (length > maxChars) break
    rows.push(row)
  }

  const page = (count: number): string => {
    const end = offset + count - 1
    const note = end === total ? '[EOF]' : `[Lines ${offset}-${end} of ${total}. Continue read_file with offset=${end + 1}.]`
    return `${warning}${rows.slice(0, count).join('\n')}\n${note}`
  }
  const fits = (value: string): boolean => value.length <= maxChars && (maxTokens === undefined || estimateTokens(value) <= maxTokens)
  // Try the whole page first. EOF is shorter than a continuation note, so the final line can
  // sometimes fit even when a shorter page with its continuation note would be over budget.
  if (rows.length) {
    const all = page(rows.length)
    if (fits(all)) return all
  }

  // Among the remaining pages the note can only grow as the last shown line number grows.
  let low = 0
  let high = rows.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (fits(page(middle))) low = middle
    else high = middle - 1
  }
  if (low > 0) return page(low)

  // Even the first line won't fit. An offset can skip to a later line, but cannot recover the
  // missing part of this one. Keep the encoding warning and that distinction in the result.
  const before = `${warning}${offset}\t`
  const next = offset < total ? ` Continue read_file with offset=${offset + 1} for later lines.` : ''
  const line = lines[offset - 1]
  const note = (count: number): string =>
    `\n[Line ${offset} of ${total} is partial: ${count} of ${line.length} characters shown. Use another tool for the rest of this line.${next}]`
  // The shown count has at most as many digits as the full length, even before the cut is known.
  const reserved = note(line.length)
  const fragment = cutAt(line, maxChars - before.length - reserved.length)
  const shown = maxTokens === undefined ? fragment : fragment.slice(0, charsWithin(fragment, maxTokens - estimateTokens(before + reserved)))
  return before + shown + note(shown.length)
}
