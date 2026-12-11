import { useEffect, useState } from 'react'
import { folderKey } from '../../shared/folders.ts'
import type { PermissionMode } from '../../shared/permissions.ts'
import type { FolderTrust } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { FolderIcon } from './icons.tsx'
import { modeName } from './ModeMenu.tsx'
import { Notice } from './Notice.tsx'
import { Shown } from './Shown.tsx'
import { uiNodes } from './ui-nodes.tsx'
import { errorText, isWindows } from './util.ts'

/** What a yes means, wherever the folder leads. */
const MEANS = "模型可以直接读取这个文件夹里的文件，读到的内容会发给模型服务。修改文件和执行命令，按消息框左下角的权限设置进行。"
/** Why a folder can lead somewhere else without the person having done anything to it. */
const HOW = "git pull、切换分支都可能把文件夹换成链接，或者改掉原来的链接，而且不会提示。"

/** What the question says, and the places it names, by how it stands with the folder. */
interface Words {
  title: string
  /** Each place under its name. One that is the path of the folder itself is not named again. */
  places: [name: string, path: string][]
  text: string[]
  hint?: string
  /** The yes. None where there is none to give. */
  yes?: string
}

function wordsFor(folder: string, told: FolderTrust): Words {
  if (told.kind === 'unclear') {
    return {
      title: ui('不能用这个文件夹'),
      places: [],
      text: [ui('去这里的路上有一个链接，看不出它通向哪里。请直接选择它真正所在的文件夹。')],
      hint: ui('已有的对话可以移过去：用“工作区”旁边的 + 添加那个文件夹，再把对话拖到那里，或者用对话菜单里的“移到…”。在 worktree 里进行的对话不能移，要把这个链接改回原来的样子。')
    }
  }
  const { leads, said, before } = told.kind === 'ask' ? told : {}
  if (before !== undefined) {
    const itself = folderKey(before, isWindows) === folderKey(folder, isWindows)
    const changed =
      leads === undefined
        ? ui('你信任它时，去那里要经过链接；现在不经过了，它就在上面这个路径。')
        : itself
          ? ui('你信任它时，去那里不经过链接；现在要经过了，它实际在上面写的位置。')
          : ui('去这个文件夹的路上，链接和你信任它时不一样了。')
    return {
      title: ui('这个文件夹的实际位置变了，还信任吗？'),
      places: [...(itself ? [] : [[ui('你信任它时的实际位置'), before] as [string, string]]), ...(leads === undefined ? [] : [[ui('现在的实际位置'), leads] as [string, string]])],
      text: [`${changed}${ui(HOW)}`, ui(MEANS)],
      hint: ui('如果不是你自己改的，先点“取消”，检查一下这个文件夹。'),
      yes: ui('信任现在的位置')
    }
  }
  const places: Words['places'] = leads === undefined ? [] : [[ui('它的实际位置（去那里要经过链接）'), leads]]
  if (said) {
    return {
      title: ui('再确认一次：信任这个文件夹吗？'),
      places,
      text: [ui('你以前信任过它，但那时还没有记下它的实际位置。现在去那里要经过链接，分不清是你早就建好的，还是后来才有的：{0}', ui(HOW)), ui(MEANS)],
      hint: ui('如果链接是你自己建的，可以信任，以后位置不变就不再问。如果不是，先点“取消”，检查一下这个文件夹。'),
      yes: ui('信任现在的位置')
    }
  }
  return {
    title: ui('信任这个文件夹吗？'),
    places,
    text: [ui(MEANS)],
    hint: ui('只信任你了解其内容的文件夹。之后可以在侧栏里把这个工作区删除，下次再选它时会重新询问。'),
    yes: ui('信任文件夹')
  }
}

/** A place, with every character marked that would not show: where a link leads is for a repository to write. */
function PlacePath({ path }: { path: string }) {
  return (
    <div className="trust-path">
      <FolderIcon />
      <span>
        <Shown text={path} />
      </span>
    </div>
  )
}

/**
 * The question that is asked of a folder before a model reads it for the first time, and again
 * where it leads somewhere else by now than it did at the person's yes (`FolderTrust`). What a
 * yes means is said as it is. Nothing in a folder is run or loaded by choosing it; what changes
 * is that a model reads its files without asking, and that what it reads goes to the model
 * service. Changing files and running commands stay with the permission mode of the conversation.
 * Where the folder leads is shown wherever that is another place than its path says, and the yes
 * is to that place.
 */
export function TrustDialog({
  folder,
  told,
  sending,
  onTrust,
  onCancel
}: {
  folder: string
  told: FolderTrust
  /** A message waits for the answer, in a conversation with this permission mode: it is sent on a yes, and put back on a no. */
  sending?: PermissionMode
  onTrust: () => Promise<void>
  onCancel: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // The question sits on top of everything, so Escape answers it with a no and reaches nothing
  // underneath. Like the buttons, it answers nothing while a yes is being written down.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      if (!busy) onCancel()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [busy, onCancel])

  const trust = (): void => {
    setBusy(true)
    setError('')
    onTrust().catch((err: unknown) => {
      setBusy(false)
      setError(errorText(err))
    })
  }

  const { title, places, text, hint, yes } = wordsFor(folder, told)
  return (
    <div className="overlay">
      <div className="dialog dialog-small" role="alertdialog" aria-modal="true" aria-labelledby="trust-title" aria-describedby="trust-text">
        <h2 id="trust-title">{title}</h2>
        <div className="dialog-body">
          <PlacePath path={folder} />
          {places.map(([name, place]) => (
            <div key={name} className="trust-place">
              <span>{name}</span>
              <PlacePath path={place} />
            </div>
          ))}
          {told.kind === 'ask' && told.away && <Notice>{uiNodes('这个位置在另一台电脑上。在你点“{0}”之前，StarBench 不会去连接它。', yes)}</Notice>}
          <div id="trust-text" className="trust-text">
            {text.map((paragraph) => (
              <p key={paragraph} className="plan-text">
                {paragraph}
              </p>
            ))}
          </div>
          {sending && yes && (sending === 'edit' || sending === 'full') && (
            <Notice>
              {uiNodes('这个对话的权限是“{0}”：一旦信任，模型就可以直接在这里{1}，不再问你。', modeName(sending), sending === 'full' ? ui('修改文件、执行命令') : ui('修改文件'))}
            </Notice>
          )}
          {hint && <p className="hint">{hint}</p>}
          {sending && <p className="hint">{yes ? ui('点“{0}”会接着发送刚才的消息。点“取消”不会发送，消息会放回输入框。', yes) : ui('刚才的消息没有发送，会放回输入框。')}</p>}
          {error && <Notice role="alert">{error}</Notice>}
        </div>
        {/* The no has the keyboard: an Enter meant for the message box as the question came up trusts nothing. */}
        <div className="dialog-actions">
          <button type="button" className="btn" autoFocus disabled={busy} onClick={onCancel}>
            {yes ? ui('取消') : ui('知道了')}
          </button>
          {yes && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={trust}>
              {yes}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
