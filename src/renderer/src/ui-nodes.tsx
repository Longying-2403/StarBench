// Interface sentences that include React children keep their links, emphasis and accessible controls in each language.
import { Fragment, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { currentUiLanguage, subscribeUiLanguage, uiTemplate } from '../../shared/ui-text.ts'
import type { UiKey } from '../../shared/ui-text.ts'

export const useUiLanguage = () => useSyncExternalStore(subscribeUiLanguage, currentUiLanguage)

export function uiNodes(key: UiKey, ...children: ReactNode[]): ReactNode {
  return uiTemplate(key).split(/\{(\d+)\}/).map((part, index) =>
    index % 2 === 0 ? part : <Fragment key={part}>{children[Number(part)]}</Fragment>
  )
}
