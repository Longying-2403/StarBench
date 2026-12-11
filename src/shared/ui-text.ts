// Only app-authored interface copy is looked up here. Arguments can include paths, names and service replies.
import { DEFAULT_UI_LANGUAGE } from './ui-language.ts'
import type { UiLanguage } from './ui-language.ts'
import { chat } from './ui-copy/chat.ts'
import { diagnostics } from './ui-copy/diagnostics.ts'
import { files } from './ui-copy/files.ts'
import { git } from './ui-copy/git.ts'
import { memory } from './ui-copy/memory.ts'
import { plugins } from './ui-copy/plugins.ts'
import { punctuation } from './ui-copy/punctuation.ts'
import { services } from './ui-copy/services.ts'
import { settings } from './ui-copy/settings.ts'
import { usage } from './ui-copy/usage.ts'
import { worktree } from './ui-copy/worktree.ts'

const rows = [...chat, ...diagnostics, ...files, ...git, ...memory, ...plugins, ...punctuation, ...services, ...settings, ...usage, ...worktree] as const
export type UiKey = (typeof rows)[number][0]

/** Each row defines one key in all three languages. The original wording is its stable identifier. */
export const uiCopy: Record<UiLanguage, ReadonlyMap<string, string>> = {
  'zh-CN': new Map(rows.map(([key]) => [key, key])),
  'zh-Hant': new Map(rows.map(([key, text]) => [key, text])),
  en: new Map(rows.map(([key, , text]) => [key, text]))
}

let selected: UiLanguage = DEFAULT_UI_LANGUAGE
const listeners = new Set<() => void>()
let language = () => selected
export const currentUiLanguage = (): UiLanguage => language()

/** The main process supplies a request-scoped source to keep model and storage work in the original language. */
export function useUiLanguageSource(source: () => UiLanguage): void {
  language = source
}

export function selectUiLanguage(next: UiLanguage): void {
  if (selected === next) return
  selected = next
  for (const listener of listeners) listener()
}

export function subscribeUiLanguage(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The untranslated placeholders are numbered so translations can reorder complete pieces of text or markup. */
export function uiTemplate(key: UiKey): string {
  return uiCopy[currentUiLanguage()].get(key) ?? key
}

export function ui(key: UiKey, ...values: unknown[]): string {
  const text = uiTemplate(key)
  return values.length ? text.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)])) : text
}
