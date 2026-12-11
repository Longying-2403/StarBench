[简体中文](#简体中文) · [English](#english)

<a name="简体中文"></a>

<!-- create-plugin reference: begin -->
# 给插件加界面

插件除了给模型添加工具，还可以在 StarBench 的窗口里显示自己的界面：输入框上面那条栏里的一个按钮或一小段读数，或者对话右侧的一个面板。

先读 [编写插件](plugins.md)，这里只讲界面部分。

> 界面接口目前是第 1 版，还在 0.x 阶段，之后可能调整。

## 安全须知

- 插件的界面代码运行在应用自己的窗口里，后台部分运行在应用的主进程里，两者都拥有完整权限。**只启用你读过代码或信任来源的插件。**
- 写插件时：模型的输出、文件内容、网页内容这类外来的文字，一律当作文字显示（React 默认就是这样）。不要用 `innerHTML` 或 `dangerouslySetInnerHTML` 把它们当作 HTML 放进页面。

## 最小的例子

```
my-plugin/
  package.json
  ui/
    index.js      界面的入口
    index.css     可选：界面的样式
  index.js        可选：后台部分（工具、采样参数、回答界面的提问）
```

`package.json` 和没有界面的插件一样。只有界面、没有后台部分的插件也可以，这时不需要根目录下的 `index.js`。

`ui/index.js`：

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

- `ui/index.js` 导出一个 `setup` 函数：默认导出，或者命名为 `setup`。启用插件时 StarBench 调用它一次。
- 组件要用 `setup` 收到的那份 `React` 来写，**不要自己 `import` 一份 React**。两份 React 混用时，组件一调用 hook 就会报错。
- 这个文件不经过编译，直接在窗口里运行，所以不能写 JSX，用 `React.createElement` 描述界面。想写 JSX 见下面的"文件怎么组织"。

仓库里的 [`examples/plugins/hello-panel`](../examples/plugins/hello-panel) 是一个可以直接复制使用的完整示例：带面板、控件、样式，界面和后台互相传话。

## setup 收到什么

| 字段 | 说明 |
|---|---|
| `apiVersion` | 界面接口的版本号，目前是 `1`。 |
| `id` | 这个插件的 id，也就是它的文件夹名。 |
| `React` | 应用自己的那份 React（19）。 |
| `controls` | 应用提供的控件：`Slider`、`Switch`、`Field`，见"控件"。 |
| `backend` | 通往这个插件自己的后台部分，见"和后台部分通信"。 |

## setup 交回什么

一个对象，每一项都可以省略：

| 字段 | 说明 |
|---|---|
| `slots` | 放进应用现有位置的组件，目前只有 `'composer.actions'`。 |
| `panel` | 对话右侧的面板：`{ title, component }`。 |
| `dispose` | 界面被撤掉时调用的函数，见"开发和排错"。 |

`setup` 可以是异步函数，但要在 10 秒内完成，超时会被当作加载失败。

### 两个位置

| 位置 | 在哪里 | 适合放什么 |
|---|---|---|
| `slots['composer.actions']` | 输入框上面那条栏的右端，排在应用自己的"提示词"按钮后面 | 一个按钮，或一小段读数。这条栏只有一行高；放不下时插件的部分会自己换行。 |
| `panel` | 对话右侧的一栏，最宽 360 | 表单、列表、较长的内容。内容超出时面板自己滚动。 |

面板的规则：

- 每个插件最多一个面板。应用会在输入框上面那条栏的右端加一个按钮来打开和收起它，按钮上写的是 `title`，最长 16 个字；"插件"页里这个插件的那一行也有"打开面板"。
- 标题栏和关闭按钮是应用画的，`component` 只管下面的内容。
- 一次只开一个面板，打开另一个会换掉当前的。
- 窗口窄于 1000 时，面板改为盖在对话上面。
- **面板收起时组件会卸载。** 需要保留的状态放在组件外面（`setup` 里的变量），或者交给后台部分。

## 组件收到的属性

每个组件都会收到下面这些属性。其中一个值变了，组件就会重新绘制。

| 属性 | 说明 |
|---|---|
| `conversation.id` | 当前对话的 id；新对话还没有发出第一条消息时是 `null`。 |
| `conversation.workspace` | 对话的工作文件夹；还没选时是空字符串。 |
| `conversation.running` | 模型是否正在处理这个对话。 |
| `model` | 下一条消息会发给的模型；还没有选模型时是 `null`。 |
| `model.id` | 模型名。 |
| `model.effort` | 思考强度；`default` 表示没有选，由服务自己决定。 |
| `model.provider.id` / `.name` | 模型服务在设置里的 id，以及用户给它起的名字。 |
| `model.provider.kind` | 接口格式：`openai-chat`、`openai-responses` 或 `anthropic`。 |
| `model.provider.local` | 是不是用户自己运行的模型服务（地址在本机或局域网内）。 |

接口地址和 API Key 不在其中。

## 控件

`controls` 里的三个控件外观和应用自己的一致，深色、浅色主题都适配。它们不保存值：值放在你的组件里，变化时通过 `onChange` 告诉你。

```js
const { Slider, Switch, Field } = controls

h(Slider, { label: '温度', hint: '越高越随意', value: temperature, min: 0, max: 2, step: 0.01, onChange: setTemperature })
h(Switch, { label: '采样', checked: sample, onChange: setSample })
h(Field,  { label: '停止词', placeholder: '例如 </s>', value: stop, onChange: setStop })
```

三个控件都有 `label`（必填）、`hint`（可选的一行说明）和 `disabled`。

旁边已经写着名字的地方，可以加上 `labelHidden: true`：名字不显示出来，只读给读屏软件。例如一个开关下面紧跟着调它的滑块：

```js
h(Switch, { label: '温度', hint: 'temperature', checked: on, onChange: setOn })
on && h(Slider, { label: '温度', labelHidden: true, value, min: 0, max: 2, onChange: setValue })
```

| 控件 | 其他属性 | 说明 |
|---|---|---|
| `Slider` | `value`、`min`、`max`、`step`、`onChange(number)` | 滑杆旁边有一个小框，可以直接输入数值，按回车或离开小框时生效。传给 `onChange` 的值总在两端之间，并且落在步长上。`step` 省略时：范围不超过 10 用 0.01，否则用 1。 |
| `Switch` | `checked`、`onChange(boolean)` | 开关。 |
| `Field` | `value`、`onChange(string)`、`placeholder`、`type`、`multiline` | 输入框。`multiline` 为多行。`type: 'number'` 只是提示输入数字，传回来的仍然是文字，数值由你自己解析。 |

## 和后台部分通信

界面运行在窗口里，不能直接读文件、执行命令或联网。这些事交给插件的后台部分去做，两边通过一条专用的线通信。

后台部分 `index.js`：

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

界面 `ui/index.js`：

```js
const params = await backend.call('getParams')
await backend.call('setParams', { temperature: 0.9 })

const stop = backend.on('changed', (params) => { /* 更新界面 */ })
```

- 来回传的必须是普通数据（数字、文字、数组、对象），函数传不过去。
- `backend.call` 返回 Promise。后台的处理函数抛出异常、没有这个名字的处理函数、或者插件已经停用时，Promise 会拒绝，原因在 `err.message` 里。处理函数可以是异步的。
- `ctx.ui.send` 是通知，不排队：发出时界面没有在听，就丢掉了。
- 一个插件的界面只能和它自己的后台部分通信，听不到别的插件的通知。
- 名字用字母、数字和 `_ . : -`，最长 64 个字符。
- 插件停用时，`ctx.ui.handle` 注册的处理函数和界面这边的监听都会自动清掉。

## 样式

在 `ui/` 里放一个 `index.css`，StarBench 会在加载界面时自动启用它，停用时撤掉。

**这份样式只对你的插件自己画出来的东西生效。** 写 `button { ... }` 这样的规则只会影响你自己的按钮，不会影响应用和别的插件。想选中插件内容最外层的那个容器，用 `:scope`。

应用的样式里，下面这些名字是公开给插件用的，会保持不变：

- 颜色变量：`--bg`、`--panel`、`--raised`、`--border`、`--text`、`--muted`、`--accent`、`--accent-text`、`--danger`、`--warn`、`--ok`。它们随深色、浅色主题变化，用它们而不是写死颜色。
- 等宽字体：`--mono`。
- 类名：`btn`、`btn-primary`、`btn-small`（按钮），`hint`（说明文字），`code`（代码块）。

需要注意的地方：

- 应用内部的其他类名随时可能改，不要依赖。你自己的类名请加上前缀（例如 `hello-`），免得和应用内部的类名重名而被它的样式影响。
- 动画名（`@keyframes`）和字体名（`@font-face`）在整个窗口里是共用的，隔离不了，同样请加前缀。
- 样式表里可以用 `url(./icon.svg)` 引用 `ui/` 里的图片，路径相对于样式表。组件里要用图片时，用 `new URL('./icon.svg', import.meta.url).href` 得到它的地址。

## 文件怎么组织

- `ui/` 里的文件是 ES 模块，可以用相对路径互相 `import`（`import { x } from './parts/x.js'`）。
- **第三方依赖要自己打包进来。** 窗口里解析不了 `import 'lodash'` 这样的写法，请用打包工具把依赖并进你的文件。不要把 React 打包进去，用 `setup` 收到的那一份。
- **想写 JSX，先自己编译成普通的 JS。** 让 JSX 编译成 `React.createElement(...)`，并保证代码里的 `React` 是 `setup` 收到的那一份（例如把组件写在 `setup` 函数里面）。用 esbuild 的话：

  ```sh
  esbuild src/index.jsx --bundle --format=esm --jsx=transform --outfile=ui/index.js
  ```

- 窗口只能读到 `ui/` 文件夹里的文件，并且只限这些类型：`.js`、`.mjs`、`.css`、`.json`、`.map`、`.svg`、`.png`、`.jpg`、`.jpeg`、`.gif`、`.webp`、`.woff2`。插件根目录下的后台代码、`node_modules` 都读不到。
- 界面和后台部分都要用的代码（例如设置的默认值和检查），放在 `ui/` 里：后台部分可以 `import './ui/shared.js'`，反过来窗口读不到 `ui/` 外面的文件。
- 想要编辑器里的补全和检查，把仓库里的 [`types/starbench-plugin.d.ts`](../types/starbench-plugin.d.ts) 复制到插件文件夹，用 JSDoc 引用（示例插件里就是这样做的）：

  ```js
  /** @param {import('../starbench-plugin').PluginUiApi} api */
  export default function setup(api) { /* ... */ }
  ```

## 一个完整的例子

随应用安装的"调试面板"（[`plugins/debug`](../plugins/debug)）是用这里讲的接口写成的，没有用别的：

- [`ui/index.js`](../plugins/debug/ui/index.js)：一个面板和输入框上面那条栏里的一段读数，共用一份放在组件外面的状态；改动先在界面上生效，再交给后台部分。
- [`ui/params.js`](../plugins/debug/ui/params.js)：界面和后台部分共用的设置逻辑。
- [`index.js`](../plugins/debug/index.js)：后台部分，把设置变成请求里的字段，保存设置，把每次请求的记录推给界面。

## 开发和排错

- **改了文件之后**：到侧边栏的"插件"页点这个插件的"重新加载"。界面部分会整体重新读取，包括它引用的其他文件和样式表。后台部分的入口文件也会重新读取，但入口文件所 `import` 的其他文件有改动时，仍然需要重启应用。
- **收尾**：界面里自己开的东西（定时器、挂在 `window` 上的监听）要在 `dispose` 里停掉。界面被撤掉（停用或重新加载）时会调用它；不停掉的话，旧的会和新的同时运行。组件、样式表和 `backend.on` 的监听由应用负责清理，不用自己管。

  ```js
  const timer = setInterval(refresh, 1000)
  return { panel, dispose: () => clearInterval(timer) }
  ```

- **出错了在哪里看**：界面没有加载成功或者某个组件出错时，窗口右上角会出现一条通知；"插件"页里这个插件的下面也会写明原因。
- **组件出错不会连累别处**：组件在绘制时抛出异常，只有它自己的位置显示"界面出错了"，窗口的其他部分照常工作。
- **窗口被卡住时**：带着 `--no-plugins` 启动一次，见 [编写插件](plugins.md) 里的"应用被插件卡住时"。

## 目前的限制

- 能放组件的位置只有上面两个。
- 界面只能读到上面列出的信息，只能和自己的后台部分通信。要往对话里写消息，交给后台部分用 `ctx.chat.append`（见 [编写插件](plugins.md) 里的"对话"）；替用户发消息、改设置这类操作还没有开放给插件。
- 窗口里有一个 `window.harness` 对象，那是应用内部自用的接口，没有任何兼容保证。不要用它。
<!-- create-plugin reference: end -->

<a name="english"></a>

# Adding a plugin UI

A plugin can add tools for the model and display its own interface in the StarBench window. It can put a button or a short readout in the bar above the composer, or a panel to the right of the conversation.

Start with [Writing plugins](plugins.md#english). This guide covers only the UI.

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
- **If the window freezes**, start once with `--no-plugins`. See “If a plugin makes the app unresponsive” in [Writing plugins](plugins.md#english).

## Current limitations

- Only the two locations above accept components.
- The UI can read only the information listed above and communicate only with its own backend. To write a message into a conversation, have the backend use `ctx.chat.append` (see “Conversations” in [Writing plugins](plugins.md#conversations)). Operations such as sending messages for the user or changing app settings are not yet exposed to plugins.
- The window contains `window.harness`, an internal API for the app's own use. It has no compatibility guarantees. Do not use it.
