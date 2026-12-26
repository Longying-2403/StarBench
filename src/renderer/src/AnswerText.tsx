import { Children, createContext, isValidElement, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentProps, MouseEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import dos from 'highlight.js/lib/languages/dos'
import powershell from 'highlight.js/lib/languages/powershell'
import { common } from 'lowlight'
import Markdown, { defaultUrlTransform } from 'react-markdown'
import type { Components, Options } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import { remarkAddressEnds } from '../../shared/address-end.ts'
import { CITED_ELEMENT, markCited } from '../../shared/cited.ts'
import type { Cited } from '../../shared/cited.ts'
import { githubCommit, isCommitHash, linkGitHubRefs, onGitHub } from '../../shared/github.ts'
import type { GitHubRepo, MarkdownNode } from '../../shared/github.ts'
import { hiddenInAnswer, markHiddenInAnswer } from '../../shared/hidden-chars.ts'
import type { PageNode } from '../../shared/hidden-chars.ts'
import { fetchablePicture, namesFile, webAddress, webPlace, writtenAddress } from '../../shared/links.ts'
import type { ImagePreview, OpenOutcome } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { CitedMark, CitedPages } from './Cited.tsx'
import { FileAtLine } from './FileAtLine.tsx'
import { CheckIcon, CopyIcon, GitHubIcon, WarningIcon } from './icons.tsx'
import { openWebLink } from './LinkAsk.tsx'
import { useTrustCount } from './trust-count.ts'
import { useUiLanguage } from './ui-nodes.tsx'

const api = window.harness

/** The folder of the conversation: where the files that an answer names are looked for. */
const Workspace = createContext('')

/**
 * Addresses of files are let through as they are written. The page never goes to one: it asks
 * the main process for the file, which looks no further than the folder of the conversation.
 * The usual check would empty "C:\out\chart.png", whose drive letter it takes for a scheme.
 */
const keepFiles = (url: string): string => (namesFile(url) ? url : defaultUrlTransform(url))

const OPEN_PROBLEMS: Record<Extract<OpenOutcome, { ok: false }>['reason'], string> = {
  get missing() { return ui('找不到这个文件') },
  get outside() { return ui('不在工作文件夹里，无法打开') },
  get moved() { return ui('工作文件夹现在通向别处，没有打开') },
  get elsewhere() { return ui('路径里有名字以点、空格或 .{…} 结尾，Windows 可能会找到别的文件，没有打开') },
  get redirected() { return ui('可能会让 Windows 找到别的文件，没有打开') },
  get remote() { return ui('在另一台电脑上，没有打开') },
  get failed() { return ui('系统没能打开它') }
}

/**
 * What is said of a file that was not opened: beside a link to it, and of a file put with a message
 * (App.tsx). A `desktop.ini` is told by its path: it is mostly hidden, and so hard to find.
 */
export const problemWith = (outcome: Extract<OpenOutcome, { ok: false }>): string =>
  `${outcome.reason === 'redirected' ? `${outcome.detail ?? 'desktop.ini'} ` : ''}${OPEN_PROBLEMS[outcome.reason]}`

/**
 * A link to a file in the workspace. Pressing it opens the file with the program the system has
 * for it, or points it out in its folder when it is of a kind that opening might run. What went
 * wrong is said beside the link.
 */
function FileLink({ address, title, children }: { address: string; title?: string; children: ReactNode }) {
  const workspace = useContext(Workspace)
  const [problem, setProblem] = useState('')
  // A text file a link names at a line of it, shown in the window at that line (FileAtLine.tsx, D11).
  const [shown, setShown] = useState<{ name: string; text: string; line: number } | null>(null)
  const close = useCallback(() => setShown(null), [])
  const open = (): void => {
    setProblem('')
    api.openFile(workspace, address).then(
      (outcome) => {
        if (outcome.ok && outcome.how === 'shown') setShown({ name: outcome.name, text: outcome.text, line: outcome.line })
        setProblem(outcome.ok ? '' : problemWith(outcome))
      },
      () => setProblem(OPEN_PROBLEMS.failed)
    )
  }
  return (
    <>
      {/* No href: there is no address the window itself could go to. */}
      <a
        className="file-link"
        role="link"
        tabIndex={0}
        data-tip={title ?? ui('打开 {0}', writtenAddress(address))}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === 'Enter') open()
        }}
      >
        {children}
      </a>
      {problem && (
        <span className="file-note" role="status">
          {ui('（{0}）', problem)}
        </span>
      )}
      {/* Over the whole window, not inside the answer, whatever frames the answer. */}
      {shown && createPortal(<FileAtLine name={shown.name} text={shown.text} line={shown.line} onClose={close} />, document.body)}
    </>
  )
}

