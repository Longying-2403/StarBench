// The plugins, as a page in the main part of the window: which there are, switching them on
// and off, starting one again after its files were changed, opening its panel, and what went
// wrong with one. Reached from the sidebar. Beside them, in tabs of the same page, the connectors
// (ConnectorsPanel.tsx), the MCP servers (McpPanel.tsx) and the Skills (SkillsPanel.tsx): everything
// that gives the model more to work with.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { PluginFailure, PluginInfo } from '../../shared/types.ts'
import type { UiLanguage } from '../../shared/ui-language.ts'
import { ui } from '../../shared/ui-text.ts'
import { whenText } from '../../shared/when.ts'
import { ConnectorsPanel } from './ConnectorsPanel.tsx'
import { ChevronLeftIcon } from './icons.tsx'
import { McpPanel } from './McpPanel.tsx'
import { MemoryFeatureRow } from './MemoryPage.tsx'
import { NewsDot, hasNews, newsSeen, useNews } from './News.tsx'
import { Notice } from './Notice.tsx'
import { sayFailure, useOwnFiles } from './OwnFiles.tsx'
import { useFailuresInSight, usePluginPanels, usePluginUis } from './PluginUi.tsx'
import { SETTINGS_TEXT } from './settings-text.ts'
import { SkillsPanel } from './SkillsPanel.tsx'
import { unstoppedText } from './Uncaught.tsx'
import { uiNodes } from './ui-nodes.tsx'
import { errorText, useNow } from './util.ts'

const api = window.harness

const PLUGIN_STATUS: Record<PluginInfo['status'], string> = {
  get disabled() { return ui('未启用') },
  get active() { return ui('运行中') },
  get waiting() { return ui('等待中') },
  get error() { return ui('出错') },
  get held() { return ui('本次未加载') }
}

/** The tabs of the page. MCP and Skills are names, the same in every language. */
const PAGE_TABS = [
  { id: 'plugins', label: () => ui('插件') },
  { id: 'connectors', label: () => ui('连接器') },
  { id: 'mcp', label: () => 'MCP' },
  { id: 'skills', label: () => 'Skills' }
] as const
type PageTab = (typeof PAGE_TABS)[number]['id']

/** What a plugin failed at where nobody caught it: how often, when last, and the latest with where in its folder it was. */
function failureText({ message, where, at, count }: PluginFailure, running: boolean, now: number): string {
  const often = count > 1 ? ui('{0} 次，最近：{1}', count, whenText(at, now)) : whenText(at, now)
  return `${ui('{0}（{1}）', running ? ui('在后台出错') : ui('没有在运行，却还在出错，重启 StarBench 就会停'), often)}\n${message}${where ? ui('（{0}）', where) : ''}`
}

