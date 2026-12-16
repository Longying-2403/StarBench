import type { MemoryBoundary } from './types.ts'
import { ui } from './ui-text.ts'

/** A service's own setting for history, independent of whether new notes can be read or written. */
export type MemoryHistorySetting = 'allowed' | 'off' | 'unknown'

export function memoryBoundaryNotice({ model, reason }: MemoryBoundary): string {
  return reason === 'local'
    ? ui('前面的对话可能用过只给本机或局域网里的模型用的记忆，不能发给云端模型。所以「{0}」只看得到这条消息和后面的内容，以后换别的云端模型也一样。前面的消息都还在。', model)
    : ui('「{0}」所在的服务设成了不用记忆，而前面的对话可能用过记忆，所以这次没有把前面的内容发给它，它从这条消息看起。以后云端模型也都只看得到这条消息和后面的内容。前面的消息都还在。', model)
}

/**
 * The message stays in the conversation (runTurn in main/agent.ts): whoever sent it again would
 * have it there twice (D26). From the next message on it is one of the earlier ones, and goes to a
 * model as they go, or not, by the same look at the memories: so it is not said that it goes.
 */
export function memorySettingsUnreadText(model: string): string {
  return ui('记忆的设置暂时读不到，看不出前面的对话能不能发给「{0}」，所以这条消息还没有发给它。消息已经留在对话里，再发一次会重复；之后发送时，它就算作前面的对话。', model)
}

/** Said where the file that tells which notes were made local-only cannot be read for now (main/memory-tightened.ts). */
export function memoryTightenedUnreadText(model: string): string {
  return ui('哪些记忆改成了「仅本地」，这份记录暂时读不到，看不出前面的对话能不能发给「{0}」，所以这条消息还没有发给它。消息已经留在对话里，再发一次会重复；之后发送时，它就算作前面的对话。', model)
}
