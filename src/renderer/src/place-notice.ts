// The notice for files of which the model in use gets only the place (GitHub issue #5): said as
// they are put with a message, where before only their chips told it, when pointed at; and said
// again where another model, picked before the message goes, makes it so.

import { onlyPlaceReaches } from '../../shared/attachments.ts'
import type { Attachment } from '../../shared/attachments.ts'
import type { ProviderInfo } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'

/**
 * The files of a message the person is to be told of now: those that reach the model of `provider`
 * only by their place, and were not told of yet (`told`, which this keeps). A file the model in use
 * reads after all (a PDF, once Claude, Gemini or GPT is picked) comes out of `told`, so that it is
 * told of again should another model make it so once more. A file too large for its content to go
 * is told of by a notice of its own, as it is put with the message.
 */
export function placeNews(files: readonly Attachment[], provider: Pick<ProviderInfo, 'kind' | 'baseURL' | 'auth'> | undefined, told: Set<Attachment>): Attachment[] {
  const placeOnly = files.filter((file) => !(file.kind === 'file' && file.tooLarge) && onlyPlaceReaches(file, provider))
  for (const file of [...told]) if (!placeOnly.includes(file)) told.delete(file)
  const fresh = placeOnly.filter((file) => !told.has(file))
  for (const file of fresh) told.add(file)
  return fresh
}

/**
 * What the person is told of files that reach the model only by their place (`onlyPlaceReaches`):
 * their names, with why for a PDF and for a file whose place is not known, and what it comes to.
 */
export function placeNotice(files: readonly Attachment[]): { title: string; text: string } {
  const lines = files.map((file) =>
    file.kind === 'pdf' ? ui('{0}（当前模型收不到 PDF 原文）', file.name) : file.kind === 'file' && !file.path ? ui('{0}（应用不知道它在哪里，模型读不到）', file.name) : file.name
  )
  lines.push(ui('内容不会发给模型，模型只拿到文件的位置，要靠它自己用工具去读；Word、PDF 这类文件往往读不出来，里面的图片也看不到。'))
  if (files.some((file) => file.kind === 'pdf')) lines.push(ui('PDF 换成 Claude、Gemini 或 GPT 的官方接口时会原样发送。'))
  return {
    title: files.length > 1 ? ui('模型只会拿到 {0} 个文件的位置', files.length) : ui('模型只会拿到文件的位置'),
    text: lines.join('\n')
  }
}
