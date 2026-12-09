[简体中文](plugin-ui.md) · **English**

# Adding a plugin UI

A plugin can add tools for the model and display its own interface in the StarBench window. It can put a button or a short readout in the bar above the composer, or a panel to the right of the conversation.

Start with [Writing plugins](plugins.en.md). This guide covers only the UI.

> The UI API is currently version 1 and is still at the 0.x stage. It may change.

## Security notes

- A plugin's UI code runs in the application window, and its backend runs in the app's main process. Both have full permissions. **Enable only plugins whose code you have read or whose source you trust.**
- When writing a plugin, always display external text such as model output, file contents, and web page content as text. React does this by default. Do not insert that content into the page as HTML using `innerHTML` or `dangerouslySetInnerHTML`.

## A minimal example

```
my-plugin/
  package.json
  ui/
    index.js      界面的入口
    index.css     可选：界面的样式
  index.js        可选：后台部分（工具、采样参数、回答界面的提问）
```

The `package.json` file is the same as for a plugin without a UI. A UI-only plugin is also valid and does not need an `index.js` file in its root.

Put the UI in `ui/index.js`.

```js
export default function setup({ React }) {
  const { useState, createElement: h } = React

  function Panel({ conversation }) {
    const [count, setCount] = useState(0)
    return h('div', null,
      h('p', { className: 'hint' }, conversation.running ? '模型正在回答…' : '模型空闲'),
      h('button', { className: 'btn', onClick: () => setCount(count + 1) }, `按了 ${count} 次`)
    )
  }

  return { panel: { title: '我的面板', component: Panel } }
}
```

- Export a `setup` function from `ui/index.js`, either as the default export or as a named export called `setup`. StarBench calls it once when the plugin is enabled.
- Build components with the `React` instance passed to `setup`. **Do not `import` your own copy of React.** Mixing two copies causes a component to fail as soon as it calls a hook.
- The file runs directly in the window without compilation, so it cannot contain JSX. Use `React.createElement` to describe the UI. To use JSX, see “Organizing files” below.

[`examples/plugins/hello-panel`](../examples/plugins/hello-panel) is a complete example you can copy. It includes a panel, controls, styling, and two-way communication between the UI and backend.

## What setup receives

| Field | Description |
|---|---|
| `apiVersion` | The UI API version, currently `1`. |
| `id` | The plugin ID, which is its folder name. |
| `React` | The app's own React instance (19). |
| `controls` | The app supplies the `Slider`, `Switch`, and `Field` controls. See “Controls.” |
| `backend` | A connection to this plugin's own backend. See “Communicating with the backend.” |

## What setup returns

Return an object with any of the following optional fields.

| Field | Description |
|---|---|
| `slots` | Components placed in existing locations in the app. Currently only `'composer.actions'` is available. |
| `panel` | The panel to the right of the conversation, defined as `{ title, component }`. |
| `dispose` | Function called when the UI is removed. See “Development and troubleshooting.” |

The `setup` function may be asynchronous but must finish within 10 seconds. A timeout counts as a load failure.

### Two places to put UI

| Location | Where it appears | What fits |
|---|---|---|
| `slots['composer.actions']` | Right end of the bar above the composer, after the app's **Prompt** (提示词) button | A button or a short readout. The bar is one line high. Plugin content wraps if necessary. |
| `panel` | To the right of the conversation, up to 360 pixels wide | Forms, lists, and longer content. The panel scrolls independently. |

Panels follow these rules.

- Each plugin can have at most one panel. StarBench adds a button at the right of the bar above the composer to open or collapse it. The button shows `title`, up to 16 characters long. The plugin's row on the **Plugins** (插件) page also has an **Open panel** (打开面板) action.
- The app draws the title bar and close button. Your `component` supplies the content below them.
- Only one panel opens at a time. Opening another replaces the current one.
- In windows narrower than 1000 pixels, the panel overlays the conversation.
- **Collapsing the panel unmounts its component.** Keep state you need to retain outside the component (in variables in `setup`) or pass it to the backend.

## Component props

Every component receives the props below. It renders again when a value changes.