function AnswerLink({ href, title, children }: ComponentProps<'a'>) {
  if (href && namesFile(href)) {
    return (
      <FileLink address={href} title={title}>
        {children}
      </FileLink>
    )
  }
  const address = href ? webAddress(href) : undefined
  const place = address ? webPlace(address) : null
  // An address that is no page on the web (mail, and the like) stays as it was: the window goes
  // nowhere, and the main process opens nothing but pages.
  if (!place) {
    return (
      <a href={address} data-tip={title && address ? `${title}\n${address}` : (address ?? title)} target="_blank" rel="noreferrer">
        {children}
      </a>
    )
  }
  // A page on the web. The window has no status bar to show where a link leads, and the words of
  // an answer can say anything: pointing at a link shows its whole address, and pressing it asks
  // before the browser goes there (LinkAsk.tsx). It has no href, so that nothing follows it but
  // that question: not a press of the wheel, and not a press with a key held down.
  const follow = (): void => openWebLink(place.address)
  const toGitHub = onGitHub(place.address)
  // The hash of a commit, as GitHub itself shows one: small, in the letters of code, in a frame.
  const hash = toGitHub && githubCommit(place.address) !== null && isCommitHash(wordsOf(children).trim())
  return (
    <a
      className={toGitHub ? (hash ? 'web-link github-link github-commit' : 'web-link github-link') : 'web-link'}
      role="link"
      tabIndex={0}
      data-tip={title ? `${title}\n${place.address}` : place.address}
      onClick={follow}
      onKeyDown={(e) => {
        if (e.key === 'Enter') follow()
      }}
    >
      {toGitHub && <GitHubIcon />}
      {children}
    </a>
  )
}

/** The words that something drawn is made of, without what they are dressed in. */
function wordsOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(wordsOf).join('')
  return isValidElement<{ children?: ReactNode }>(node) ? wordsOf(node.props.children) : ''
}

/** The languages code is coloured in: the usual ones, and three more that commands for this computer come in. */
const LANGUAGES = { ...common, dockerfile, dos, powershell }

/** The name of the language a block of code was said to be in ("```bash"), as it was written; undefined where none was said. */
function languageOf(children: ReactNode): string | undefined {
  for (const child of Children.toArray(children)) {
    if (!isValidElement<{ className?: string }>(child)) continue
    const named = /(?:^|\s)language-(\S+)/.exec(child.props.className ?? '')
    if (named) return named[1]
  }
  return undefined
}

/**
 * Code that an answer sets apart, a command to run or a piece of a file: in a frame of its own
 * with the name of its language on top and a button that copies it, coloured by what each word is
 * (rehype-highlight; the colours are the app's, in styles.css). A long line is scrolled sideways,
 * not broken: a command is copied as it stands.
 */
function CodeWindow({ children, node: _node, ...rest }: ComponentProps<'pre'> & { node?: unknown }) {
  const body = useRef<HTMLPreElement>(null)
  const [copied, setCopied] = useState(false)
  // What 复制 takes is the code as it was written, with the characters that do not show (D24): said beside it.
  const hidden = hiddenInAnswer(wordsOf(children)).length
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])
  const copy = (): void => {
    // As it reads on the page, without the line end the block closes with.
    const text = (body.current?.textContent ?? '').replace(/\n$/, '')
    navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false)
    )
  }
  return (
    <div className="code-window">
      <div className="code-head">
        <span className="code-language">{languageOf(children) ?? ui('代码')}</span>
        {hidden > 0 && (
          <span className="code-hidden" data-tip={ui('复制时这些字符会原样带上，贴到别处时可能和这里看到的不一样。')}>
            <WarningIcon />
            {ui('这段里有 {0} 个看不见的字符', hidden)}
          </span>
        )}
        <button type="button" className="code-copy" onClick={copy}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? ui('已复制') : ui('复制')}
        </button>
      </div>
      <pre ref={body} {...rest}>
        {children}
      </pre>
    </div>
  )
}

