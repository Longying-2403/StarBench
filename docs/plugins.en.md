[简体中文](plugins.md) · **English**

# Writing plugins

A plugin can add tools for the model and display buttons or panels in the StarBench window. It is a folder containing a `package.json` file and a JavaScript module.

This guide covers the backend of a plugin, including tools, sampling parameters, settings, inspecting requests and replies, and the plugin lifecycle. For the interface, see [Adding a plugin UI](plugin-ui.en.md).

> The plugin API is still at the 0.x stage and may change.

## Security notes

Plugins run in the same process as StarBench and have full permissions. They can read or write any file, run commands, access the network, and access your API keys. If a plugin has a UI, its UI code also runs in the application window. **Enable only plugins whose code you have read or whose source you trust.** Newly installed plugins are disabled by default.

## Installation

1. Select **Plugins** (插件) in the sidebar, then **Open plugins folder** (打开插件文件夹).
2. Put the plugin folder there.
3. Return to Plugins, select **Refresh** (刷新), then turn on the switch beside the plugin.

The repository includes two examples you can copy directly. [`examples/plugins/hello-tool`](../examples/plugins/hello-tool) adds a tool and [`examples/plugins/hello-panel`](../examples/plugins/hello-panel) includes a panel.

### Bundled plugins

StarBench includes the Debug Panel (调试面板, [`plugins/debug`](../plugins/debug)). It lets you adjust sampling parameters and inspect what each request actually sent and what StarBench read from the reply. It is marked **Built-in plugin** (内置插件) on the Plugins page. Like other plugins, it is disabled by default and runs only after you turn it on. A separate **Built-in features** (内置功能) group lower on the page contains features such as [Memory](memory.en.md). These are part of the app itself and do not run as plugins.

The built-in plugin uses the API described here and in [Adding a plugin UI](plugin-ui.en.md) with no extra privileges, so it also serves as a complete example of every service described below. To customize it, copy its folder into your own plugins folder and edit your copy. A folder there takes precedence over a bundled folder of the same name.

## A minimal plugin

```
my-plugin/
  package.json
  index.js
```

The `package.json` file contains the plugin metadata.

```json
{
  "name": "my-plugin",
  "version": "0.1.0",
  "description": "显示在设置页里的一句话说明",
  "type": "module",
  "main": "index.js"
}
```

The `index.js` file supplies the implementation.

```js
export const inject = ['tools']

export function apply(ctx, config) {
  ctx.tools.register({
    name: 'word_count',
    description: 'Count the words in a piece of text.',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', description: 'The text to count' } },
      required: ['text']
    },
    needsPermission: false,
    run(args) {
      return String(args.text.trim().split(/\s+/).length)
    }
  })
}
```

- `inject` lists the services the plugin needs. The services currently available are `tools` to add tools, `sampling` to adjust sampling parameters and send messages in plain chat mode, `config` to save the plugin's own settings, and `trace` to inspect requests and replies, plus `ui` for communicating with the plugin's own interface. The first four are described below. For `ui`, see [Adding a plugin UI](plugin-ui.en.md).
- `apply(ctx, config)` is called once when the plugin is enabled. You can also export `{ inject, apply }` as the default export.
- The plugin's ID is its folder name.

## Tool fields

| Field | Required | Description |
|---|---|---|
| `name` | Yes | The name the model uses to call the tool. It must be unique among tools and can contain only letters, numbers, `_` and `-`, up to 64 characters. |
| `description` | Yes | Tell the model what the tool does and when to use it. The model chooses whether to call it based solely on this text. Clarity matters more than brevity. |
| `parameters` | No | JSON Schema for the arguments. Omit it for a tool with no arguments. |
| `needsPermission` | No | Whether to ask the user before a call. Defaults to `true`. Set it to `false` only for read-only tools. |
| `run(args, context)` | Yes | The implementation. It may be asynchronous. |

The `run` function receives two arguments.

- `args` is the object passed by the model. Validate it before use because the model may supply values outside the schema.
- `context.workspace` is the absolute path of the current conversation's workspace folder.
- `context.signal` is an `AbortSignal` triggered when the user selects **Stop** (停止). Long-running operations should listen for it.

The return value of `run` goes to the model. Strings are passed through as supplied, other values are converted to JSON, and oversized results are truncated. A thrown exception does not crash the app. Its error message becomes the tool result.

## Sampling parameters

A plugin can add parameters such as temperature and top_p to model requests. Include `sampling` in `inject` and register a function as shown below.

```js
export const inject = ['sampling']

export function apply(ctx, config) {
  ctx.sampling.provide((target) => {
    // 只调整本机 Ollama 上的模型，其他请求不动
    if (!target.baseURL.startsWith('http://localhost:11434')) return
    return { temperature: 0.7, top_p: 0.9 }
  })
}
```

