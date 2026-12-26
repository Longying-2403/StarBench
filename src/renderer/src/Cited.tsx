import { createContext, useContext } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { citedPlace } from '../../shared/cited.ts'
import type { Cited, CitedPage } from '../../shared/cited.ts'
import { webPlace } from '../../shared/links.ts'
import { ui } from '../../shared/ui-text.ts'
import { ChevronRightIcon, GlobeIcon } from './icons.tsx'
import { openWebLink } from './LinkAsk.tsx'

/** The pages that the numbers of an answer stand for. */
export const CitedPages = createContext<readonly CitedPage[]>([])

/** Ties a number to the word before it, so that no line begins with one. It has no width and is no part of the answer. */
const JOINER = String.fromCharCode(0x2060)

/**
 * What leads to a source, its number or its title. As every link of an answer to the web it says
 * where it leads when pointed at, and asks before the browser goes there (LinkAsk.tsx); it has no
 * href, so that nothing follows it but that question. A source that leads nowhere is no link.
 */
function SourceLink({ page, className, label, children }: { page: CitedPage; className: string; label?: string; children: ReactNode }) {
  const place = citedPlace(page)
  const tip = [page.title, place ? place.address : ui('没有可以打开的网址')].filter(Boolean).join('\n')
  if (!place) {
    return (
      <span className={className} aria-label={label} data-tip={tip}>
        {children}
      </span>
    )
  }
  const follow = (): void => openWebLink(place.address, 'page')
  return (
    <a
      className={`${className} web-link`}
      role="link"
      tabIndex={0}
      aria-label={label}
      data-tip={tip}
      onClick={follow}
      onKeyDown={(e) => {
        if (e.key === 'Enter') follow()
      }}
    >
      {children}
    </a>
  )
}

/** What a source is called: its title, or its site where it has none. */
const nameOf = (page: CitedPage): string => page.title ?? (page.url ? webPlace(page.url)?.host : undefined) ?? ui('没有标题')

/** A number in an answer: the source of the words before it, and what its distance to the words around it goes by (shared/cited.ts). */
export function CitedMark({ 'data-page': index, 'data-near': near, 'data-apart': apart }: ComponentProps<'cite'> & { 'data-page'?: unknown; 'data-near'?: ''; 'data-apart'?: '' }) {
  const page = useContext(CitedPages)[Number(index)]
  if (!page) return null
  const number = Number(index) + 1
  return (
    <span className="cited-mark" data-near={near} data-apart={apart}>
      {JOINER}
      <SourceLink page={page} className="cited-number" label={ui('来源 {0}：{1}', number, nameOf(page))}>
        {number}
      </SourceLink>
    </span>
  )
}

/** The sources of an answer, under it: how many there are, and, opened, each by its number with its title and its site. */
export function CitedList({ cited }: { cited: Cited }) {
  return (
    <details className="cited">
      <summary>
        <GlobeIcon />
        {ui('{0} 个来源', cited.pages.length)}
        <ChevronRightIcon />
      </summary>
      <ol>
        {cited.pages.map((page, i) => {
          const site = citedPlace(page)?.host
          return (
            <li key={i}>
              <span className="cited-number">{i + 1}</span>
              <span>
                <SourceLink page={page} className="cited-title">
                  {nameOf(page)}
                </SourceLink>
                {/* Not said twice of a page without a title, which goes by its site. */}
                {(page.title || !site) && <span className="cited-site">{site ?? ui('没有可以打开的网址')}</span>}
              </span>
            </li>
          )
        })}
      </ol>
    </details>
  )
}
