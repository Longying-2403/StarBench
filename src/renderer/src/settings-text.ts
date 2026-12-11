// The words used by the settings page and its navigation, in each interface language.

import type { UiLanguage } from '../../shared/ui-language.ts'

const simplifiedChinese = {
  title: '设置',
  back: '返回对话',
  sections: '设置的分页',
  language: '界面语言',
  translationNote: '内置 Skill 的说明和内置插件“调试面板”目前只有简体中文。',
  tabs: {
    model: '模型',
    usage: '用量',
    general: '通用',
    appearance: '外观',
    about: '关于'
  }
}

export const SETTINGS_TEXT: Record<UiLanguage, typeof simplifiedChinese> = {
  'zh-CN': simplifiedChinese,
  'zh-Hant': {
    title: '設定',
    back: '返回對話',
    sections: '設定分頁',
    language: '介面語言',
    translationNote: '內建 Skill 的說明和內建外掛程式「调试面板」目前只有簡體中文。',
    tabs: {
      model: '模型',
      usage: '使用量',
      general: '一般',
      appearance: '外觀',
      about: '關於'
    }
  },
  en: {
    title: 'Settings',
    back: 'Back to chat',
    sections: 'Settings sections',
    language: 'Interface language',
    translationNote: 'The built-in plugin “调试面板” and the descriptions of built-in Skills are available only in Simplified Chinese.',
    tabs: {
      model: 'Models',
      usage: 'Usage',
      general: 'General',
      appearance: 'Appearance',
      about: 'About'
    }
  }
}
