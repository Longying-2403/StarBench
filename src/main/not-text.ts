// What read_file says of a file that holds no text (GitHub issue #5): a PDF, a Word or Excel file,
// an archive, a picture, a program. Such a file used to come back as its bytes read as text: tens of
// thousands of characters of nothing, in the model's context. It is told by how the file begins, so
// that a text in a code page other than UTF-8 (GBK, Big5) is read as before, with its note
// (read-file.ts), and so that every part of one file is judged the same.

/** How much of a file's beginning is looked at. */
export const LOOKED_AT_BYTES = 8000

/** What a file that is no text is, as far as its beginning tells. */
export type NotTextKind = 'pdf' | 'zip' | 'office' | 'picture' | 'archive' | 'program' | 'data'

const starts = (head: Uint8Array, bytes: readonly number[], at = 0): boolean => bytes.every((byte, i) => head[at + i] === byte)
const ascii = (word: string): number[] => [...word].map((c) => c.charCodeAt(0))

/** The marks formats begin with. No text begins with one of them. */
const MARKS: readonly [NotTextKind, readonly number[]][] = [
  ['pdf', ascii('%PDF-')],
  // .docx, .xlsx and .pptx are zip archives.
  ['zip', [0x50, 0x4b, 0x03, 0x04]],
  ['zip', [0x50, 0x4b, 0x05, 0x06]],
  ['zip', [0x50, 0x4b, 0x07, 0x08]],
  // .doc, .xls and .ppt of before 2007.
  ['office', [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]],
  ['picture', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['picture', [0xff, 0xd8, 0xff]],
  ['picture', ascii('GIF87a')],
  ['picture', ascii('GIF89a')],
  ['archive', [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]],
  ['archive', [...ascii('Rar!'), 0x1a, 0x07]],
  ['archive', [0x1f, 0x8b]],
  ['archive', [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00]],
  ['program', [0x7f, 0x45, 0x4c, 0x46]]
]

/**
 * Bytes that no text has, NUL aside: the control characters other than those texts do have (backspace,
 * tab, the line ends, form feed, the end mark of old DOS files, escape). Every byte of a text in UTF-8,
 * GBK, Big5 or any other code page of one or two bytes a character is either one of those or 32 and
 * above; in packed data about one byte in ten is one of these.
 */
const strange = (byte: number): boolean => byte === 0 || (byte < 32 && ![8, 9, 10, 11, 12, 13, 26, 27].includes(byte))

/**
 * Whether bytes are UTF-16 without its mark, as far as their Latin letters tell: one byte of each
 * pair is NUL, and the other is not.
 */
function utf16WithoutMark(head: Uint8Array): boolean {
  const pairs = Math.floor(head.length / 2)
  if (pairs < 8) return false
  let even = 0
  let odd = 0
  for (let i = 0; i + 1 < head.length; i += 2) {
    if (head[i] === 0) even++
    if (head[i + 1] === 0) odd++
  }
  return (odd >= pairs * 0.9 && even <= pairs * 0.1) || (even >= pairs * 0.9 && odd <= pairs * 0.1)
}

/**
 * What a file is when it is no text, told by its beginning (`LOOKED_AT_BYTES` of it); null for a
 * text. A text in UTF-16 has NUL bytes, and is told by its mark, or by where they stand. A stray
 * control character or NUL in a text does not make it data: only as many as packed data has.
 */
export function notTextKind(head: Uint8Array): NotTextKind | null {
  if (starts(head, [0xff, 0xfe]) || starts(head, [0xfe, 0xff])) return null
  for (const [kind, mark] of MARKS) if (starts(head, mark)) return kind
  if (starts(head, ascii('RIFF')) && starts(head, ascii('WEBP'), 8)) return 'picture'
  const looked = head.subarray(0, LOOKED_AT_BYTES)
  if (utf16WithoutMark(looked)) return null
  let count = 0
  for (const byte of looked) if (strange(byte)) count++
  if (count <= 8 || count < looked.length * 0.05) return null
  // A Windows program or library begins with MZ, and has many NULs.
  return starts(head, ascii('MZ')) ? 'program' : 'data'
}

const WHAT: Record<NotTextKind, string> = {
  pdf: 'a PDF',
  zip: 'a zip archive (Word, Excel and PowerPoint files such as .docx, .xlsx and .pptx are zip archives)',
  office: 'an Office file of the older kind (such as .doc, .xls or .ppt)',
  picture: 'a picture',
  archive: 'a compressed archive',
  program: 'a program or a library',
  data: 'binary data'
}

/**
 * What read_file says instead of a file that is no text: what it is, that nothing of it is shown, and
 * what is left to do, as far as the conversation lets it: where commands cannot run (view-only),
 * none is suggested. Nothing of the file itself is in it.
 */
export function notTextResult(path: string, kind: NotTextKind, commandsRun: boolean): string {
  const said = `Not read: ${JSON.stringify(path)} is not a text file but ${WHAT[kind]}. read_file reads text only and shows nothing of a file like this.`
  if (kind === 'picture') return `${said} A model that can see pictures is shown one only where the user attaches it to a message. Tell the user that you cannot see it here.`
  if (!commandsRun) return `${said} Commands cannot run in this conversation either, so tell the user that you cannot read this file here.`
  return `${said} Where a program that reads this kind of file is installed, a command may get its text; a command is asked about or refused as this conversation's mode says. Pictures in the file cannot be read that way. Otherwise tell the user that you cannot read it.`
}