| Prop | Description |
|---|---|
| `conversation.id` | The current conversation ID, or `null` before the first message is sent in a new conversation. |
| `conversation.workspace` | The workspace folder, or an empty string before a folder is selected. |
| `conversation.running` | Whether the model is working on the conversation. |
| `model` | The model for the next message, or `null` if none has been selected. |
| `model.id` | Model name. |
| `model.effort` | Reasoning level. `default` means no level was selected and the provider decides. |
| `model.provider.id` / `.name` | The provider's ID in Settings and the name the user gave it. |
| `model.provider.kind` | API format: `openai-chat`, `openai-responses`, or `anthropic`. |
| `model.provider.local` | Whether the user runs the service themselves, with an address on their computer or LAN. |

The endpoint URL and API key are not included.

## Controls

The three components in `controls` match StarBench's own controls in both light and dark themes. They hold no value themselves. Keep the value in your component and handle changes through `onChange`.

```js
const { Slider, Switch, Field } = controls

h(Slider, { label: '温度', hint: '越高越随意', value: temperature, min: 0, max: 2, step: 0.01, onChange: setTemperature })
h(Switch, { label: '采样', checked: sample, onChange: setSample })
h(Field,  { label: '停止词', placeholder: '例如 </s>', value: stop, onChange: setStop })
```

All three controls take a required `label`, an optional one-line `hint`, and `disabled`.

If a control already has a name beside it, you can set `labelHidden: true`. The label is hidden and only screen readers read it. For example, a slider may sit immediately below the switch it adjusts.

```js
h(Switch, { label: '温度', hint: 'temperature', checked: on, onChange: setOn })
on && h(Slider, { label: '温度', labelHidden: true, value, min: 0, max: 2, onChange: setValue })
```

| Control | Other props | Description |
|---|---|---|
| `Slider` | `value`, `min`, `max`, `step`, `onChange(number)` | A box beside the slider accepts a typed value when you press Enter or leave the box. The value passed to `onChange` stays within the limits and falls on a step. Without `step`, ranges up to 10 use 0.01 and larger ranges use 1. |
| `Switch` | `checked`, `onChange(boolean)` | An on/off switch. |
| `Field` | `value`, `onChange(string)`, `placeholder`, `type`, `multiline` | A text field. `multiline` enables multiple lines. `type: 'number'` hints at numeric input but still returns text. Parse the number yourself. |

## Communicating with the backend

The UI runs in the window and cannot directly read files, run commands, or access the network. Delegate these operations to the plugin backend. The two communicate over a dedicated channel.

In the backend `index.js` file, register the handler.

```js
export const inject = ['ui']

export function apply(ctx) {
  let params = { temperature: 0.7 }

  // 回答界面的提问
  ctx.ui.handle('getParams', () => params)
  ctx.ui.handle('setParams', (next) => { params = next })

  // 主动通知界面
  ctx.ui.send('changed', params)
}
```

In the UI's `ui/index.js` file, call the backend.

```js
const params = await backend.call('getParams')
await backend.call('setParams', { temperature: 0.9 })

const stop = backend.on('changed', (params) => { /* 更新界面 */ })
```

- Values sent in either direction must be plain data (numbers, strings, arrays, or objects). Functions cannot be passed.
- `backend.call` returns a Promise. If its handler throws, no handler with that name exists, or the plugin has been disabled, the Promise rejects with the reason in `err.message`. Handlers may be asynchronous.
- `ctx.ui.send` delivers a notification without queuing it. A notification is dropped if the UI is not listening at the time.
- A plugin's UI communicates only with its own backend and cannot receive notifications from other plugins.
- Use letters, numbers, and `_ . : -` in names, up to 64 characters.
- Disabling the plugin automatically clears handlers registered through `ctx.ui.handle` and listeners in the UI.

## Styling

Put an `index.css` file in `ui/`. StarBench enables it when the UI loads and removes it when the plugin is disabled.

**The stylesheet applies only to elements drawn by your plugin.** A rule such as `button { ... }` affects only your own buttons. It has no effect on the app or other plugins. Use `:scope` to select the outermost container of your plugin content.

The following public names in the app stylesheet stay stable for plugins.

