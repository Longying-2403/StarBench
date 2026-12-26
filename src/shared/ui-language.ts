/** Interface languages, named as their readers know them in the settings menu. */
export const UI_LANGUAGES = [
  { id: 'zh-CN', name: '简体中文' },
  { id: 'zh-Hant', name: '繁體中文' },
  { id: 'en', name: 'English' }
] as const

export type UiLanguage = (typeof UI_LANGUAGES)[number]['id']
/** The language the app's own texts were first written in, and that of settings which name none. */
export const DEFAULT_UI_LANGUAGE = 'zh-CN' satisfies UiLanguage

export const isUiLanguage = (value: unknown): value is UiLanguage => UI_LANGUAGES.some(({ id }) => id === value)

/**
 * The interface language of a first start, when nobody has chosen one: of the languages the system
 * is set to, in the person's own order, the first that the app has, and English where it has none
 * of them. Chinese goes by its script; a tag without one means the script of its region.
 */
export function languageFor(tags: readonly string[]): UiLanguage {
  for (const tag of tags) {
    let locale: Intl.Locale
    try {
      locale = new Intl.Locale(tag).maximize()
    } catch {
      // No language's tag, such as the "C" of a Linux system.
      continue
    }
    if (locale.script === 'Hant') return 'zh-Hant'
    if (locale.script === 'Hans') return 'zh-CN'
    if (locale.language === 'en') return 'en'
  }
  return 'en'
}

/**
 * The page draws before it has the settings, so its window is opened with the language: the main
 * process puts it among the arguments of the page's process, and the preload takes it from there.
 */
const OPENED_IN = '--starbench-language='
export const openIn = (language: UiLanguage): string => OPENED_IN + language
export function openedIn(argv: readonly string[]): UiLanguage {
  const language = argv.find((argument) => argument.startsWith(OPENED_IN))?.slice(OPENED_IN.length)
  return isUiLanguage(language) ? language : DEFAULT_UI_LANGUAGE
}
