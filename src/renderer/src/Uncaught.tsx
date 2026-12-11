// What failed in the main process where nobody caught it (main/uncaught.ts), said in the corner of
// the window: which plugin it was, or that it was the app itself. And which plugin does not come to
// its stop (main/plugins.ts).

import { useEffect, useRef } from 'react'
import { ABOUT } from '../../shared/about.ts'
import type { PluginInfo, UncaughtNotice } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { backgroundNotice, backgroundNotices, failuresInSight, stopNotice } from './PluginUi.tsx'
import { notify, toasts } from './Toasts.tsx'
import { errorText } from './util.ts'

const api = window.harness

/** Switches a plugin off from its notice, and says how that went. */
function switchOff(id: string, name: string): void {
  api.setPluginEnabled(id, false).then(
    (plugins) => {
      // One that has not come to its stop has a notice of its own, which says that it is off too.
      if (plugins.some((plugin) => plugin.id === id && plugin.unstopped !== undefined)) return
      notify(() => ({ kind: 'success', title: ui('已停用插件“{0}”', name), text: ui('需要时可以在插件页里重新打开。') }))
    },
    (err: unknown) => notify(() => ({ kind: 'error', title: ui('没有停用插件“{0}”', name), text: errorText(err) }))
  )
}

/** Shows one failure. One of a plugin's leads to the plugins page, where it is written down too. */
function show({ message, plugin, unsure }: UncaughtNotice, openPlugins: () => void): void {
  if (!plugin) {
    notify(() => ({
      kind: 'error',
      key: 'uncaught',
      title: ui('StarBench 出错了'),
      text: ui('应用还在运行。如果有功能不正常，请重启应用。{0}\n{1}', unsure ? ui('也可能是某个插件引起的。') : '', message),
      link: { label: ui('到 GitHub 反馈'), href: ABOUT.issues.url }
    }))
    return
  }
  // Not while the list that says it is on show: there it has been said.
  if (failuresInSight()) return
  const said = plugin.where ? ui('{0}（{1}）', message, plugin.where) : message
  const look = () => ({ label: ui('查看'), run: openPlugins })
  if (plugin.running) {
    notify(() => ({
      kind: 'error',
      key: backgroundNotice(plugin.id),
      title: ui('插件“{0}”在后台出错了', plugin.name),
      text: ui('StarBench 照常运行，但这个插件可能不正常了。\n{0}', said),
      actions: [{ label: ui('停用这个插件'), run: () => switchOff(plugin.id, plugin.name) }, look()]
    }))
  } else {
    notify(() => ({
      kind: 'error',
      key: backgroundNotice(plugin.id),
      title: ui('插件“{0}”没有在运行，却还在出错', plugin.name),
      text: ui('它之前启动的东西没有全部停下来，重启 StarBench 就会停。\n{0}', said),
      actions: [look()]
    }))
  }
}

/** What may come of a plugin's not having come to its stop (`unstopped`). Of one that runs, an earlier run is meant. */
export function unstoppedText({ run }: PluginInfo): string {
  return run > 0 ? ui('它可能还在和这一次同时运行，一般重启 StarBench 后就只剩这一次。') : ui('可能还有东西在运行，一般重启 StarBench 就会停。')
}

/** Shows that a plugin has not come to its stop: since it was switched off, or since an earlier run. */
function showUnstopped(plugin: PluginInfo, openPlugins: () => void): void {
  notify(() => ({
    kind: 'warning',
    sticky: true,
    key: stopNotice(plugin.id),
    title: plugin.enabled ? ui('插件“{0}”上一次的运行还没有完全停下来', plugin.name) : ui('已停用插件“{0}”，但它还没有完全停下来', plugin.name),
    text: unstoppedText(plugin),
    actions: [{ label: ui('查看'), run: openPlugins }]
  }))
}

/**
 * Tells the person what nobody caught, as it happens and, for what happened before the page was
 * up, as the page comes up. Tells of a plugin that does not come to its stop too, as it is
 * switched off or started again. What was said of a plugin goes once it no longer holds.
 */
export function useUncaught(openPlugins: () => void): void {
  const latest = useRef(openPlugins)
  latest.current = openPlugins
  useEffect(() => {
    const ask = (): void => {
      api.takeUncaught().then(
        (notices) => notices.forEach((notice) => show(notice, () => latest.current())),
        () => {}
      )
    }
    /** What was told last of each plugin that has not come to its stop: since when, and what it was doing then. */
    const told = new Map<string, string>()
    let asked = 0
    const keepUp = (): void => {
      const mine = ++asked
      api.listPlugins().then(
        (plugins) => {
          // Two changes in quick succession: the later one has the newer list.
          if (mine !== asked) return
          for (const id of backgroundNotices()) if (!plugins.some((plugin) => plugin.id === id && plugin.failure)) toasts.dismissKey(backgroundNotice(id))
          for (const plugin of plugins) {
            if (plugin.unstopped === undefined) {
              toasts.dismissKey(stopNotice(plugin.id))
              continue
            }
            const state = `${plugin.unstopped} ${plugin.enabled} ${plugin.run}`
            if (told.get(plugin.id) === state) continue
            told.set(plugin.id, state)
            // Not while the list that says it is on show.
            if (!failuresInSight()) showUnstopped(plugin, () => latest.current())
          }
        },
        () => {}
      )
    }
    ask()
    const offUncaught = api.onUncaught(ask)
    const offChanged = api.onPluginsChanged(keepUp)
    return () => {
      offUncaught()
      offChanged()
    }
  }, [])
}
