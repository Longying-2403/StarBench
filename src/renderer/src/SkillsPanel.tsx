// The Skills, as a tab of the plugins page: which there are, where each comes from, and the way to
// the folder they are added to. It was a section of the settings before. With many of them, a
// search over their names and descriptions finds one.

import { useCallback, useEffect, useState } from 'react'
import type { SkillInfo } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { SearchIcon } from './icons.tsx'
import { errorText } from './util.ts'

const api = window.harness

export function SkillsPanel({ onCount }: { onCount?: (count: number) => void }) {
  const [skills, setSkills] = useState<SkillInfo[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  const refresh = useCallback(() => {
    setError('')
    api.listSkills().then(setSkills, (err) => setError(errorText(err)))
  }, [])
  useEffect(refresh, [refresh])
  useEffect(() => {
    if (skills) onCount?.(skills.length)
  }, [skills, onCount])

  const words = query.trim().toLowerCase()
  const shown = (skills ?? []).filter((skill) => !words || skill.name.toLowerCase().includes(words) || skill.description.toLowerCase().includes(words))

  return (
    <div className="page-tab-body">
      <p className="hint">
        {ui('Skill 是一个文件夹加一份 SKILL.md，用来教模型按某种流程或规范做事。模型平时只看到名字和说明，用得上时才读正文；你也可以在输入框里输入 / 手动选择。')}
      </p>
      <div className="page-search-bar">
        <label className="page-search">
          <SearchIcon />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={ui('搜索 Skills')} aria-label={ui('搜索 Skills')} />
        </label>
        <button className="btn" onClick={() => api.openSkillsFolder().catch((err) => setError(errorText(err)))}>
          {ui('打开 Skills 文件夹')}
        </button>
        <button className="btn" onClick={refresh}>
          {ui('刷新')}
        </button>
      </div>
      {error && (
        <div className="msg-error" role="alert">
          {error}
        </div>
      )}
      {skills?.length === 0 && <p className="hint">{ui('还没有 Skill。把 Skill 文件夹放进去就能用，不需要重启。')}</p>}
      {skills && skills.length > 0 && shown.length === 0 && <p className="page-empty">{ui('没有名字或说明里带“{0}”的 Skill。', query.trim())}</p>}
      <ul className="rows">
        {shown.map((skill) => (
          <li key={skill.name} className="row">
            <div className="row-main">
              <div className="row-title">
                {skill.name}
                {skill.source === 'builtin' ? (
                  <span className="badge" data-tip={ui('随应用一起安装的 Skill')}>
                    {ui('内置')}
                  </span>
                ) : (
                  <span className="row-meta">{skill.source === 'user' ? ui('我的 Skill') : skill.source === 'memory' ? ui('来自记忆（内置功能）') : ui('来自插件 {0}', skill.source)}</span>
                )}
                {skill.userOnly && (
                  <span className="badge" data-tip={ui('只由你选用：在输入框里输入 / 或从 + 的“指令”里选，不放进发给模型的 Skills 清单')}>
                    {ui('指令')}
                  </span>
                )}
              </div>
              <div className="row-desc">{skill.description || ui('（没有填写说明，模型无法判断何时使用它）')}</div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