/**
 * The repository on GitHub each workspace is a clone of, as the main process told it: asked once
 * for a folder, by however many answers, and again once the person has said yes to a folder
 * (`at`, see trust-count.ts), as it may have told of none because they had not.
 */
const repos = new Map<string, { at: number; told: Promise<GitHubRepo | null> }>()

function useGitHubRepo(workspace: string): GitHubRepo | null {
  const [repo, setRepo] = useState<GitHubRepo | null>(null)
  const trusted = useTrustCount()
  useEffect(() => {
    let current = true
    setRepo(null)
    if (!workspace) return
    let known = repos.get(workspace)
    if (known?.at !== trusted) {
      known = { at: trusted, told: api.githubRepo(workspace).catch(() => null) }
      repos.set(workspace, known)
    }
    void known.told.then((found) => current && setRepo(found))
    return () => {
      current = false
    }
  }, [workspace, trusted])
  return repo
}

/** For the Markdown reader: makes links of the words that name something on GitHub (shared/github.ts). */
function remarkGitHubRefs(repo: GitHubRepo | null) {
  return (tree: MarkdownNode): void => linkGitHubRefs(tree, repo)
}

/** For the Markdown reader: puts the numbers of the answer's sources behind the words that rest on them (shared/cited.ts). */
function remarkCited(cited: Cited | undefined) {
  return (tree: MarkdownNode, file: unknown): void => {
    if (cited) markCited(tree, String(file), cited)
  }
}

/** For the Markdown reader: marks each character of the answer that would not show, in its words and its code alike (shared/hidden-chars.ts, D24). */
function rehypeHiddenMarks() {
  return (tree: PageNode): void => markHiddenInAnswer(tree, ui('看不见的字符'))
}

/**
 * A picture from the web. It is fetched when the person asks for it and never by itself. An
 * address is something an answer can be led to write, by a file or a page the model read, with
 * whatever it was told to give away put into it; fetching the picture would hand that over. So
 * the address is shown whole, to be judged before the press.
 */
function WebImage({ address, alt, title }: { address: string; alt: string; title?: string }) {
  const [state, setState] = useState<'waiting' | 'shown' | 'failed'>('waiting')
  if (state === 'shown') {
    return <img className="answer-image" src={address} alt={alt} data-tip={title ?? address} referrerPolicy="no-referrer" onError={() => setState('failed')} />
  }
  if (state === 'failed' || !fetchablePicture(address)) {
    return (
      <span className="file-note" role="status" data-tip={alt}>
        {state === 'failed' ? ui('网络图片加载失败：') : ui('只加载 https 地址的图片：')}
        {address}
      </span>
    )
  }
  return (
    <button
      type="button"
      className="web-image"
      data-tip={ui('点击后从网络加载这张图片')}
      onClick={(e) => {
        // Inside a link the press asks for the picture, and does not follow the link yet.
        e.preventDefault()
        e.stopPropagation()
        setState('shown')
      }}
    >
      <span>{alt ? ui('网络图片“{0}”，点击加载', alt) : ui('网络图片，点击加载')}</span>
      <span className="web-image-address">{address}</span>
    </button>
  )
}

type Shown = ImagePreview | { ok: false; reason: 'loading' | 'unreadable' }

/**
 * A picture in the workspace, read by the main process when the answer first shows it. Pressing
 * it opens the file itself. A picture that cannot be shown leaves a line saying why.
 */
