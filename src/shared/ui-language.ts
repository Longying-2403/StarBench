/** Interface languages, named as their readers know them in the settings menu. */
export const UI_LANGUAGES = [
  { id: 'zh-CN', name: '简体中文' },
  { id: 'zh-Hant', name: '繁體中文' },
  { id: 'en', name: 'English' }
] as const

export type UiLanguage = (typeof UI_LANGUAGES)[number]['id']
export const DEFAULT_UI_LANGUAGE = 'zh-CN' satisfies UiLanguage

export const isUiLanguage = (value: unknown): value is UiLanguage => UI_LANGUAGES.some(({ id }) => id === value)