- Color variables: `--bg`, `--panel`, `--raised`, `--border`, `--text`, `--muted`, `--accent`, `--accent-text`, `--danger`, `--warn`, and `--ok`. They change with the light or dark theme. Use these variables in place of hard-coded colors.
- Monospace font: `--mono`.
- Classes: `btn`, `btn-primary`, and `btn-small` for buttons, `hint` for help text, and `code` for code blocks.

Keep these details in mind.

- Other internal class names can change at any time. Do not rely on them. Prefix your own names, for example with `hello-`, to avoid collisions that would apply internal styles to your content.
- Animation names (`@keyframes`) and font names (`@font-face`) are shared across the window and cannot be isolated. Prefix those as well.
- A stylesheet can reference images in `ui/` with `url(./icon.svg)`. Paths are relative to the stylesheet. In a component, use `new URL('./icon.svg', import.meta.url).href` to get the image URL.

## Organizing files

- Files in `ui/` are ES modules. Use relative paths to `import` from one another, for example `import { x } from './parts/x.js'`.
- **Bundle third-party dependencies yourself.** The window cannot resolve bare imports such as `import 'lodash'`. Use a bundler to include the dependencies in your files. Leave React out of the bundle and use the instance passed to `setup`.
- **Compile JSX to plain JS before loading it.** Have the compiler turn JSX into `React.createElement(...)`, and make sure `React` in your code is the instance passed to `setup`. For example, define components inside `setup`. With esbuild, use the following command.

  ```sh
  esbuild src/index.jsx --bundle --format=esm --jsx=transform --outfile=ui/index.js
  ```

- The window can read files only inside `ui/` and only these types: `.js`, `.mjs`, `.css`, `.json`, `.map`, `.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, and `.woff2`. It cannot read the backend code at the plugin root or `node_modules`.
- Put code used by both the UI and backend, such as default settings and validation, in `ui/`. The backend can `import './ui/shared.js'`. The window cannot read files outside `ui/`.
- For editor completion and type checks, copy [`types/starbench-plugin.d.ts`](../types/starbench-plugin.d.ts) into the plugin folder and reference it from JSDoc, as the example plugins do.

  ```js
  /** @param {import('../starbench-plugin').PluginUiApi} api */
  export default function setup(api) { /* ... */ }
  ```

## A complete example

The bundled Debug Panel (调试面板, [`plugins/debug`](../plugins/debug)) uses only the API described here.

- [`ui/index.js`](../plugins/debug/ui/index.js) defines a panel and a readout in the bar above the composer. They share state kept outside their components. Changes take effect in the UI first, then go to the backend.
- [`ui/params.js`](../plugins/debug/ui/params.js) supplies settings logic shared by the UI and backend.
- [`index.js`](../plugins/debug/index.js) implements the backend. It turns settings into request fields, saves the settings, and sends a record of each request to the UI.

## Development and troubleshooting

- **After changing files**, select **Reload** (重新加载) for the plugin on the Plugins page. StarBench reads the whole UI again, including its imports and stylesheet. It also rereads the backend entry file. Changes to other files that entry file loads with `import` still require an app restart.
- **Cleanup.** In `dispose`, stop anything your UI starts itself, such as timers or listeners added to `window`. StarBench calls `dispose` when the UI is removed (on disable or reload). If you do not stop these, the old and new copies run at the same time. The app cleans up components, stylesheets, and `backend.on` listeners for you.

  ```js
  const timer = setInterval(refresh, 1000)
  return { panel, dispose: () => clearInterval(timer) }
  ```

- **Where errors appear.** If the UI fails to load or a component fails, a notification appears in the upper right of the window. The plugin row on the Plugins page also shows the reason.
- **Component errors stay local.** If a component throws while rendering, only that component's own area shows a UI error (界面出错了). The rest of the window continues to work.
- **If the window freezes**, start once with `--no-plugins`. See “If a plugin makes the app unresponsive” in [Writing plugins](plugins.en.md).

## Current limitations

- Only the two locations above accept components.
- The UI can read only the information listed above and communicate only with its own backend. Operations such as sending messages or changing app settings are not yet exposed to plugins.
- The window contains `window.harness`, an internal API for the app's own use. It has no compatibility guarantees. Do not use it.
