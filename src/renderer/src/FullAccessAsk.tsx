// The question before a conversation is put into 完全权限: what the model then does without asking,
// and what can come of it. It is asked each time that mode is chosen; the other modes are chosen at
// once (ModeMenu.tsx). The no has the keyboard, Escape is a no, and so is a press beside the
// question. What it says is what the code does: the file tools stay in the working folder
// (tools.ts), a command can go anywhere the person can, with the accounts signed in on this computer
// and whatever a connector allows, and the tools of MCP servers, connectors
// and plugins run as any other call does in that mode (permissions.ts, `rulingFor`), but for the
// tools a connector writes with, which are asked about in every mode (tools.ts, `ToolGate`).

import { useEffect } from 'react'
import { ui } from '../../shared/ui-text.ts'
import { FolderIcon, PluginIcon, TerminalIcon, WarningIcon } from './icons.tsx'

export function FullAccessAsk({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  // The question sits on top of everything, so Escape answers it with a no and reaches nothing underneath.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      onCancel()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onCancel])

  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        // A press beside the question is a no.
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div className="dialog dialog-small full-ask" role="alertdialog" aria-modal="true" aria-labelledby="full-ask-title" aria-describedby="full-ask-text full-ask-risk">
        <h2 id="full-ask-title">
          <WarningIcon />
          {ui('要开启“完全权限”吗？')}
        </h2>
        <p id="full-ask-text">{ui('开启后，在这个对话里，模型做下面这些事之前都不会再问你：')}</p>
        <ul className="full-ask-list">
          <li>
            <FolderIcon />
            <span>
              <strong>{ui('文件')}</strong>
              <span>{ui('读取、创建、修改和删除工作文件夹里的文件')}</span>
            </span>
          </li>
          <li>
            <TerminalIcon />
            <span>
              <strong>{ui('终端命令')}</strong>
              <span>{ui('运行任何命令，不限于工作文件夹：可以改动这台电脑上你有权限的文件、安装软件、上网。命令用的是这台电脑上已经登录的账号（比如 gh、git），也可能写入 GitHub、合并 Pull Request，不管连接器那边允不允许')}</span>
            </span>
          </li>
          <li>
            <PluginIcon />
            <span>
              <strong>{ui('MCP、连接器和插件')}</strong>
              <span>{ui('直接调用 MCP 服务器、连接器和插件提供的工具。StarBench 内置的 GitHub 连接器的写入工具除外：那些每次都会先问你；别的 MCP 服务器和插件就算能写 GitHub，也直接调用')}</span>
            </span>
          </li>
        </ul>
        <p id="full-ask-risk" className="full-ask-risk">
          {ui('这可能导致文件被删、资料外泄。文件、网页和仓库里别人写的文字，也可能让模型去做你没让它做的事（提示注入）。')}
        </p>
        <p className="hint">{ui('只对这个对话有效。随时可以在消息框左下角换回其他模式。')}</p>
        {/* The no has the keyboard: an Enter meant for something else as the question came up turns nothing on. */}
        <div className="dialog-actions">
          <button type="button" className="btn" autoFocus onClick={onCancel}>
            {ui('取消')}
          </button>
          <button type="button" className="btn full-ask-yes" onClick={onConfirm}>
            {ui('开启完全权限')}
          </button>
        </div>
      </div>
    </div>
  )
}
