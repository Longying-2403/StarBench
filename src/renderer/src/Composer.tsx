import { Fragment, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { KeyboardEvent } from 'react'
import { HEAD_BYTES, MAX_ATTACHMENTS, MAX_IMAGE_FILE_BYTES, onlyPlaceReaches, readDropped } from '../../shared/attachments.ts'
import type { Attachment, AttachmentsRead, FileAttachment } from '../../shared/attachments.ts'
import { filesIn } from '../../shared/interject.ts'
import type { PermissionMode } from '../../shared/permissions.ts'
import { SEND_KEYS, keysInText, sendsMessage } from '../../shared/shortcuts.ts'
import type { ModelInfo, ReasoningEffort, Settings, SkillInfo, WaitingShown } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { AttachmentRow, attachable, largeText, problemsText } from './Attachments.tsx'
import { hasDocument } from '../../shared/documents.ts'
import { DocumentPicker, isSource, originalMode } from './DocumentPreview.tsx'
import { ModeMenu } from './ModeMenu.tsx'
import { draftWith, filesWith, pickedWith } from './box-back.ts'
import { ModelControl } from './ModelControl.tsx'
import { PlusMenu } from './PlusMenu.tsx'
import { placeNews, placeNotice } from './place-notice.ts'
import { notify } from './Toasts.tsx'
import { WaitingStrip } from './Waiting.tsx'
import { EnterIcon, StopIcon } from './icons.tsx'
import { errorText, isMac, roomStyle, usePopupPlace } from './util.ts'
import type { Left } from './views.ts'

const api = window.harness
/** The notice that the message waits for its files: one, however often it is sent meanwhile. */
const ADDING = 'files-adding'

/**
 * The files of a drop or a paste, each with whether it is a folder. A folder comes as a file of its
 * own that cannot be read, and only the entries of the event, while it lasts, tell it from one.
 */
function droppedFiles(data: DataTransfer): { file: File; folder: boolean }[] {
  const entries = [...data.items].filter((item) => item.kind === 'file').map((item) => item.webkitGetAsEntry?.() ?? null)
  // The entries stand in the order of the files; where their number differs, nothing is told by them.
  return [...data.files].map((file, i) => ({ file, folder: entries.length === data.files.length && entries[i]?.isDirectory === true }))
}

/** A message that was not sent after all. */
export interface Returned {
  text: string
  skill?: string
  attachments: Attachment[]
}

/**
 * The message box: the text, with the files put with it above it, and under it a row of what
 * belongs to the message being written. At the left the "+" for adding files and picking a skill
 * (typing "/" finds a skill too) and what the model may do without asking; at the right the model
 * with its thinking effort, and the send button. While the conversation is at work the box sends
 * all the same (插话): what is sent then waits above the text for the model to finish the step it
 * is at (Waiting.tsx), and the stop stands beside the send button.
 */
export function Composer({
  blocked,
  running,
  settings,
  modelInfo,
  mode,
  conversation,
  onModeChange,
  onEffortChange,
  onFastChange,
  onWebSearchChange,
  onSelectModel,
  onOpenSettings,
  returned,
  onReturnedTaken,
  waiting,
  canSayNow,
  saidLater,
  left,
  onSend,
  onInterject,
  onWithdraw,
  onSayNow,
  onSendLeft,
  onBackLeft,
  onStop
}: {
  /** Why sending is impossible right now; empty when it is possible. */
  blocked: string
  running: boolean
  /** Null until the settings have been read. */
  settings: Settings | null
  /** What the service says about the current model, once known. */
  modelInfo: ModelInfo | null
  /** What the model may do in this conversation without asking. */
  mode: PermissionMode
  /** The conversation on the page: its id, or empty for a new chat. */
  conversation: string
  onModeChange: (mode: PermissionMode) => void
  onEffortChange: (effort: ReasoningEffort) => void
  onFastChange: (on: boolean) => void
  onWebSearchChange: (on: boolean) => void
  onSelectModel: (providerId: string, model: string) => void
  onOpenSettings: () => void
  /** The messages that go back into the box and are not in it yet, oldest first. Each is a thing of its own, however alike two are. */
  returned: readonly Returned[]
  /** The box holds these now: they are on their way no longer. */
  onReturnedTaken: (taken: readonly Returned[]) => void
  /** What the person sent into the conversation while it was at work, and the model has not been handed yet: of its files the names alone. */
  waiting: readonly WaitingShown[]
  /** Whether what waits can go to the model at once (立即发送). */
  canSayNow: boolean
  /** Whether a message sent into the turn at work goes only once it is over: another model was picked than the one at work. */
  saidLater: boolean
  /** What was handed to nobody when the work ended. */
  left: Left | undefined
  onSend: (text: string, skill: string | undefined, attachments: Attachment[]) => void
  /** Sends into the conversation at work (插话). False where that cannot be done just now: the box keeps what was written. */
  onInterject: (text: string, attachments: Attachment[]) => boolean
  /** Takes one back that still waits. */
  onWithdraw: (id: string) => void
  /** 立即发送: what waits goes to the model now, which is cut short in what it is at. */
  onSayNow: () => void
  /** Sends what was left; and takes it back into the box, all of it or the message of this name. */
  onSendLeft: () => void
  onBackLeft: (id?: string) => void
  onStop: () => void
}) {
  const [draft, setDraft] = useState('')
  const [skills, setSkills] = useState<SkillInfo[]>([])
  const [picked, setPicked] = useState<string | null>(null)
  /** The files put with the message being written. */
  const [files, setFiles] = useState<Attachment[]>([])
  const [previewId, setPreviewId] = useState('')
  const sources = files.filter(isSource)
  const preview = sources.find((f) => f.sourceId === previewId)
  const limited = files.some(hasDocument)
  const previousSources = useRef<string[]>([])
  useEffect(() => {
    const ids = files.filter(isSource).map((f) => f.sourceId)
    for (const id of previousSources.current) if (!ids.includes(id)) void api.releaseDocument(id)
    previousSources.current = ids
  }, [files])
  useEffect(() => () => {
    for (const id of previousSources.current) void api.releaseDocument(id)
  }, [])
  /** Files are being held over the box, about to be dropped on it. */
  const [dropping, setDropping] = useState(false)
  /** The draft for which Escape closed the "/" menu, so it stays closed until the text changes. */
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  /** How many files the message holds, for the reading that ends later than the press that began it. */
  const held = useRef(0)
  held.current = files.length
  /**
   * How many times files are being put with the message just now (pasted, dropped or picked),
   * counted from the press itself (A31): the message waits for them. Sent meanwhile, it went
   * without them; and in the moment they came in, before the box was drawn again, sending emptied
   * the box of them as well, and they were nowhere.
   */
  const adding = useRef(0)
  /**
   * The files of the message the person was told reach the model in use only by their place: told
   * as they are put with it, and told again where another model, picked before it goes, makes it so
   * (place-notice.ts). Judged by the model the message would go to now, the one in use.
   */
  const toldPlace = useRef(new Set<Attachment>())
  const provider = settings?.providers.find((p) => p.id === settings.activeProviderId)
  const providerKey = provider ? `${provider.kind}\n${provider.baseURL}\n${provider.auth ?? ''}` : ''
  useEffect(() => {
    // Documents with a preview control already show their current mode next to the filename.
    const fresh = placeNews(files.filter((f) => !isSource(f)), provider, toldPlace.current)
    if (fresh.length) notify(() => ({ kind: 'warning', ...placeNotice(fresh) }))
  }, [files, providerKey])

  // "/name" with nothing after it is a skill search; "/usr/bin is missing" is an ordinary message.
  const slash = /^\/([\w-]*)$/.exec(draft)
  const slashOpen = slash !== null && dismissed !== draft
  const visible = !blocked && slashOpen
  const filter = slashOpen ? slash[1].toLowerCase() : ''
  const found = visible ? skills.filter((s) => s.name.toLowerCase().includes(filter)) : []
  // The commands (skills only the person picks, such as the memory's) first, then the skills, each under a heading.
  const matches = [...found.filter((s) => s.userOnly), ...found.filter((s) => !s.userOnly)]
  const headingAt = (index: number): string | null => {
    if (!matches.some((s) => s.userOnly)) return null
    if (index === 0) return matches[0].userOnly ? ui('指令') : 'Skills'
    return matches[index - 1].userOnly && !matches[index].userOnly ? 'Skills' : null
  }
  const activeIndex = Math.min(active, Math.max(matches.length - 1, 0))
  /** What the Enter key does here (设置 → 通用), and what sends the message: Enter, or Ctrl+Enter where Enter makes a new line. */
  const enter = settings?.enterKey ?? 'send'
  const sendKeys = enter === 'send' ? 'Enter' : keysInText(SEND_KEYS, isMac)
  // What the send button says of a message sent into a turn at work (插话): where it goes, which is another place once another model was picked.
  const sayTip = saidLater ? ui('插话（{0}）：已换模型，这一轮结束后发给新选的模型', sendKeys) : ui('插话（{0}）：模型做完这一步就会看到', sendKeys)

  // Below the box while it sits in the middle of a new chat and the whole menu fits there, above
  // it once it is at the bottom. `.skill-menu` is 300px at its tallest and sits 6px from the box.
  const menuPlace = usePopupPlace(visible, areaRef, 300, 6)

  /** Those that came back and are in the box by now, or about to be: each goes in once, however often the list is told again. */
  const inBox = useRef(new WeakSet<Returned>())
  /** Whether the box is still there for what goes into it a moment later. */
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  // A message that was not sent after all is put back as it was, in front of what was typed since
  // (box-back.ts). One message carries so many files and no more: those that do not fit are named
  // to the person, and not dropped in silence. Where they ask for a message back themselves, it is
  // not taken back at all while its files do not fit (`roomFor`).
  //
  // In one step that is drawn at once (`flushSync`), and each from what the box holds just then.
  // A key sets the box to what it shows, and sending empties it: put in a moment later, what came
  // back would be set over by a key pressed or a message sent meanwhile, and the words were gone.
  // Not from within the effect itself, where nothing can be drawn at once: right after it, before
  // anything else happens in the page.
  useEffect(() => {
    const back = returned.filter((one) => !inBox.current.has(one))
    if (back.length === 0) return
    for (const one of back) inBox.current.add(one)
    queueMicrotask(() => {
      // No box any more: they stay on their way, for the one that comes after it.
      if (!here.current) {
        for (const one of back) inBox.current.delete(one)
        return
      }
      let lost: Attachment[] = []
      flushSync(() => {
        setDraft((now) => draftWith(now, back))
        setPicked((now) => pickedWith(now, back))
        setFiles((now) => {
          const next = filesWith(now, back, MAX_ATTACHMENTS)
          lost = next.lost
          return next.files
        })
      })
      onReturnedTaken(back)
      if (lost.length) {
        const names = lost.map((one) => one.name).join('、')
        notify(() => ({
          kind: 'warning',
          title: lost.length > 1 ? ui('有 {0} 个文件放不下', lost.length) : ui('有一个文件放不下'),
          text: ui('一条消息最多带 {0} 个文件。没有留在输入框里的：{1}', MAX_ATTACHMENTS, names)
        }))
      }
      inputRef.current?.focus()
    })
  }, [returned])
  /**
   * Whether the files of what the person takes back fit beside those in the box. Where they do
   * not, nothing is taken back and they are told why, and what they can do instead: it waits on,
   * or stays left, whole.
   */
  const roomFor = (more: number): boolean => {
    if (files.length + more <= MAX_ATTACHMENTS) return true
    notify(() => ({
      kind: 'warning',
      title: ui('没有收回'),
      text:
        // Too many for the box however empty it is: what several turns left behind, all at once.
        more > MAX_ATTACHMENTS
          ? ui('这些话一共带着 {0} 个文件，输入框最多放 {1} 个，放不下。可以一条一条收回，或者点“发送”，会分成几条发。', more, MAX_ATTACHMENTS)
          : ui('一条消息最多带 {0} 个文件。输入框里已经有 {1} 个，要收回的还带着 {2} 个，放不下。先把输入框里的发出去，或者去掉几个文件，再收回。', MAX_ATTACHMENTS, files.length, more)
    }))
    return false
  }

  // Read the list each time the menu opens: skills can be added while the app is running.
  useEffect(() => {
    if (visible) api.listSkills().then(setSkills, () => setSkills([]))
  }, [visible])

  useEffect(() => {
    if (visible) areaRef.current?.querySelector('.skill-option-active')?.scrollIntoView({ block: 'nearest' })
  }, [visible, activeIndex])

  const pick = (name: string): void => {
    setPicked(name)
    if (slashOpen) setDraft('')
    inputRef.current?.focus()
  }

  /**
   * Puts files that were read with the message, as far as they can go with one, and says of the
   * others why not. A text or a picture too large for its content to go is put with it all the
   * same, as a file whose place is told, and the person is told so.
   */
  const attach = async (reading: Promise<AttachmentsRead>): Promise<void> => {
    adding.current++
    try {
      const { files: more, problems } = await attachable(await reading, MAX_ATTACHMENTS - held.current)
      // Drawn at once: the message sent next goes by what the box holds now, these with it.
      if (more.length) flushSync(() => setFiles((now) => [...now, ...more].slice(0, MAX_ATTACHMENTS)))
      if (problems.length) notify(() => ({ kind: 'error', title: problems.length > 1 ? ui('{0} 个文件没有添加', problems.length) : ui('有一个文件没有添加'), text: problemsText(problems) }))
      const large = more.filter((file): file is FileAttachment => file.kind === 'file' && file.tooLarge !== undefined)
      if (large.length) notify(() => ({ kind: 'warning', title: large.length > 1 ? ui('{0} 个文件过大', large.length) : ui('文件过大'), text: largeText(large) }))
    } catch (err) {
      notify(() => ({ kind: 'error', title: ui('添加文件没有成功'), text: errorText(err) }))
    } finally {
      adding.current--
    }
    inputRef.current?.focus()
  }

  /**
   * Files dropped on the box or pasted into it: handed to the main process as their bytes, with
   * how large they are and where they lie, to be read the way picked ones are. One at a time, and
   * no more of them than the message has room for (`readDropped`).
   */
  const attachDropped = (dropped: { file: File; folder: boolean }[]): Promise<void> =>
    attach(
      readDropped(dropped, MAX_ATTACHMENTS - held.current, async (file) => {
        // One larger than any picture that is read whole is read only as far as it takes to tell what it is: its content does not go with the message.
        const data = await (file.size > MAX_IMAGE_FILE_BYTES ? file.slice(0, HEAD_BYTES) : file).arrayBuffer()
        return api.readAttachments([{ name: file.name, data, size: file.size, path: api.pathOf(file) }])
      })
    )

  const submit = (): void => {
    const text = draft.trim()
    if (blocked) return
    // Files are still being put with it: it is not sent yet, and the person is told why. Words and
    // files stay in the box, and go with the next press, once the files are in it.
    if (adding.current > 0) {
      notify(() => ({ kind: 'warning', key: ADDING, title: ui('还没有发送'), text: ui('文件还没添加好，等它们出现在输入框里再发送。') }))
      return
    }
    if (!text && files.length === 0) return
    if (preview) return
    if (running && limited) {
      notify(() => ({ kind: 'warning', title: ui('还没有发送'), text: ui('请等当前回复结束后再发送文件选段。') }))
      return
    }
    if (running) {
      // At work: what is sent now waits for the model to finish the step it is at (插话). A skill
      // is picked for a message that begins a turn, so one with a skill stays in the box.
      if (picked || !onInterject(text, files)) return
    } else onSend(text, picked ?? undefined, files)
    setDraft('')
    setPicked(null)
    setFiles([])
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    // While an IME is composing, Enter and the arrows belong to its candidate list.
    if (e.nativeEvent.isComposing) return
    if (visible) {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (slashOpen) setDismissed(draft)
        return
      }
      if (matches.length > 0) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          const step = e.key === 'ArrowDown' ? 1 : -1
          setActive((activeIndex + step + matches.length) % matches.length)
          return
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault()
          pick(matches[activeIndex].name)
          return
        }
      }
    }
    // What does not send is left to the box: a new line for Shift+Enter, and for Enter where it is set to make one.
    if (sendsMessage(e, enter, isMac)) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <div
      className="composer"
      ref={areaRef}
      data-dropping={dropping ? '' : undefined}
      // The whole card is the text box: a click on its padding puts the cursor in the text.
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        inputRef.current?.focus()
      }}
      // Files can be dropped anywhere on the card. Only files: text that is dragged goes where text goes.
      onDragOver={(e) => {
        if (blocked || !e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setDropping(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false)
      }}
      onDrop={(e) => {
        setDropping(false)
        if (blocked || e.dataTransfer.files.length === 0) return
        e.preventDefault()
        void attachDropped(droppedFiles(e.dataTransfer))
      }}
    >
      {visible && (
        <div className="skill-menu" id="skill-menu" role="listbox" aria-label="Skills" data-side={menuPlace.side} style={roomStyle(menuPlace)}>
          {matches.length === 0 ? (
            <div className="skill-empty">
              {skills.length === 0 ? ui('还没有 Skill。在“插件”页的 Skills 里可以打开文件夹添加。') : ui('没有匹配的 Skill')}
            </div>
          ) : (
            matches.map((skill, index) => (
              <Fragment key={skill.name}>
                {headingAt(index) && (
                  <div className="skill-group" role="presentation">
                    {headingAt(index)}
                  </div>
                )}
                <div
                  role="option"
                  aria-selected={index === activeIndex}
                  className={`skill-option ${index === activeIndex ? 'skill-option-active' : ''}`}
                  data-tip={skill.description}
                  onMouseEnter={() => setActive(index)}
                  // mousedown, not click: picking must not take focus away from the text box.
                  onMouseDown={(e) => {
                    e.preventDefault()
                    pick(skill.name)
                  }}
                >
                  <span className="skill-name">{skill.name}</span>
                  {skill.description && <span className="skill-desc">{skill.description}</span>}
                </div>
              </Fragment>
            ))
          )}
        </div>
      )}
      <WaitingStrip
        waiting={waiting}
        canSayNow={canSayNow}
        saidLater={saidLater}
        left={left}
        onWithdraw={(message) => {
          if (roomFor(message.files?.length ?? 0)) onWithdraw(message.id)
        }}
        onSayNow={onSayNow}
        onSendLeft={onSendLeft}
        onBackLeft={(message) => {
          if (roomFor(filesIn(message ? [message] : (left?.messages ?? [])))) onBackLeft(message?.id)
        }}
      />
      {sources.length > 0 && <div className="doc-choices">
        {sources.map((file) => <button className="btn btn-small" disabled={!!blocked} key={file.sourceId} onClick={() => setPreviewId(file.sourceId)}>
          {ui('在本机提取')} · {file.name} · {originalMode(file, provider)}
        </button>)}
      </div>}
      {limited && <div className="doc-choices">{running ? ui('请等当前回复结束后再发送文件选段。') : ui('文件选段只能发给确认时的模型。')}</div>}
      {preview && <DocumentPicker key={[conversation, previewId, providerKey, provider?.id, provider?.model].join('|')}
        file={preview} provider={provider} room={MAX_ATTACHMENTS - files.length + 1}
        done={(replacement) => {
          if (replacement) setFiles((now) => now.length - 1 + replacement.length > MAX_ATTACHMENTS
            ? now : now.flatMap((file) => isSource(file) && file.sourceId === previewId ? replacement : [file]))
          setPreviewId('')
        }}
      />}
      <AttachmentRow
        files={files}
        onRemove={(index) => setFiles((now) => now.filter((_, i) => i !== index))}
        // Judged by the model in use, as the notice is: another one picked turns the marks with it.
        placeOnly={(file) => onlyPlaceReaches(file, provider)}
      />
      <textarea
        data-message-box
        ref={inputRef}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value)
          setActive(0)
        }}
        onKeyDown={onKeyDown}
        // A picture copied from somewhere, or files copied in the file manager, are put with the message. Text is pasted as text.
        onPaste={(e) => {
          if (e.clipboardData.files.length === 0) return
          e.preventDefault()
          void attachDropped(droppedFiles(e.clipboardData))
        }}
        placeholder={
          blocked ||
          (running && conversation
            ? saidLater
              ? ui('已换模型：现在插话，这一轮结束后发给新选的模型')
              : ui('正在工作，可以插话：模型做完这一步就会看到')
            : ui('输入消息，{0}，输入 / 选择 Skill', enter === 'send' ? ui('{0} 换行', keysInText('Shift+Enter', isMac)) : ui('{0} 发送', sendKeys)))
        }
        disabled={Boolean(blocked)}
        rows={1}
        aria-label={ui('消息')}
        aria-controls={visible ? 'skill-menu' : undefined}
      />
      <div className="composer-bar">
        <PlusMenu disabled={Boolean(blocked)} onAddFiles={() => void attach(api.pickAttachments())} onPickSkill={pick} />
        {/* Does not wait for a folder or a model: it is about the conversation, whenever its next message goes out. */}
        <ModeMenu mode={mode} conversation={conversation} onChange={onModeChange} />
        {picked && (
          <span className="chip">
            {picked}
            <button className="chip-remove" onClick={() => setPicked(null)} aria-label={ui('取消使用 Skill {0}', picked)}>
              ×
            </button>
          </span>
        )}
        {settings && (
          <ModelControl
            settings={settings}
            modelInfo={modelInfo}
            onEffortChange={onEffortChange}
            onFastChange={onFastChange}
            onWebSearchChange={onWebSearchChange}
            onSelectModel={onSelectModel}
            onOpenSettings={onOpenSettings}
          />
        )}
        {/* At work, the same button sends into the turn (插话), and the stop stands at the end of the row, where it always was. A new chat has no id to send into until its first message is taken. */}
        <button
          type="button"
          className="send"
          onClick={submit}
          disabled={Boolean(blocked) || !!preview || (!draft.trim() && files.length === 0) || (running && (limited || picked !== null || !conversation))}
          aria-label={running ? sayTip : ui('发送')}
          data-tip={running ? (picked ? ui('带 Skill 的消息要等这一轮结束再发') : sayTip) : ui('发送（{0}）', sendKeys)}
        >
          <EnterIcon />
        </button>
        {running && (
          <button type="button" className="send send-stop" onClick={onStop} aria-label={ui('停止')} data-tip={ui('停止')}>
            <StopIcon />
          </button>
        )}
      </div>
    </div>
  )
}