export function PluginsPage({ uiLanguage, onBack, onOpenMemory }: {
  uiLanguage: UiLanguage
  onBack: () => void
  /** Opens the memory's page, from its row among the built-in features. */
  onOpenMemory: () => void
}) {
  const [plugins, setPlugins] = useState<PluginInfo[] | null>(null)
  const [error, setError] = useState('')
  /** The page opens on the plugins: what a notice of a plugin's failure sends the person here for. */
  const [tab, setTab] = useState<PageTab>('plugins')
  /** The tabs with a new feature that has not been opened yet bear a blue dot: the one on show has been opened now. */
  const news = useNews()
  useEffect(() => {
    newsSeen(`plugins/${tab}`)
  }, [tab, news])
  /** How many servers and Skills there are, for the tabs: asked as the page opens, and told by their tab once it is open. */
  const [mcpCount, setMcpCount] = useState<number | undefined>(undefined)
  /** How many connectors have a token. None is said of none: there is nothing to count until one is connected. */
  const [connectorCount, setConnectorCount] = useState<number | undefined>(undefined)
  const [skillCount, setSkillCount] = useState<number | undefined>(undefined)
  useEffect(() => {
    api.mcpStatus().then((servers) => setMcpCount(servers.length), () => {})
    api.connectorsState().then((state) => setConnectorCount(state.connectors.filter((one) => one.state !== 'none').length), () => {})
    api.listSkills().then((skills) => setSkillCount(skills.length), () => {})
  }, [])
  /** Id of the plugin whose switch is mid-flight, so it cannot be toggled twice. */
  const [busy, setBusy] = useState<string | null>(null)
  const panels = usePluginPanels()
  // What is wrong with an interface is written in the list below, so it is not said in the corner too.
  useFailuresInSight()
  /** What is wrong with the interface of a plugin, by plugin: it did not load, or a component of it failed. Known to the page, where it is loaded. */
  const uiErrors = new Map<string, string>()
  /** The plugins whose interface has finished loading, well or badly. One that is not among them yet is still on its way. */
  const uiReady = new Set<string>()
  /** The plugins that have a panel beside the conversation. */
  const withPanel = new Set<string>()
  for (const loaded of usePluginUis()) {
    uiReady.add(loaded.id)
    if (loaded.panel) withPanel.add(loaded.id)
    if (loaded.error) uiErrors.set(loaded.id, ui('界面没有加载成功：{0}', loaded.error))
    else if (loaded.failed) uiErrors.set(loaded.id, ui('界面的一个组件出错了：{0}', loaded.failed))
  }

  const refresh = useCallback(() => {
    setError('')
    api.listPlugins().then(setPlugins, (err) => setError(errorText(err)))
  }, [])
  useEffect(refresh, [refresh, uiLanguage])
  /** Counts the changes made here, as each begins and as it ends. */
  const changes = useRef(0)
  // What a plugin fails at while the list is on show is written there as it happens, and not said
  // in the corner. So is what becomes of one that takes long to start or to stop.
  useEffect(() => {
    let asked = 0
    let shown = 0
    const keepUp = (): void => {
      const mine = ++asked
      const before = changes.current
      void api.listPlugins().then(
        (list) => {
          // Out of date where one asked for later is on show, and where a change was made here since: that brought a newer one.
          if (mine < shown || changes.current !== before) return
          shown = mine
          setPlugins(list)
        },
        () => {}
      )
    }
    const offUncaught = api.onUncaught(keepUp)
    const offChanged = api.onPluginsChanged(keepUp)
    return () => {
      offUncaught()
      offChanged()
    }
  }, [])
  const now = useNow(60_000)
  /** It is not known which are on. */
  const unread = useOwnFiles().unread.includes('plugins')
  /** The app was started with every plugin left out. */
  const [held, setHeld] = useState(false)
  useEffect(() => {
    api.pluginsHeld().then(setHeld, () => {})
  }, [])

  /** Switches a plugin on or off, or starts a running one again; either way the list is read anew. */
  const change = async (plugin: PluginInfo, how: 'toggle' | 'reload'): Promise<void> => {
    setBusy(plugin.id)
    setError('')
    changes.current++
    try {
      setPlugins(how === 'reload' ? await api.reloadPlugin(plugin.id) : await api.setPluginEnabled(plugin.id, !plugin.enabled))
    } catch (err) {
      sayFailure(err, setError)
    } finally {
      changes.current++
      setBusy(null)
    }
  }

  return (
    <>
      <header className="page-head">
        <button className="btn btn-small page-back" lang={uiLanguage} onClick={onBack}>
          <ChevronLeftIcon />
          {SETTINGS_TEXT[uiLanguage].back}
        </button>
        <h1 id="plugins-title">{ui('插件')}</h1>
      </header>
      <div className="page-body">
        <div className="page-tabs" role="tablist" aria-label={ui('分类')}>
          {PAGE_TABS.map(({ id, label }) => {
            const count = id === 'plugins' ? plugins?.length : id === 'connectors' ? connectorCount || undefined : id === 'mcp' ? mcpCount : skillCount
            return (
              <button key={id} type="button" role="tab" id={`plugins-tab-${id}`} aria-selected={tab === id} aria-controls={`plugins-panel-${id}`} className={`page-tab${hasNews(news, `plugins/${id}`) ? ' news-mark' : ''}`} onClick={() => setTab(id)}>
                {label()}
                {count !== undefined && <span className="page-tab-count">{count}</span>}
                {hasNews(news, `plugins/${id}`) && <NewsDot />}
              </button>
            )
          })}
        </div>
        {tab === 'connectors' && (
          <div role="tabpanel" id="plugins-panel-connectors" aria-labelledby="plugins-tab-connectors">
            <ConnectorsPanel onCount={setConnectorCount} />
          </div>
        )}
        {tab === 'mcp' && (
          <div role="tabpanel" id="plugins-panel-mcp" aria-labelledby="plugins-tab-mcp">
            <McpPanel onCount={setMcpCount} />
          </div>
        )}
        {tab === 'skills' && (
          <div role="tabpanel" id="plugins-panel-skills" aria-labelledby="plugins-tab-skills">
            <SkillsPanel onCount={setSkillCount} />
          </div>
        )}
        {tab === 'plugins' && (
        <div className="page-tab-body" role="tabpanel" id="plugins-panel-plugins" aria-labelledby="plugins-tab-plugins">
        <Notice>{ui('插件在应用内以完整权限运行：可以读写文件、执行命令，也能访问你的 API Key 和 ChatGPT 登录。只启用你信任的插件。')}</Notice>
        {held && (
          <Notice>
            {ui('这次启动没有加载任何插件（应用是带着 --no-plugins 启动的）。在这里改动的开关会保存下来，下次正常启动时生效。')}
          </Notice>
        )}
        {unread && <Notice>{ui('插件的开关和设置现在读不到，所以还没有启动插件。读到后会自动启动，在那之前不能改。')}</Notice>}
        {/* Above the list and to the left: the right end of the top of the window is where the notices come up. */}
        <div className="toolbar">
          <button className="btn" onClick={() => api.openPluginsFolder().catch((err) => setError(errorText(err)))}>
            {ui('打开插件文件夹')}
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
        {plugins?.length === 0 && (
          <p className="hint">{ui('还没有插件。把插件文件夹放进插件目录，然后点“刷新”。修改插件的文件后点它的“重新加载”。')}</p>
        )}
        <ul className="rows">
          {plugins?.map((plugin) => (
            <li key={plugin.id} className="row">
              <div className="row-main">
                <div className="row-title">
                  {plugin.name}
                  {plugin.version && <span className="row-meta">{plugin.version}</span>}
                  {plugin.builtin && (
                    <span className="badge" data-tip={ui('随应用一起安装的插件')}>
                      {ui('内置插件')}
                    </span>
                  )}
                  <span className={`badge badge-${unread ? 'waiting' : plugin.status}`}>{unread ? ui('暂时读不到') : PLUGIN_STATUS[plugin.status]}</span>
                </div>
                {plugin.description && <div className="row-desc">{plugin.description}</div>}
                {plugin.tools.length > 0 && <div className="row-meta">{uiNodes('工具：{0}', plugin.tools.join(ui('、')))}</div>}
                {plugin.skills.length > 0 && <div className="row-meta">{ui('Skills：{0}', plugin.skills.join(ui('、')))}</div>}
                {plugin.chat && <div className="row-meta">{ui('对话：能看到对话里说的话，也能用自己起的名字往对话里写消息')}</div>}
                {plugin.ui && !uiErrors.get(plugin.id) && <div className="row-meta">{uiNodes('界面：{0}', uiReady.has(plugin.id) ? ui('已加载到窗口里') : ui('正在加载…'))}</div>}
                {plugin.error && <div className="row-error">{plugin.error}</div>}
                {plugin.unstopped !== undefined && (
                  <div className="row-error">
                    {plugin.enabled ? ui('上一次的运行还没有完全停下来：') : ui('还没有完全停下来：')}
                    {unstoppedText(plugin)}
                  </div>
                )}
                {plugin.failure && <div className="row-error">{failureText(plugin.failure, plugin.run > 0, now)}</div>}
                {plugin.ui && uiErrors.get(plugin.id) && <div className="row-error">{uiErrors.get(plugin.id)}</div>}
              </div>
              {/* The panel a plugin has beside the conversation, opened from here as from the bar above the message box. */}
              {withPanel.has(plugin.id) && (
                <button
                  className="btn btn-small"
                  aria-pressed={panels.open === plugin.id}
                  aria-controls="plugin-panel"
                  onClick={() => panels.toggle(plugin.id)}
                  aria-label={ui('{0}插件 {1} 的面板', panels.open === plugin.id ? ui('收起') : ui('打开'), plugin.name)}
                >
                  {panels.open === plugin.id ? ui('收起面板') : ui('打开面板')}
                </button>
              )}
              {/* For someone changing the plugin's files: started again, it is read anew, its interface with it. */}
              {plugin.enabled && !held && (
                <button
                  className="btn btn-small"
                  disabled={busy !== null}
                  onClick={() => void change(plugin, 'reload')}
                  data-tip={ui('停掉再启动这个插件，读入它文件夹里改动过的内容')}
                  aria-label={ui('重新加载插件 {0}', plugin.name)}
                >
                  {ui('重新加载')}
                </button>
              )}
              <input
                type="checkbox"
                role="switch"
                className="switch"
                checked={plugin.enabled}
                disabled={busy !== null || unread}
                onChange={() => void change(plugin, 'toggle')}
                aria-label={ui('启用插件 {0}', plugin.name)}
              />
            </li>
          ))}
        </ul>
        {/* The app's own features that can be switched off, below the plugins and apart from them: the warning above is about other people's code. */}
        <h2 className="page-group-title">{ui('内置功能')}</h2>
        <ul className="rows">
          <MemoryFeatureRow onOpen={onOpenMemory} />
        </ul>
        </div>
        )}
      </div>
    </>
  )
}
