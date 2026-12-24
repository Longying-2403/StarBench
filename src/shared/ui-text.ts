// Only app-authored interface copy is looked up here. Arguments can include paths, names and service replies.
import { DEFAULT_UI_LANGUAGE } from './ui-language.ts'
import type { UiLanguage } from './ui-language.ts'
import { chat } from './ui-copy/chat.ts'
import { connectors } from './ui-copy/connectors.ts'
import { diagnostics } from './ui-copy/diagnostics.ts'
import { documents } from './ui-copy/documents.ts'
import { files } from './ui-copy/files.ts'
import { git } from './ui-copy/git.ts'
import { memory } from './ui-copy/memory.ts'
import { plugins } from './ui-copy/plugins.ts'
import { punctuation } from './ui-copy/punctuation.ts'
import { services } from './ui-copy/services.ts'
import { settings } from './ui-copy/settings.ts'
import { simplified } from './ui-copy/simplified.ts'
import { usage } from './ui-copy/usage.ts'
import { worktree } from './ui-copy/worktree.ts'

const rows = [...chat, ...connectors, ...diagnostics, ...documents, ...files, ...git, ...memory, ...plugins, ...punctuation, ...services, ...settings, ...usage, ...worktree] as const
export type UiKey = (typeof rows)[number][0]

/** Each row defines one key in all three languages. The original wording is its stable identifier. */
export const uiCopy: Record<UiLanguage, ReadonlyMap<string, string>> = {
  'zh-CN': new Map(rows.map(([key]) => [key, key])),
  'zh-Hant': new Map(rows.map(([key, text]) => [key, text])),
  en: new Map(rows.map(([key, , text]) => [key, text]))
}

/**
 * 简体中文 for texts whose original wording is English (ui-copy/simplified.ts). The default
 * language is the original wording, which is what code, tools, models, logs and files get; so a
 * reader of 简体中文 was shown those texts in English. What is looked up for a person to read
 * (`readByPerson`) is put into these words. Everything else reads as it always did.
 */
export const uiSimplified: ReadonlyMap<string, string> = new Map(simplified)

let selected: UiLanguage = DEFAULT_UI_LANGUAGE
const listeners = new Set<() => void>()
let language = () => selected
/** Whether what is looked up just now is for a person to read. Nowhere, until somebody says so. */
let readByPerson = (): boolean => false
export const currentUiLanguage = (): UiLanguage => language()

/**
 * The main process supplies a request-scoped source to keep model and storage work in the original
 * language. `person` says whether a person is to read what is looked up just now: the work the
 * page asked for, and none of the model's.
 */
export function useUiLanguageSource(source: () => UiLanguage, person: () => boolean = () => false): void {
  language = source
  readByPerson = person
}

/** The page says so once, as it starts: whatever it looks up is for the person in front of it. */
export function presentUiText(): void {
  readByPerson = () => true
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
  const id = currentUiLanguage()
  return (id === DEFAULT_UI_LANGUAGE && readByPerson() ? uiSimplified.get(key) : undefined) ?? uiCopy[id].get(key) ?? key
}

export function ui(key: UiKey, ...values: unknown[]): string {
  const text = uiTemplate(key)
  return values.length ? text.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)])) : text
}