function FileImage({ address, alt, title }: { address: string; alt: string; title?: string }) {
  const workspace = useContext(Workspace)
  const [shown, setShown] = useState<Shown>({ ok: false, reason: 'loading' })
  /** Counts the times it was asked for anew. */
  const [again, setAgain] = useState(0)
  useEffect(() => {
    let current = true
    setShown({ ok: false, reason: 'loading' })
    api.readImage(workspace, address).then(
      (preview) => current && setShown(preview),
      () => current && setShown({ ok: false, reason: 'unreadable' })
    )
    return () => {
      current = false
    }
  }, [workspace, address, again])
  // Left out because the workspace leads somewhere else by now, it is asked for anew once the
  // person has said yes to a folder, which may be that one.
  const trusted = useTrustCount()
  const moved = useRef(false)
  moved.current = !shown.ok && shown.reason === 'moved'
  useEffect(() => {
    if (moved.current) setAgain((n) => n + 1)
  }, [trusted])

  const name = writtenAddress(address)
  if (shown.ok) {
    const open = (e: MouseEvent<HTMLElement>): void => {
      // A picture that is itself a link leads where the link says.
      if (e.currentTarget.closest('a')) return
      void api.openFile(workspace, address)
    }
    return (
      <button type="button" className="answer-image-open" data-tip={title ?? ui('{0}（点击用默认程序打开）', name)} onClick={open}>
        <img className="answer-image" src={shown.url} alt={alt} />
      </button>
    )
  }
  if (shown.reason === 'loading') return <span className="file-note">{ui('正在载入图片…')}</span>
  // Too large to show here, or of a kind the page cannot draw: the file can still be opened.
  if (shown.reason === 'too-large' || shown.reason === 'not-image') {
    return (
      <span className="file-note" data-tip={alt}>
        {shown.reason === 'too-large' ? ui('图片超过 20 MB，这里不预览：') : ui('这种文件无法在这里预览：')}
        <FileLink address={address}>{name}</FileLink>
      </span>
    )
  }
  const why = { missing: ui('找不到图片'), outside: ui('图片不在工作文件夹里'), moved: ui('工作文件夹现在通向别处，没有载入图片'), unreadable: ui('图片读取失败') }[shown.reason]
  return (
    <span className="file-note" role="status" data-tip={alt}>
      {ui('{0}：{1}', why, name)}
    </span>
  )
}

function AnswerImage({ src, alt, title }: ComponentProps<'img'>) {
  if (typeof src !== 'string' || !src) return <>{alt}</>
  if (namesFile(src)) return <FileImage address={src} alt={alt ?? ''} title={title} />
  return <WebImage address={webAddress(src)} alt={alt ?? ''} title={title} />
}

// Kept from one drawing to the next: with new ones every time, each picture would be read again
// at every word of an answer that is still being written.
const COMPONENTS: Components = { a: AnswerLink, img: AnswerImage, pre: CodeWindow, [CITED_ELEMENT]: CitedMark }
// Code is coloured only in the language it says it is in: a guess at an unnamed one colours plain text.
// Then what would not show is marked, in the coloured code as well.
const COLOURS: Options['rehypePlugins'] = [[rehypeHighlight, { languages: LANGUAGES }], rehypeHiddenMarks]

const NO_PAGES: Cited['pages'] = []

/**
 * The text of an answer, as Markdown. Pictures and links that name a file in `workspace` show
 * and open that file; a link to the web asks before it is followed; words that name a pull
 * request or a commit of the repository the workspace is a clone of become links to it. What it
 * cites is named by numbers in it. An answer that has not changed is not read again when another
 * one grows.
 */
export const AnswerText = memo(function AnswerText({ text, workspace, cited }: { text: string; workspace: string; cited?: Cited }) {
  useUiLanguage()
  const repo = useGitHubRepo(workspace)
  // The numbers first, while each word still says where in the text it stands. Then the links to
  // GitHub, after the reader has made links of the addresses written out, which are left alone.
  const plugins = useMemo((): Options['remarkPlugins'] => [remarkGfm, remarkAddressEnds, [remarkCited, cited], [remarkGitHubRefs, repo]], [repo, cited])
  return (
    <div className="markdown">
      <Workspace.Provider value={workspace}>
        <CitedPages.Provider value={cited?.pages ?? NO_PAGES}>
          <Markdown remarkPlugins={plugins} rehypePlugins={COLOURS} urlTransform={keepFiles} components={COMPONENTS}>
            {text}
          </Markdown>
        </CitedPages.Provider>
      </Workspace.Provider>
    </div>
  )
})
