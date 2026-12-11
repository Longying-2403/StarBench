import type { MemoryBoundary } from './types.ts'
import { ui } from './ui-text.ts'

/** A service's own setting for history, independent of whether new notes can be read or written. */
export type MemoryHistorySetting = 'allowed' | 'off' | 'unknown'

export function memoryBoundaryNotice({ model, reason }: MemoryBoundary): string {
  return reason === 'local'
    ? ui('前面的对话可能用过只给本地模型用的记忆，不能发给云端模型。所以「{0}」只看得到这条消息和后面的内容，以后换别的云端模型也一样。前面的消息都还在。', model)
    : ui('「{0}」所在的服务设成了不用记忆，而前面的对话可能用过记忆，所以这次没有把前面的内容发给它，它从这条消息看起。以后云端模型也都只看得到这条消息和后面的内容。前面的消息都还在。', model)
}

export function memorySettingsUnreadText(model: string): string {
  return ui('记忆的设置暂时读不到，看不出前面的对话能不能发给「{0}」，所以这条消息没有发给它。请稍后再发一次。', model)
}