- The function runs before each request to the model, so changes apply from the next request without a restart. It must return immediately and cannot be asynchronous.
- `target` describes the destination. It includes `provider` (the provider ID in Settings), `kind` (the API format), `baseURL`, `local` (whether the address is on the user's computer or LAN, indicating a user-run service), and `model`.
- The returned object is merged into the request as supplied. Use field names the service understands. The OpenAI format defines `temperature`, `top_p`, `max_tokens`, `seed`, `stop`, `presence_penalty`, and `frequency_penalty`. Support for fields such as `top_k` and `repeat_penalty` depends on the service. Most ignore unknown fields, but some return errors.
- Return `undefined` to leave the request alone.
- StarBench controls `model`, `messages`, `tools`, `tool_choice`, `stream`, `stream_options`, `n`, and `reasoning_effort`. Returning any of these fields has no effect.
- Currently, only OpenAI-compatible (OpenAI 兼容) Chat Completions services receive these parameters. This includes local models.
- If the function throws, StarBench sends the original request and records the error in the log. The conversation continues.
- If several plugins set the same field, the most recently enabled plugin wins.

## Plain chat

The same `sampling` service can send messages in plain chat mode. Only the conversation is sent, without tools or additions from StarBench. Use it to see how a model responds on its own. The **Plain chat (no tools)** (纯对话（不带工具）) switch in the bundled Debug Panel uses this service.

```js
export const inject = ['sampling']

export function apply(ctx, config) {
  // 发给本机或局域网里的模型服务的消息，一律以纯对话发出
  ctx.sampling.plain((target) => target.local)
}
```

- The function is called once when a message is sent, with the same `target` as in the preceding section. To send in plain chat mode, it must return exactly `true`. It must return immediately and cannot be asynchronous. Each turn's mode is set when it is sent and stays in effect for that turn.
- Plain chat sends no tools at all. It omits built-in, plugin, and MCP tools as well as the provider's own web search. For services that do not accept tool definitions, StarBench also omits the tool descriptions normally added to the prompt.
- The only system prompt is the one the user wrote for this provider under **Prompt** (提示词). If they did not write one, the request has no system prompt. StarBench omits its built-in prompt, workspace path, date, Skill list, and memory.
- Files attached by the user, manually selected Skills, reasoning level, and the sampling parameters described above are sent as usual.
- Earlier tool calls are represented as text. A line in the model's reply identifies the tool it called. Its result is included in a later user-role message, explicitly labeled as historical tool output, truncated to 2,000 characters, and marked with `| ` at the start of each line.
- Memory commands such as `/memory` need tools. When plain chat is active, the user sees a notice and cannot send a message containing one of these commands.
- If the model still returns a tool call, StarBench neither executes nor saves it. A notice appears in the conversation.
- Sent messages receive a **Plain chat** (纯对话) label that remains visible when you reopen the conversation.
- This function can remove things from the request but cannot add anything. An exception is treated as a return value other than `true`. If any plugin returns `true`, the message uses plain chat.

## Cleanup

Disabling a plugin automatically removes its registered tools, sampling parameters, request observers, and handlers for UI calls. If the plugin does anything else, such as starting timers or child processes or opening files, wrap that work in `ctx.effect` and return a cleanup function.

```js
ctx.effect(() => {
  const timer = setInterval(refresh, 60_000)
  return () => clearInterval(timer)
})
```

## Settings

Each plugin has its own settings, saved with the app data and available on the next startup. Add `config` to `inject` to use the following calls.

```js
export const inject = ['config']

export function apply(ctx, config) {
  // config 是启动这一刻保存着的设置；之后要看最新的，用 ctx.config.get()
  const current = ctx.config.get()
  // 整个替换掉保存的设置
  ctx.config.set({ ...current, temperature: 0.7 })
}
```

- `ctx.config.get()` reads the current settings each time and returns a copy. Modifying the copy does not change the saved settings. It returns an empty object if nothing has been saved.
- `ctx.config.set(value)` replaces the entire saved settings object with `value` and returns a Promise that resolves after the disk write. Supply a plain JSON-serializable object up to 64 KB. A subsequent `get()` immediately returns the new value, even before the write completes.
- For frequent changes, such as dragging a slider, keep the current value in memory and write it when the changes stop. To avoid losing it when the plugin is disabled, save again in the cleanup function your `ctx.effect` callback returns. The bundled Debug Panel does this.
- Keep secrets out of plugin settings. They are stored in plain text.

These settings are the `config` field in `plugins.json` beside the plugins folder. You can also edit it by hand while the app is closed.

```json
{
  "my-plugin": { "enabled": true, "config": { "apiBase": "https://example.com" } }
}
```

To let users change these settings in the UI, add a panel and have it pass changes to the backend for saving. See [Adding a plugin UI](plugin-ui.en.md).

## Inspecting requests and replies

A plugin can observe every exchange between StarBench and the model for debugging, including the request actually sent, the reply received, usage, and timing. Include `trace` in `inject` to register an observer.

```js
export const inject = ['trace']

export function apply(ctx) {
  ctx.trace.observe((exchange) => {
    console.log(exchange.model, exchange.finish, exchange.usage, exchange.timing.total)
  })
}
```

- The callback runs once after each exchange completes or fails. Each time the model calls a tool during a turn, another exchange follows.
- The summary request made during context compaction is also an exchange. It has no tools. Its system prompt asks the model to summarize, and its only message is the conversation history to summarize. Once compacted, subsequent conversation requests omit the messages replaced by the summary.
- `exchange.request.body` represents the outgoing request. When `exchange.request.wire` is `true`, it is the entire request body exactly as sent. This applies to OpenAI-compatible Chat Completions and Responses. When `wire` is `false`, `body` is StarBench's own representation of the system prompt, messages, tool names, and sampling parameters. The Anthropic format does not yet report its request body, and any format uses the representation if the request fails before it can be sent. `exchange.request.headers` holds headers added by StarBench, currently only `x-grok-conv-id` for xAI. The field is omitted when none were added. Headers containing keys are never recorded.
- `exchange.attempts` counts how many times the request was sent. If the provider rejects a feature such as streaming, tools, reasoning summaries, or Fast Mode, or if sign-in credentials expire, StarBench retries. The count is then greater than 1 and `request` contains the final attempt. The Anthropic format does not report the request body, and its retries are not counted yet.
- `exchange.reply` contains the reply as StarBench read it, with `text`, `reasoning`, and `toolCalls`. It is not the raw reply. When StarBench recognizes reasoning or tool calls that the model wrote in its reply text, it counts them as reasoning or tool calls. Text the model wrote after a tool call is excluded. A failed request has `exchange.error`.
- `exchange.finish` is the provider's finish reason (`stop`, `length`, `tool_calls`, etc.). `exchange.usage` is the reported usage. Both retain the provider's format and are omitted if the provider supplies no value.
- `exchange.timing` gives times in milliseconds. `first` measures time to the first piece of text, reasoning, or a tool call and is present only for streamed replies. `total` measures time to completion. `exchange.pieces` counts the pieces of text and reasoning delivered to the UI and is 0 for a reply containing only tool calls.
- `exchange.conversation` is the conversation ID. `exchange.provider` and `exchange.model` identify the recipient. See `Exchange` in [`types/starbench-plugin.d.ts`](../types/starbench-plugin.d.ts) for the complete field list.
- You receive a copy that you can store or modify without changing the conversation. API keys are excluded.
- `observe` returns a function that stops observation. **While any plugin is observing, StarBench makes an extra record for every request.** The record includes full copies of the request body and reply. In long conversations these copies become very large, so stop observing when you do not need them.
- StarBench also uses usage figures for the meters below the composer. When **Track usage and context** (统计用量和上下文) is on in Settings or a plugin is observing, StarBench asks the service for usage, adding `stream_options` to streaming requests. If the service explicitly rejects that field, StarBench retries once without it and omits it for that service from then on. Such an exchange has `attempts` of 2 and no `usage`. Exchanges in all three API formats now carry `usage`.
- Requests and replies include the user's conversation and content read from files and web pages. The plugin is responsible for how it stores observed data and whether it sends it elsewhere.

## Dependencies

A plugin can have its own dependencies. Run `npm install` in its folder and then `import` them as usual.

## Status

| Status | Meaning |
|---|---|
| Disabled (未启用) | The switch is off and the plugin code is not running. |
| Running (运行中) | `apply` has completed. |
| Waiting (等待中) | StarBench does not yet provide one of the services in `inject`. The plugin will start automatically when it becomes available. |
| Error (出错) | An exception occurred during loading or startup. The reason appears below the plugin. |
| Not loaded this time (本次未加载) | The switch is on, but StarBench was started with `--no-plugins`. No plugins are running. |

## If a plugin makes the app unresponsive

You can normally disable a faulty plugin on the Plugins page in the sidebar. If StarBench cannot open or the window is unresponsive, there are two options.

- Start it once with `--no-plugins`. For example, open Run (Win+R) and enter `"StarBench.exe 的完整路径" --no-plugins`, replacing the quoted text with the full path to StarBench.exe. No plugins load for that run. Open Plugins and turn off the faulty one. That choice takes effect on the next normal startup.
- Alternatively, move that plugin's folder out of the plugins directory.

## After editing a plugin

After changing a plugin's files, select **Reload** (重新加载) for it on the Plugins page. StarBench stops and restarts the plugin, rereading its entry file and UI.

If you change other files that the entry file brings in with `import`, you still need to restart StarBench. Node retains modules it has already read, and reloading replaces only the entry file itself.

## Current limitations

- There is no shared settings page. Change a plugin's settings either in its own panel or by editing `plugins.json` by hand.
- The available UI locations and operations are still limited. See “Current limitations” in [Adding a plugin UI](plugin-ui.en.md).
