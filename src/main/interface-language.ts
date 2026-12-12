// Tool calls and background work use the original language. Only operations requested by the interface enter this scope.
import { AsyncLocalStorage } from 'node:async_hooks'
import { DEFAULT_UI_LANGUAGE } from '../shared/ui-language.ts'
import type { UiLanguage } from '../shared/ui-language.ts'
import { useUiLanguageSource } from '../shared/ui-text.ts'

const presentation = new AsyncLocalStorage<boolean>()
let selected: UiLanguage = DEFAULT_UI_LANGUAGE
export function installInterfaceLanguage(): void {
  // A person reads only what the interface asked for: there, 简体中文 has words of its own for texts written in English (ui-text.ts).
  useUiLanguageSource(() => presentation.getStore() ? selected : DEFAULT_UI_LANGUAGE, () => presentation.getStore() === true)
}

export function setInterfaceLanguage(language: UiLanguage): void {
  selected = language
}

export const forInterface = <T>(read: () => T): T => presentation.run(true, read)
export const forModel = <T>(work: () => T): T => presentation.run(false, work)

/** App-authored errors keep stable original wording for code and tools, and a presentation for the person. */
export class InterfaceError extends Error {
  readonly describe: () => string

  constructor(describe: () => string) {
    super(forModel(describe))
    this.describe = describe
  }
}

export const errorForPage = (error: unknown): unknown => error instanceof InterfaceError ? new Error(forInterface(error.describe)) : error
