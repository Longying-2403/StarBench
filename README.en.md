# StarBench

[简体中文](README.md) · **English**

StarBench is a desktop AI coding assistant (an agent harness). Choose a workspace folder and ask a model to read or write files, search code, or run commands. The permission mode you choose determines which actions it can take on its own and which need your approval.

You can configure several model providers at once, including DeepSeek, OpenAI, Anthropic, xAI, Google Gemini, models running on your computer, and services with an OpenAI-compatible API. You can also sign in with a ChatGPT account to use OpenAI models against your plan's allowance. Switch models mid-conversation or run several conversations at the same time. MCP, Skills, and plugins can give the model additional tools and workflows.

**Beta** · [Download for Windows x64](https://github.com/Longying-2403/StarBench/releases) · [Quick start](#quick-start) · [Run from source](#run-from-source) · [User guide](#user-guide)

StarBench 0.1.0-r.14 has a Simplified Chinese interface. This guide gives the Chinese names of key controls in parentheses, such as Settings → General (设置 → 通用).

> [!WARNING]
> **Security warning.** Version 0.1.0-r.14 has unresolved security issues, some unrelated to worktrees. Until a fixed release is available, do not use it in folders someone else gave you or can modify. This includes other people's repositories cloned or downloaded from the internet. Do not click links to files in replies. If you previously allowed StarBench to run Git in any such repository, remove that permission in Settings → General (设置 → 通用). Update to Git for Windows 2.56.1 or later. The Git project has disclosed vulnerabilities in earlier versions. These precautions still apply after updating Git.
>
> **Risk of file loss.** Until a fixed version is available, do not merge or delete a worktree, merge commits from the main checkout into a worktree, undo a merge, or resolve conflicts. These operations can lose files even in your own repository. Asking the model to do them carries the same risk. In Workspace edits (工作区内修改) or Full access (完全权限) mode, it may proceed without asking. Set worktree conversations to Ask every time (每次询问) and decline these operations, including attempts to perform them with commands. Deleting a worktree conversation or a workspace that lists one also deletes the worktree. Archive a conversation you no longer need. Archiving does not delete its worktree. Do not create new worktrees for now. StarBench does not perform these worktree operations in conversations that do not use one.
>
> These two paragraphs translate the warning at the beginning of the [0.1.0-r.14 release notes](https://github.com/Longying-2403/StarBench/releases/tag/v0.1.0-r.14).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshot-dark.png">
  <img alt="StarBench lists a directory and reads several files, then explains an off-by-one error in the done command in todo.py." src="docs/images/screenshot-light.png">
</picture>

## Quick start

1. **Download and run StarBench.** Under Assets on the release page, choose the installer ending in `-win-x64-setup.exe`. For the portable version, download the archive ending in `-win-x64.zip`, extract it, and run `StarBench.exe`. Neither package requires a separate Node.js installation. The installer is unsigned, so Windows shows “Windows protected your PC” on first launch. Select **More info → Run anyway** to continue. [Windows downloads and release notes](https://github.com/Longying-2403/StarBench/releases)
2. **Connect a model.** Settings opens on first launch. Enter your DeepSeek API key, or go to Settings → Models (设置 → 模型) and select **Add model** (添加模型) in the upper right. To use your ChatGPT plan, select **Sign in to an OpenAI account** (登录 OpenAI 账户) from that same menu. [Model providers](#model-providers) · [Signing in with a ChatGPT plan](#signing-in-with-a-chatgpt-plan)
3. **Start a conversation.** Choose a workspace folder that you created and that no one else can modify. Keep the default **Ask every time** (每次询问) mode and try asking, “Read this project's README and tell me how to start it.” [Permission modes and trusted folders](#permission-modes-and-trusted-folders)

### Run from source

Use Node.js 22.18 or later. The tests run TypeScript files directly, which Node supports by default starting in 22.18.

Run these commands from the repository root.

```sh
npm install
npm run dev
```

## Contents

- **Using StarBench** · [Features](#features) · [User guide](#user-guide) · [Plugins, Skills, and MCP](#extensions)
- **Development and packaging** · [Run from source](#run-from-source) · [Development](#development) · [Packaging a standalone app](#packaging-a-standalone-app) · [Project layout](#project-layout)
- **Project information** · [Security notes](#security-notes) · [Known issues](KNOWN_ISSUES.md#english) · [Changelog](CHANGELOG.md#english) · [Not yet implemented](#not-yet-implemented) · [Feedback](#feedback) · [License](#license)

## Features

Connect an OpenAI-compatible service and switch between a hosted model and a local one in the same conversation. Multiple conversations can work at once, and StarBench automatically compacts the context of long conversations. MCP, Skills, and plugins can add tools and workflows.

<details>
<summary>Model providers, web search, and debugging</summary>

- Each provider has its own API key. Select the model name at the lower right of the composer to switch between models, even mid-conversation.
- Sign in with a ChatGPT account to use your plan's allowance without an API key. You can sign in to several accounts. Each gets its own group in the model list. See “Signing in with a ChatGPT plan” below.
- Connect a model running on your computer through Ollama, LM Studio, llama.cpp, vLLM, or a similar server. No API key is required. See “Using local models.”
- The bundled Debug Panel (调试面板) plugin lets you adjust sampling parameters such as temperature and Top-p, inspect what each request actually sent and received, or send a message in plain chat mode without tools or StarBench's prompts. By default it applies only to local models. See “Debugging local models.”
- Use **Prompt** (提示词) at the right end of the bar above the composer to append your own system prompt to the built-in prompt or replace it for the current provider. See “System prompts.”
- The reasoning slider uses each provider's own levels. Anthropic offers Low, Medium, High, xHigh, and Max. OpenAI calls xHigh “Extra High,” xAI goes up to xHigh, and DeepSeek offers Off, Low, High, and Max. Gemini levels depend on the model. Gemini 4 Hydrogen offers Low through xHigh, and several Flash models also offer Minimal. For a recognized model, StarBench starts the slider at a preset and sends that level to the provider. The slider shows the level actually used. The presets use the providers' documented defaults (checked on 2026-11-23). Most Claude models use High, while Opus 5.5 and Haiku 5.5 use Medium. The grok-4.5 through grok-4.7 models and DeepSeek use High. GPT-6.1 Sol, GPT-6 Sol, GPT-6 Luna, GPT-5.6, and gpt-5.5 use Medium. For GPT-6.2 and GPT-6.1 Terra, whose defaults are not documented in those sources, StarBench uses Medium. Local and unrecognized models have no preset. The slider starts at Default (默认) on the far left, and StarBench omits the parameter because some models reject it. Moving the slider back to Default omits the parameter again. If a provider rejects a selected level, StarBench retries without it and resets the slider. For Gemini, StarBench likewise omits the parameter until you select a level. The slider initially shows Google's documented default for that model. StarBench remembers each model's setting. See “Using Gemini” and “Other behavior.”
- The lightning bolt at the upper left of a model card enables Fast Mode where the provider offers it. The same model produces output faster at roughly twice the price or plan usage. StarBench remembers the choice per model.
- The globe at the upper right of a model card enables the provider's own web search and page reading. For OpenAI, xAI, Anthropic, and DeepSeek, this uses each provider's built-in search. Gemini 3 and later use Google Search. You do not need another key. The conversation shows the queries and pages found. Providers charge separately at their own rates. The setting is saved per model. See “Web search.”
- StarBench reads model version names, such as DeepSeek-V4.1-Flash, and supported reasoning levels from the provider's model list. If the provider does not return a name, StarBench displays the one you entered.
- **Add model** in the upper right of Settings → Models lists DeepSeek, OpenAI, Anthropic, xAI, and Gemini with API keys, OpenAI account sign-in, local models, and other services. Existing entries are marked “Already added” (已添加). You can still add another entry, for example to use a second key or another OpenAI account.

</details>

<details>
<summary>Files, tools, and permissions</summary>

- The left side of the bar above the composer shows the conversation's workspace folder. For a new conversation, choose a recent folder or add one. Once the conversation starts, the folder is fixed. StarBench asks whether you trust a folder the first time you enter it. The right end of the bar contains the Prompt button and plugin buttons such as Debug (调试). See “Permission modes and trusted folders.”
- Six built-in tools read, write, and edit files, list directories, search, and run commands.
- The permission button at the lower left of the composer sets what the model can do without asking in this conversation. The four modes are View only (仅可查看), Ask every time (每次询问), Workspace edits (工作区内修改), and Full access (完全权限). Ask every time is the default. See “Permission modes and trusted folders.”
- Approval dialogs identify the workspace folder and mark invisible characters in commands, such as control characters that reverse text direction, with a red box. You can also choose an option such as “Don't ask again about running commands in this conversation” (本次会话不再询问「执行命令」).
- File operations are confined to the selected workspace folder.
- Use **+** at the lower left of the composer to attach files of any type or choose a Skill or command. You can also drag or paste files into the composer. Typing `/` opens the picker with separate groups for commands and Skills. See “Attaching files to a message.”
- API keys, ChatGPT sign-in details, and the values of environment variables and request headers in MCP configurations are encrypted with operating-system credentials (Windows DPAPI, macOS Keychain, or Linux libsecret). They are stored outside the project directory. Enter them again if you change computers or Windows accounts.

</details>

<details>
<summary>Messages, links, and code</summary>

- Responses stream as they arrive. Expand Reasoning (思考过程) to see the model's reasoning. When you ask a question in Chinese, StarBench asks the model to reason in Chinese as well.
- Images from the workspace referenced in replies, such as a generated `sunset.png`, appear in the conversation. Click one to open it in the default viewer. Links to workspace files also work. Images, PDFs, text, audio, and video open directly. For web pages, SVG, Office documents, RTF, scripts, programs, and other file types, StarBench shows the item in its folder. Some of these formats can run scripts or macros when opened. Files outside the workspace are neither read nor opened through these links.
- Remote images in replies initially show their full URL. StarBench fetches an image only when you click it, and only over HTTPS. A malicious instruction in a file or web page could prompt a model to put sensitive information in an image URL. Fetching that URL would send the information to the remote server.
- Clicking a web link in a reply opens a confirmation dialog with the full URL and the site highlighted. Confirm to open it in your browser. Check “Don't ask again for links to this site” (不再询问 … 的链接), where the hostname appears in the middle, to open that site's links directly in the future. You can remove the exception under Sites that open without asking (不再询问的网站) in Settings → General. Hover over a web link in a reply to see its full address. See “Links and code in replies.”
- GitHub links have a GitHub icon, and commit hashes appear as small labels. When the workspace is a clone of a GitHub repository, references such as “PR #5,” “Issue #7,” and “commit b446e11” also become links without an explicit URL.
- Code blocks in replies have syntax highlighting, a language label, and a Copy button. Long lines scroll horizontally.
- A marker on the left edge of the conversation corresponds to each message you sent. Hover for a preview of the message and reply, or click to jump there.
- Enter sends a message and Shift+Enter inserts a line break. To use Enter for a new line, change the Enter key setting (按 Enter 键) in Settings → General to New line (换行). Then use Ctrl+Enter (⌘Enter on Mac) or the Send button (发送). The change takes effect immediately.
- Right-click in the composer or another text field, such as a setting or sidebar search, for Undo, Redo, Cut, Copy, Paste, and Select all. Unavailable actions are dimmed. Right-click a misspelled English word in the composer to choose a spelling suggestion at the top of the menu. In a reply, a code block, or an empty area, the menu offers Copy (复制) and Paste into composer (粘贴到输入框). Copy requires a text selection. Pasting acts like Ctrl+V in the composer, adding images and files as attachments. It is disabled if Settings covers the composer or the composer is unavailable. The menu has no Open link item. Click the link as usual and confirm to open it.

</details>

<details>
<summary>Workspaces and multiple conversations</summary>

- Conversation history is stored on your computer and grouped by workspace folder in the sidebar. Rename, archive, or delete a conversation, or choose an icon from its **⋯** menu. A spinning ring beside the title means work is in progress. A yellow raised hand means a tool call is waiting for your approval.
- You can open or start another conversation and send messages while others are running. Each continues independently. Switch back to see its progress. A blue dot marks a conversation that finished while you were elsewhere and disappears when you open it. See “Running multiple conversations.”
- When the workspace is a Git repository, a new conversation can work in a separate worktree on its own branch. Changes can be merged into the main checkout and the merge can be undone. Separate worktrees keep simultaneous conversations from overwriting one another's working files. See “Using a Git worktree for a conversation” and the r.14 warning above.
- A new conversation starts with the opening words of your first message as its title. After the first completed reply, StarBench asks the current model for a short topic title, such as “Windows-MCP overview” for “Find the Windows-MCP plugin on GitHub.” This runs once per conversation and preserves names you set yourself. You can turn off automatic conversation titles (自动给对话起标题) in Settings → General. See “Other behavior.”
- Each of your messages shows when you sent it, and the end of each turn shows when the model finished. The display ranges from “just now” and a number of minutes ago to a time today or yesterday, a number of days ago, or a calendar date for items more than a month old. Hover for the exact date and time. A line under each conversation's name in the sidebar shows when it was last updated. To hide it, open Settings → Appearance (设置 → 外观) and turn off Show conversation update times in the sidebar (侧栏里显示每个对话的更新时间).
- Open a workspace row's **⋯** menu, or right-click it, to change its display name, archive all its conversations, or delete the workspace entry with the conversations listed there. Renaming changes the name in StarBench only. An archived conversation shows which workspace it belongs to.
- Search conversation titles and message text from the top of the sidebar (`Ctrl+K`). All search terms must match. Reasoning and tool output are excluded.

</details>

<details>
<summary>Usage, context, and memory</summary>

- Below the composer, meters show turns and steps, output speed, token usage and cache hits, and context usage. See “Usage and context.”
- Settings → Usage (设置 → 用量) lists requests and tokens sent by StarBench. It keeps daily totals for 12 months, stores numbers only, and follows the Track usage and context setting (统计用量和上下文). DeepSeek balance lookup (查询 DeepSeek 余额) is off by default. Enabling it also shows the balance below the composer. Standard OpenAI, Anthropic, xAI, and Gemini API keys cannot retrieve balances, so the page links to their dashboards.
- When the conversation approaches the model's context limit, StarBench first trims older tool results. If more space is needed, it asks the model to summarize earlier messages. Your on-screen history stays intact. You can also compact manually at any time. See “Context compaction.”
- Memory lets the model remember things about you and your projects across conversations. Global and workspace memories are stored locally and enabled by default. View, edit, and delete them under **Memory** (记忆), below Plugins (插件) in the sidebar. The model writes memories without asking for confirmation. Each write shows a notice above the composer where you can undo it. StarBench asks before writing an entry that looks like a secret or personal information. See “Memory.”

</details>

<details>
<summary>Window, settings, and updates</summary>

- Hover over buttons or truncated names for a tooltip styled by StarBench. A disabled button's tooltip explains why it is unavailable.
- Drag the sidebar's right edge to resize it. Double-click the edge to restore the default width.
- Use the button at the upper right of the sidebar or press `Ctrl+B` to collapse it to a narrow strip showing the StarBench icon, Expand (展开侧边栏), New conversation (新对话), and Settings (设置). StarBench remembers whether it was collapsed. Pressing `Ctrl+K` while it is collapsed expands it and focuses the search box.
- On Windows, the StarBench icon and name occupy the upper left of the window in place of the system title bar. Minimize, Maximize, and Close are at the upper right. Drag the blank area at the top, the sidebar icon, or the app name to move the window.
- Settings → About (设置 → 关于) shows the app version and revision, such as 0.1.0-r.14, links to the GitHub repository and issue tracker, and author information.
- **Check for updates (Beta).** Select Check for updates (检查更新) in Settings → About (设置 → 关于) to query GitHub for a newer published version. If one is available, StarBench links to its download page, which opens in your browser. The app does not download or install the update itself. A cloud-and-arrow button beside Settings in the sidebar then opens About. You can turn on automatic update checks (自动检查更新) to check at startup, at most once a day. This is off by default. The checker is in beta and may not work in beta releases. See “Other behavior.”
- Select Plugins in the sidebar to show the plugin list in the main view. Select it again or choose Back to conversation (返回对话) to return with your draft intact. Below Plugins, the Built-in features (内置功能) group currently contains Memory. You can turn it off there.
- Settings opens in the main view with tabs for Models (模型), Usage (用量), Skills, MCP, General (通用), Appearance (外观), and About (关于) on the left and their content on the right. Tool approval dialogs still appear over this page. At startup, StarBench opens Settings if no usable provider is configured.
- In Settings → Appearance, choose System (跟随系统), Light (浅色), or Dark (深色). Changes take effect immediately and are remembered. System is the default. Plugin panels and Google Search suggestions follow the app theme.
- Notifications appear at the upper right, with a colored stripe for each type. A notice might tell you that this conversation is using your ChatGPT plan or that a plugin's interface encountered an error. Normal notifications disappear automatically, while errors remain until dismissed. A yellow warning or red error stripe flashes five times, unless animations are disabled in your system settings.

</details>

## Extensions

There are three ways to extend the model's capabilities. Manage plugins on the sidebar's Plugins page, and configure Skills and MCP in Settings.

| Extension | What you provide | When to use it | Documentation |
|---|---|---|---|
| Plugin | A JavaScript module that registers tool functions and can add buttons or panels | Run code, access the local machine, or provide a custom interface | [Plugin API](docs/plugins.md#english) · [Plugin UI](docs/plugin-ui.md#english) |
| Skill | A `SKILL.md` instruction file | Teach the model a procedure or convention | [Skills](docs/skills.md#english) |
| MCP | A server configuration | Connect an existing tool server | [MCP](docs/mcp.md#english) |

The [`examples/` directory](examples) contains two plugins you can copy (one adds a tool, one adds a panel) and a sample Skill. The bundled [Debug Panel plugin](plugins/debug) uses the same plugin API. Two [bundled Skills](skills), `create-skill` and `create-plugin`, help the model write Skills and plugins in StarBench's format.

## User guide

These instructions apply to the installed app, the portable package, and builds run from source.

- **Configure models** · [Model providers](#model-providers) · [Signing in with a ChatGPT plan](#signing-in-with-a-chatgpt-plan) · [Using Gemini](#using-gemini) · [Using local models](#using-local-models) · [Debugging local models](#debugging-local-models)
- **Work with files** · [Permission modes and trusted folders](#permission-modes-and-trusted-folders) · [Attaching files to a message](#attaching-files-to-a-message) · [Links and code in replies](#links-and-code-in-replies)
- **Manage conversations** · [Running multiple conversations](#running-multiple-conversations) · [Using a Git worktree for a conversation](#using-a-git-worktree-for-a-conversation) · [Usage and context](#usage-and-context) · [Context compaction](#context-compaction)
- **Adjust model behavior** · [System prompts](#system-prompts) · [Memory](#memory) · [Web search](#web-search) · [Other behavior](#other-behavior)

### Model providers

| Provider | API format | Tested | Notes |
|---|---|:---:|---|
| DeepSeek | OpenAI-compatible (Chat Completions) | ✓ | Default provider |
| xAI | OpenAI-compatible (Chat Completions) or Responses | ✓ | Tested grok-4.7 with both formats. xAI's documentation now recommends Responses. |
| OpenAI | Responses API | △ | Tested with an API key and gpt-6.2-sol on 2026-11-23 for tool calls in a conversation, passing reasoning back to the model, and context compaction. |
| Anthropic | Messages API | ✓ | Claude Opus 5.5 and Haiku 5.5. |
| ChatGPT plan | Responses API with ChatGPT account sign-in | △ | No API key needed. Tested real account sign-in, conversations with tool calls, and context compaction with gpt-6.2-sol on 2026-11-23. |
| Gemini | Native Gemini API or OpenAI-compatible | △ | Tested Gemini 3.5 Flash-Lite and Gemini 4 Hydrogen on 2026-11-24 for tool calls, web search, reasoning summaries, context compaction, and continuing a conversation started with DeepSeek. The OpenAI-compatible format has not been tested against the real Gemini service. See “Using Gemini.” |
| Local models | OpenAI-compatible (Chat Completions) | △ | Ollama, LM Studio, llama.cpp, vLLM, and similar servers. No API key is needed. A friend of the author ran Qwen 3.5 9B without reasoning using LLaMA-Factory and vLLM. Apart from that run, local-model support has been verified only with local mock servers. |
| Other services | Any of the four API formats | — | Enter the endpoint URL. For most third-party providers, choose OpenAI-compatible (shown as “OpenAI 兼容（Chat Completions）”). |

✓ means testing with the real API covered fetching the model list, a conversation turn with a tool call, each reasoning level, and switching to another provider and back within one conversation. △ covers only the checks listed in the notes. Reasoning levels and provider switching have not been tested individually in those cases.

### Using Gemini

In Settings → Models, select Add model, choose **Gemini**, and enter your Google AI Studio API key (starting with `AIza`). Save it, then choose a model at the lower right of the composer. The default is Google's native Gemini API at `https://generativelanguage.googleapis.com/v1beta`. Web search and reasoning summaries are available only with this format.

- Existing Gemini entries using the OpenAI-compatible endpoint (`…/v1beta/openai`) still work. To switch one to the Gemini API, change the API format in Settings. StarBench strips the final `/openai` from the URL for you.
- StarBench retrieves the model list from Google, filters it to chat-capable models, and shows each name and context length.
- **Thought signatures.** Gemini 3 and later return thought signatures that Google requires clients to send back unchanged on the next turn. StarBench stores and returns each response part as received and keeps signed parts separate. When switching to Gemini mid-conversation, it uses Google's documented placeholder (`skip_thought_signature_validator`) for tool calls from other models. Signatures do not count as tokens but can substantially increase the saved conversation size (see the measurements under “Web search”). They are still sent back after context compaction.
- The Reasoning section shows the summary Google returns. Google's response contains a summary rather than the full reasoning trace.
- If Google is busy (500, 502, 503, or 504) or the connection drops, StarBench automatically retries up to twice, provided nothing has appeared yet. For a 429 with a provider-specified wait of 10 seconds or less, it waits that long before retrying. A connection lost mid-reply is reported as an error.
- Google reports the cached share of the total input and reports reasoning tokens separately. Google counts tokens for page content that Gemini reads separately (`toolUsePromptTokenCount`) and bills them as input. Those tokens are excluded from StarBench's usage and context meters because that content will not be sent back as conversation history.

Reasoning levels vary by model. The table follows Google's documentation as checked on 2026-11-23. Until you adjust the slider, StarBench omits the setting, lets Google apply the model's default, and displays that default.

| Model | Levels | Default |
|---|---|:---:|
| Gemini 4 Neon, Hydrogen | Low / Medium / High / xHigh | High |
| Gemini 4 Carbon, Argon | Low / Medium / High | Medium |
| Gemini 3.8 Flash | Low / Medium / High | Medium |
| Gemini 3.6 Flash | Minimal / Low / Medium / High | Medium |
| Gemini 3.5 Flash-Lite, 3.1 Flash-Lite | Minimal / Low / Medium / High | Minimal |
| Gemini 3.1 Pro | Low / Medium / High | High |
| Gemini 3 Flash | Minimal / Low / Medium / High | High |
| Gemini 3 Pro | Low / High | High |
| Gemini 2.5 Pro | Low / Medium / High | — |
| Gemini 2.5 Flash | Off / Low / Medium / High | — |
| Gemini 2.5 Flash-Lite | Off / Low / Medium / High | Off |

Gemini 3 and later always use reasoning. Minimal is the closest setting to off. Gemini 2.5 uses a reasoning budget of 0 tokens for Off, 1,024 for Low, 8,192 for Medium, and 24,576 for High. These match Google's OpenAI-compatible API mapping. A dash means no documented default, and the slider shows Default.

Tests on 2026-11-24 used the native Gemini API. Search and compaction results are in their respective sections.

- **Free-tier key, Gemini 3.5 Flash-Lite at its default level.** The model list was correct. It showed 22 models and a 1,048,576-token context for Flash-Lite. Listing a directory, reading a file, and answering took three steps of 1.1–1.6 seconds each, with 1,217–1,296 input tokens. Each call ID had the form `call_<number>` and carried a 196-character signature that Google accepted when returned unchanged.
- After one step with DeepSeek, the conversation switched back to Flash-Lite at High. The DeepSeek tool call was returned with the placeholder signature, and Google accepted both subsequent steps.
- During the same test period, Gemini 4 Hydrogen and Gemini 3.8 Flash consistently returned 503 with search disabled (“This model is currently experiencing high demand”). Both automatic retries also failed, taking 4.7–6.5 seconds for all three attempts. Flash-Lite frequently returned 503 as well. One request succeeded after a retry, two replies were interrupted midstream, and one request returned 503 on all three attempts. For gemini-2.5-flash, Google returned 404 and said the model was no longer available to new users, directing them to gemini-3.8-flash.
- After billing was enabled, Hydrogen at xHigh reported 2,380 reasoning tokens and returned a summary. Flash-Lite reported no reasoning token count at either Default or High.
- On the first request of a fresh conversation (system prompt, tool definitions, and one short question), Flash-Lite counted 1,217 tokens. With search on, the additional search tool and sentence in the prompt brought the count to 1,296–1,299.
- Gemini 3.8 Flash has not been successfully tested because it kept returning 503. Low, Medium, and High have not been compared. The OpenAI-compatible format, including its thought signatures, has been tested only with a mock service.

### Using local models

Ollama, LM Studio, llama.cpp, vLLM, and similar programs for running models on your computer expose OpenAI-compatible APIs that StarBench can use directly.

- In Settings → Models, select Add model → **Local model** (本地模型), choose a preset address, and save. The default is Ollama at `http://localhost:11434/v1`. Then choose a model at the lower right of the composer. No API key is required for a server on your computer or LAN. Replace `localhost` with the server's address if it runs on another machine.
- A model with function calling works best, such as `qwen3.5:9b` in Ollama. The server should parse its calls and return them as `tool_calls`. Start vLLM with `--enable-auto-tool-choice --tool-call-parser <parser>` (the Qwen 3.5 model card specifies `qwen3_coder`). Enable `--jinja` in llama.cpp.
- **If the server rejects tool definitions, StarBench falls back to text-based calls.** This can happen when Ollama reports that the model lacks tool support, vLLM lacks the flags above, or llama.cpp has `--jinja` disabled. StarBench resends the message once, appending tool descriptions to the system prompt. The model can write a call as `<tool_call><function=name><parameter=key>value</parameter></function></tool_call>`. StarBench applies the usual approvals, executes the call, and returns the result inside `<tool_response>`. A notice quotes the server's explanation, and the conversation continues in this mode. If a small model unfamiliar with function calling produces an unrecognized format, its output appears as ordinary text.
- **If the server accepts tool definitions but leaves calls in the reply text, StarBench recognizes and executes them as well.** This can happen with a missing or mismatched parser. It recognizes JSON in `<tool_call>` tags (`{"name": …, "arguments": …}`, used by Hermes and Qwen 2.5/3), `<function=…><parameter=…>` with optional outer `<tool_call>` tags (Qwen 3.5 and Qwen3-Coder), and a standalone untagged `{"name": …, "arguments": …}` block at the end of a reply, optionally fenced as code. The name must match an offered tool. An untagged call is recognized when the reply ends and is then removed from the displayed text. This applies only to servers on your computer or LAN. Internet providers parse calls themselves, so markup that a model on those services merely quotes, such as file content you asked it to show, is not taken for a call.
- **Increase the context length.** The system prompt and tool definitions alone can occupy several thousand tokens. With less than 24 GB of VRAM, Ollama defaults to a 4K context, so earlier details can fall out after just a few files. Adjust the context slider in Ollama's settings, or set the environment variable `OLLAMA_CONTEXT_LENGTH` (for example, `32000`) and restart Ollama. Ollama recommends at least 64000 for this use. Where VRAM is limited, aim for 16K or more if possible.
- The local reasoning slider offers Default, Off, Low, Medium, and High. Default omits the parameter and leaves the decision to the server. On models with a simple on/off switch, such as Qwen, Off disables reasoning and Low through High all enable it. Turning it off may help if generation is slow.
- Reasoning appears in a separate section whether the server returns it in `reasoning_content`, in `reasoning`, or in a leading `<think>` block.
- Some chat templates, including Qwen 3.5's, supply the opening `<think>`. If the server does not parse reasoning (for example, vLLM without `--reasoning-parser qwen3`), the reply begins with reasoning and contains only a closing `</think>` on its own line. For local or LAN services, the first time each model replies this way, StarBench moves the preceding text into Reasoning (思考过程) once the closing tag arrives. Subsequent replies display reasoning separately from the first character. Calls mentioned inside reasoning are not executed.
- If the local server is not running, both the model list and the conversation report that StarBench could not connect.
- LLaMA-Factory's API (`llamafactory-cli api`, default `http://localhost:8000/v1`) cannot stream with tools and requires strictly alternating messages. When a streaming request disconnects immediately, StarBench fetches the whole reply in one go, displays it after generation, explains the change in the conversation, and executes only one tool call at a time.
- Server-specific errors, such as FastAPI's `{"detail": "..."}`, are displayed as returned.
- A friend of the author ran Qwen 3.5 9B with reasoning off using LLaMA-Factory and vLLM. Other behavior was implemented from Ollama, vLLM, llama.cpp, and LLaMA-Factory documentation and source, the Qwen 3.5 chat template, and a real LLaMA-Factory error log. Local mock servers covered reasoning fields, `<think>` tags, lack of streaming with tools, unavailable servers, rejected tool definitions, and calls left in reply text. Apart from the Qwen run, none of this has been tested against real local servers.
- Text-based tools work only with models that emit one of the supported formats. In forced text-mode tests on two hosted models, StarBench executed DeepSeek's correctly formatted first call. On the second step DeepSeek switched to its own markers. The other model, grok, produced no call. StarBench displays unrecognized output as ordinary text. Both normally use native tool calls, which continue to work as usual.

### Debugging local models

The bundled Debug Panel plugin lets you adjust sampling parameters, send plain chat messages, and inspect exactly what the model received and returned. Enable it under Plugins in the sidebar. Select **Debug** (调试) at the right end of the bar above the composer to open the panel beside the conversation.

- **Sampling parameters** (采样参数). Temperature, Top-p, and maximum output length each have a toggle and a slider. You can also set a random seed and stop sequences. Only enabled settings are included, starting with the next message. A count beside Debug shows how many parameters are active.
- **Other fields** (其他字段). Enter a JSON object for provider-specific options such as `top_k` or `repetition_penalty`. The fields are merged into the request as supplied. LLaMA-Factory uses `presence_penalty` for repetition penalty. Enter it here too. StarBench controls fields such as `model`, `messages`, `tools`, and `stream`. The panel flags those entries and ignores them.
- Sampling overrides apply only to local or LAN providers by default. Turn off **Local models only** (只用于本地模型) at the top of the panel to apply them to all OpenAI-compatible Chat Completions services. Other API formats cannot take these overrides. The first line in Sampling parameters shows whether they apply to the current model.
- **Plain chat (no tools)** (纯对话（不带工具）). Enable this to see how a model behaves with just the conversation.
  - The request omits built-in tools, plugin tools, MCP tools, and provider web search. Servers that reject tool definitions also receive no tool descriptions in the prompt.
  - The only system prompt is the custom one you wrote for this provider under Prompt. If you did not write one, the request has no system prompt. It omits the built-in prompt, workspace path, OS and date, Skill list, and memory. StarBench does not read or write memory for that turn.
  - Attached files, Skills selected with **+**, the reasoning level, and enabled sampling parameters are sent as usual. xAI's conversation identifier is still sent as metadata outside the model's content. See the xAI caching discussion under “Usage and context.”
  - The memory commands (`/memory`, `/memory-add`, `/memory-edit`, `/memory-del`) need memory tools. If plain chat applies to the current model, a message with one of those commands cannot be sent. StarBench tells you to turn plain chat off first.
  - Earlier tool calls are represented as text. An assistant message names the tool and includes up to 300 characters of arguments. Its output goes into a subsequent user-role message labeled as historical tool output, with up to 2,000 characters per result and a `| ` prefix on each line so content in a result cannot pass for your words. Reasoning traces and material normally returned unchanged, such as signatures and encrypted reasoning, are omitted. The saved conversation stays unchanged. Once plain chat is off, the next message carries the full tool record as usual.
  - For subsequent requests, only the text of a plain chat reply is sent back. Anthropic signs reasoning for its original conversation, and the signature no longer applies once tools are reintroduced. Responses and Gemini follow the same handling. Reasoning already visible on screen remains available.
  - If the model still returns a tool call, StarBench displays a notice and neither executes nor saves the call. Calls written in the reply body appear as ordinary text.
  - Messages sent in this mode carry a Plain chat (纯对话) label that persists when you reopen the conversation. Debug also shows a Plain chat indicator while the switch applies to the current model.
  - Like sampling overrides, plain chat defaults to local or LAN models. Turning off Local models only allows it for all providers and API formats. Changes apply to the next message. Disabling the Debug Panel plugin also disables plain chat.
  - The small request that generates a conversation title and the context-compaction process still run as usual. Compaction uses the size of the request that plain chat actually sends.
  - Local mock servers verified plain chat. Four short turns against the real DeepSeek API (2026-11-24, deepseek-flash) confirmed that it accepted requests without tools or a system prompt, could answer from a previous tool result represented as text, and accepted the full tool history after switching back. Six real native Gemini API turns (2026-11-24, Gemini 3.5 Flash-Lite and Gemini 4 Hydrogen) accepted conversation-only requests with past searches and calls represented as text, subsequent requests with tools restored, and plain chat immediately after a stopped turn. For Anthropic and Responses, only the outgoing request format was inspected. A ChatGPT-plan request without a custom prompt has no system prompt in this mode, and acceptance by the service has not been tested. Plain chat has not been tried with real Ollama, LLaMA-Factory, or vLLM servers.
- **Request log** (请求记录). Each request in the conversation shows its time, model, finish reason, input and output tokens, and output speed. Expand a row to inspect and copy the parameters and headers sent, the full request body, reported usage, and the reasoning, answer, and tool calls StarBench received or recognized in the text. For Anthropic, the panel labels the body as StarBench's own representation. It keeps the latest 12 entries in memory until the app closes. API keys are excluded.
- Context length is configured on the server in Ollama and LLaMA-Factory, outside the request (see the previous section). The log's input token count helps estimate how much context was used.
- Usage comes from the provider (see “Usage and context”). Without a usage report, the log omits token counts and estimates speed from received chunks, marking it as approximate.
- The plugin was verified with local mock services. It has not been tested against a real local model server.

### Permission modes and trusted folders

The button at the lower left of the composer shows the current conversation's permission mode. Select it to change what the model can do **without asking**.

| Mode | Read files, list directories, search | Write or edit files | Run commands or use MCP and plugin tools |
|---|---|---|---|
| View only (仅可查看) | Allowed | Blocked | Blocked |
| Ask every time (每次询问), default | Allowed | Ask each time | Ask each time |
| Workspace edits (工作区内修改) | Allowed | Allowed | Ask each time |
| Full access (完全权限) | Allowed | Allowed | Allowed |

- New conversations start in Ask every time. Each conversation saves its own mode and restores it when reopened. A change made while work is running applies to the next tool call. A dialog already on screen still needs an answer.
- In View only mode, blocked calls show “Access denied (view only)” (存取被拒（仅可查看）) without asking. The model is told the conversation has read-only access.
- A call you refuse shows “Access denied” (存取被拒). A call interrupted with Stop (停止) shows “Cancelled” (已取消). These actions are your decisions, so their cards have a yellow border and a warning icon. Actual failures and timeouts appear in red text.
- Workspace edits grants automatic approval only to the built-in write and edit tools, which cannot write outside the workspace. Commands can operate beyond it and still require approval. Writing under `.git`, `.vscode`, or `.idea` also requires approval because Git and editors can run commands configured there.
- The button turns red in Full access mode. Commands can do anything your account can do, including outside the workspace. Use this mode only when you understand what the model is about to do.
- Plugin tools declared read-only and exempt from confirmation run directly in every mode.

Before the first conversation in a folder, StarBench asks **“Do you trust this folder?”** (信任这个文件夹吗？). Selecting it alone does not load or run anything in it. Trust allows the model to read its files without asking and sends what it reads to the provider. Writes and commands still follow the permission mode above. Cancel keeps the previous folder. StarBench remembers trusted folders until you remove the workspace from the sidebar. Folders used before upgrading are treated as trusted.

### Attaching files to a message

At the bottom left of the composer, select **+ → Add file…** (添加文件…). You can also drag a file onto the composer or paste one, such as a screenshot. Attached files appear in the composer. Select **×** on an attachment to remove it before sending. A message can have up to 10 files, including files outside the workspace.

- **Images.** PNG, JPEG, GIF, and WebP are sent as images. BMP and AVIF are converted to PNG. Images larger than 2,000 pixels on the long edge or 4 MB are resized first.
- **Text files.** Code, Markdown, logs, CSV, JSON, and other text up to 1 MB and 200,000 characters are placed before your message along with their filenames. StarBench can read UTF-8, UTF-16 with a BOM, and the system code page, such as GBK or Big5.
- **PDFs.** Files up to 20 MB are sent directly to Claude through the official Anthropic API, Gemini through Google's official API, and GPT through the official OpenAI API or ChatGPT sign-in. The model can read the text and layout. Context estimates use per-page estimates of about 1,500 tokens for Claude, 560 for Gemini, and 1,000 for GPT, using the low end of each provider's range. StarBench reads the PDF's page tree, decompressing it if necessary, or falls back to one page per 100 KB. If the PDF's own page count indicates that it alone exceeds the model's context (for example, a 700-page document for Claude with a 1M context), StarBench gives the model only its location from the outset and shows a notice without first compacting the conversation. A size-only estimate does not trigger this shortcut. Switching to a model with enough context sends the PDF directly. DeepSeek, Grok, local models, and third-party gateways receive only the file-location description described below, which is all that counts toward their context. As with images, the PDF is saved alongside the conversation for later use with a compatible model.
- If the service rejects a PDF, StarBench retries once with only its location and displays the provider's own explanation. Common reasons include too many pages, an oversized request, a damaged file, or a model that cannot read PDFs. For the rest of that conversation, the same model receives only the location. If the service reports that the conversation is too long, StarBench first compacts as usual. If it is still too long and contains a PDF, StarBench sends only the PDF's location.
- **Other files.** For Office documents, archives, audio, video, programs, and other types of any size, StarBench does not send the content. It gives the model only the filename, size, and full local path. The same applies to text above the limits, images over 30 MB, and PDFs over 20 MB. The model can try reading the file with tools and tell you if it cannot. The read and search tools work only inside the workspace. Reading a path outside it requires a command, subject to the permission mode. In View only (仅可查看), commands cannot run, so the model cannot read such a file outside the workspace. To identify a file's type, StarBench reads only a small prefix, even for very large files.
- Adding a text file over 1 MB or 200,000 characters, an image over 30 MB, or a PDF over 20 MB shows a “File too large” (文件过大) notification at the upper right. The attachment remains and only its location is sent. Hover over it to see the size and a note explaining that behavior.
- For files shared by location, the full path is sent to the model provider with the message. A typical path includes your Windows account name. The system prompt already contains the full workspace path. A file of this kind pasted from a web page has no local path. StarBench does not know where it is, and the model cannot read it.
- Folders cannot be attached. Dragging one in displays a notice that only files can be added.
- A text-only provider or a local model without vision rejects a request containing an image. StarBench then retries with only the filename and shows a notice. The image stays in the conversation and can be sent normally after switching to a model with vision.
- Images and PDFs are stored beside the conversation history, so these conversations take more disk space. Each image counts as about 1,500 tokens in the context estimate. In Debug Panel logs and records visible to observer plugins, a short description replaces the image or PDF data.
- Tests on 2026-11-24 used a solid red 96×96 PNG. In separate requests, deepseek-flash (reasoning off, Chat Completions), claude-haiku-5-5 (Low, Anthropic Messages), and grok-4.7 (Low, Responses) each identified red. In a separate text test, deepseek-flash correctly identified the second line of a three-line Markdown file. Image input via OpenAI's own API (key or ChatGPT sign-in) and Gemini has not been tested. Retrying with only the filename after image rejection has been verified only with a mock service. No real rejection has been observed. These tests used paste because the file picker and drag-and-drop could not be automated in that test. All three paths share the same file-reading code.
- On 2026-11-26 the debug protocol was used to drag real items into the composer, including a Word document, a 1.3 MB log, a disk image and a picture that each exceeded 30 MB, and a folder. The attachments and the “File too large” (文件过大) and folder notices matched the behavior above. The model deepseek-flash then received a log and Word document outside the workspace and a pasted file without a path. After approval for each command, it found the log's single ERROR line and read the document text. It said it could not read the pasted file and asked for its path. Other providers have not been tested with these attachment types.
- PDF tests on 2026-11-26 ran in View only, preventing the models from reading via commands. Both claude-haiku-5-5 and gemini-4-hydrogen directly identified a code word on page two of a two-page PDF. Gemini received the PDF before the text. The model claude-haiku-5-5 also accepted a 101-page PDF (159,774 cache-write tokens, about 1,550 per page) and identified the color on page 58. Anthropic returned 400, “The PDF specified was not valid,” for a file with a PDF header followed by garbage. StarBench retried with only its location and showed a notice. The model deepseek-flash received only a location description. In a separately launched test build that day, gpt-6.2-sol signed in with a ChatGPT Team account also identified the code word. The PDF was an `input_file` before the text. Neither OpenAI API-key format has been tested because no OpenAI API key was configured.

### Usage and context

Three meters appear below the composer after the first reply. Hover for a short explanation, or click for details. Click again, click elsewhere, or press `Esc` to close.

- **Conversation statistics** (会话统计). See messages sent (turns), requests to the model (steps, with another step for each tool use), model time, tool execution time excluding approval waits, average time to first token, and output speed.
- **Token usage** (Token 用量). Conversation totals distinguish uncached input, cached input, and output. Separate rows appear for reasoning or cache writes if the service reports them. Claude and OpenAI report cache writes, with OpenAI doing so for models from gpt-5.6 onward. The cache hit rate is the share of all input read from cache.
- **Context usage** (上下文). See the tokens in context after the latest request, the percentage of the model's context used, and what remains. The breakdown covers messages, reasoning, compaction summaries, tool calls and results, built-in tools, plugin tools, MCP tools, system and custom prompts, the Skill list, and memory. Categories are estimated from text length, then reconciled to provider-reported totals when available. Reasoning sent back with replies has no text to measure for this estimate. StarBench uses the part of the reported total that exceeds the text estimate. It is counted under Conversation messages if the provider has never reported reasoning tokens or StarBench does not yet know the sizes of the system prompt and tools.

**Reading the meters**

- Provider-reported numbers are saved with the conversation and survive restarts. A dash means the provider supplied no figure. A reported zero appears as 0. Local services generally do not report cache usage. LLaMA-Factory omits usage in streaming replies, so token counts show a dash and speed is marked approximate, based on the number of chunks received.
- Context length comes first from your manual setting, then from the provider (Anthropic, DeepSeek, and Gemini report it), then from StarBench's table of common models (DeepSeek, OpenAI, and xAI documentation checked on 2026-11-22). With no known length, only used tokens are shown. Select Set in the details card to enter a length per model. For local models, use the value configured on the server.
- To collect usage for streaming OpenAI-compatible requests, StarBench adds `stream_options`. If a provider explicitly rejects it, StarBench retries without it and omits it for that provider thereafter. Turn off Track usage and context in Settings → General to hide the meters and omit the field.
- StarBench cannot display your remaining ChatGPT plan allowance because OpenAI does not provide a query endpoint. Open the **Manage usage** (管理用量) link to check it.
- **xAI caching.** xAI caches input on the server that handled a request. If the next request lands on a different server, the earlier content has to be read again at full price. Following xAI's documentation, StarBench supplies a stable per-conversation identifier in the `x-grok-conv-id` header for Chat Completions or the `prompt_cache_key` field for Responses, helping xAI route requests to the same server. The identifier is derived from the conversation ID, reveals no message content, and is sent only to `api.x.ai` or one of its subdomains, including the regional endpoint `us.api.x.ai`. You can see it in the Debug Panel request log. Tests with grok-4.7 on 2026-11-23 had one cache hit in five follow-up requests without the identifier. Other requests reused just the first 1,152 tokens, including one with 8,249 input tokens. With the identifier, 15 of 19 Chat Completions requests and 5 of 8 Responses requests hit the cache, reusing more than 96% of previously sent input on hits. Each format had one miss after a gap of over 20 minutes followed immediately by a hit. Some requests missed even without a gap. xAI describes caching as best effort and may evict entries. At the documented rate for grok-4.7, cached input costs one quarter of the uncached rate.
- **OpenAI caching.** OpenAI locates cached input automatically, so StarBench supplies no identifier. On 2026-11-23, gpt-6.2-sol read four files and answered a follow-up in six requests. With an API key, previously sent input apart from the system prompt was read from cache beginning with the third request. The last request used 7,743 input tokens, 7,340 cached. Around 295 system-prompt tokens were uncached each time because gpt-6.2 and later place `instructions` after the conversation, outside the cache. New input is counted as a cache write on first use. The documented rates were 1.25 times ordinary input for writes and 0.05 times for reads. With ChatGPT sign-in, all six requests reported zero cache reads and writes. Sending the plan-style tool grouping with an API key still hit the cache, indicating a service-side difference. The documented `prompt_cache_options` and `prompt_cache_breakpoint` worked with an API key but were rejected on the plan route (`not supported on this model`). The ChatGPT plan route currently cannot use caching. Adding `prompt_cache_key` changed neither route's numbers. For gpt-5.6 and later the documentation says it partitions the cache by identifier without improving cache lookup.
- **Gemini caching.** StarBench uses neither Google's explicit cache nor an identifier. Google reports its automatic hits. In two Gemini 3.5 Flash-Lite conversations on 2026-11-24, cumulative hit rates after turn four were 14% and 16%. At the end, after compaction, they were 4% and 7%. Per-request cache reads were not recorded.
- When the context is nearly full, StarBench compacts it automatically. The bottom of the context card shows when this happens, next to **Compact now** (立即压缩). See the next section.

### Context compaction

As a conversation grows, each request carries more history and can eventually exceed the model's context limit. Before that happens, StarBench compacts the conversation in three steps, starting with the least expensive.

1. **Fit tool results to the available space.** Combined tool output in one step can use up to one quarter of the compaction threshold. At the default threshold of 80%, that is 20% of the model's context. Anything over the limit is cut off. A note at the end gives the number of characters omitted. The model can reread portions with `offset` and `limit`. Models with large contexts are unaffected because each result already has a 30,000-character cap. Small-context local models receive much shorter results.
2. **Clear older tool results.** At the threshold, StarBench replaces older results in the outgoing history with a note that they were cleared and can be read or run again. It keeps the most recent batch, roughly a quarter of current usage. This takes effect immediately without a model request. Loaded Skills are retained.
3. **Write a summary.** If usage still exceeds three quarters of the threshold after clearing results, or there is little to clear, the current model summarizes earlier messages and keeps the recent portion verbatim. The material given to the summarizer includes the model's search queries, pages found, and pages read, even when the reply never mentioned the search. After the summary, StarBench itself appends your first message and several of your latest messages verbatim, along with a list of files read or changed. Neither goes through the model for paraphrasing.

Compaction changes only **what is sent to the model**. The entire conversation remains on screen and on disk. A divider describes the action and shows usage before and after, initially as an estimate marked “about” (约), then as the provider's measurement after the next request returns. Select **View summary** (查看摘要) if one was written. Messages above the divider are dimmed to indicate the model no longer sees their original text. Cleared tool results are marked “Result cleared” (结果已清理). Expand one to see its full contents.

- **When it runs.** StarBench checks before each request. The default threshold is 80% of context. In Settings → General (设置 → 通用), you can set it to 50–95% or turn off Automatic context compaction (自动压缩上下文). You can also set a token ceiling (token 上限), such as 200K. Crossing it triggers compaction regardless of context length. Some providers charge by length, so a ceiling can save money on long-context models. Under the xAI price list checked on 2026-11-23, the entire grok-4.7 request costs double once its input reaches 200,000 tokens. A ceiling below that avoids the higher tier.
- **Unknown context length.** For most local models, automatic compaction needs either a configured token ceiling or a length entered in the context meter. If the provider explicitly reports that a conversation is too long, StarBench compacts and retries once. If the error gives a context length, the remaining requests in that turn use it.
- **Manual compaction.** Select Compact now at the bottom of the context card at any time. StarBench tells you when there is nothing to compact. The card is visible only when Track usage and context (统计用量和上下文) is enabled.
- **Stopping and failures.** Stopping while the summary is being written leaves the conversation as it was. If the service fails, returns no response, truncates at the output limit, or returns only reasoning, StarBench explains why and continues without a summary. It still clears eligible tool results. Neither partial output nor reasoning is used as the summary in those cases. There is one ambiguous case. A local model puts reasoning directly in the reply without an opening tag, StarBench has not seen it do that since startup, and the server reports normal completion midway through reasoning. In that case the reasoning is taken as the summary.
- **Usage.** Writing a summary is a real model request. Its tokens count toward usage, but it does not count as a conversation step. Conversation statistics gain a Context compaction row.

**Costs and limitations**

- **Caching.** Changing the beginning of a conversation forces the provider to reread everything after it, bypassing the cache. StarBench therefore waits until usage reaches the threshold and then reduces it to below three quarters of the threshold in one pass.
- **Claude reasoning.** Claude signs reasoning against everything that preceded it. Clearing or summarizing earlier content invalidates signed reasoning after the change. StarBench omits those blocks from subsequent requests. The visible Reasoning section stays intact and the model can continue reasoning normally.
- **Gemini thought signatures.** After compaction, StarBench returns the retained Gemini replies with their signatures intact. For Claude, it removes the signatures. On 2026-11-24, the real Gemini 3.5 Flash-Lite API accepted all three cases below with search enabled and returned correct answers after compaction. The two automatic tests used a 4,000-token ceiling.
  - Automatic compaction at the start of a turn summarized 11 earlier messages, including search replies. Usage fell from 4,432 to 1,666. Four subsequent file-reading and answering steps completed normally.
  - Manual compaction reduced usage from 4,249 to 1,893. The two retained turns contained search parts and signed parts.
  - Compaction mid-turn followed two file reads. The summary covered the question and first file, reducing usage from 4,297 to 2,822. The next request contained the summary and a cue to continue, followed by the second file's call with its pre-compaction signature and its result.

  Other Gemini models and longer conversations have not been tested. The summary request uses no tools or search. Excluding the model's reasoning from the summary has been verified only with a mock service.
- **Summaries lose detail.** StarBench clears tool results first to postpone summarization as long as possible. Small models produce summaries of limited quality.
- **Measuring context.** StarBench uses the provider's actual count for the last request, adds that reply's tokens including reasoning, then estimates new content added since. Providers count the same material very differently. Tests counted the system prompt and tool definitions at 2.3 times their text estimate for xAI, about 1.8 for Claude, 1.3 for DeepSeek, and 0.8 for OpenAI. xAI also counts all of each reply's reasoning tokens in every subsequent request. A reply a few hundred characters long can occupy more than 10,000 tokens. StarBench records the provider's token count for each reply and uses this measurement during compaction, so it does not have to rely on text length alone. The difference appears under Reasoning in the context meter when distinguishable, otherwise under Conversation messages. For local models that write reasoning in the reply body, with `<think>` or without an opening tag, StarBench omits that reasoning from future requests. It apportions the provider's output count by the relative text lengths of the answer and reasoning, counting only the answer toward context. Usage statistics still include the whole reply.
- **Why reasoning can count again.** Tests on 2026-11-23 compared the same conversation. With xAI Chat Completions, xAI retains each reply's reasoning server-side and reattaches it if the conversation prefix and reply text match exactly. xAI counts the same reasoning either way. Input was 8,249 tokens when StarBench sent it back and 8,317 when it omitted it on the next request. The increase was one new sentence. xAI documents no switch to disable this. With xAI Responses, the app receives encrypted reasoning to return. Input was 9,095 tokens with it and 2,569 without. xAI requires it unchanged for reasoning continuity and reliable caching. OpenAI's own API counts reasoning in the same way (1,718 input tokens with it, 1,018 without). DeepSeek requires all reasoning to be returned on requests with tools and counts it as input (2,413 with it, 1,538 without). StarBench follows each provider's requirements. Omitting reasoning can save input but loses the model's earlier reasoning. This context is reclaimed when compaction replaces that part of the conversation with a summary. xAI charges full price for a reply's reasoning on the immediately following request. Later requests on the same server can read it from cache at one quarter of the uncached price. See “xAI caching” above.
- **Without provider counts.** If the provider omits usage or Track usage and context is off, StarBench estimates from text length and can underestimate. A provider error reporting excessive length then triggers compaction and a retry.
- Tests with the official APIs covered clearing tool results, manual compaction, summarization, and continuing the conversation afterward. They used DeepSeek, Claude, xAI (Chat Completions and Responses), OpenAI (API key and ChatGPT plan), and Gemini (native API, Gemini 3.5 Flash-Lite on 2026-11-24). Neither OpenAI nor Gemini has produced a real “conversation too long” error in these tests to trigger compaction and retry. Only StarBench's recognition of the error wording has been checked. For Gemini, the usual wording (“The input token count … exceeds the maximum number of tokens allowed …”) has been tested only with a mock service. Local-model behavior has also been verified with local mocks.

### System prompts

Each normal request includes StarBench's built-in system prompt. It describes the model's role as a coding assistant, the workspace and system environment, and a few working rules. Select **Prompt** (提示词) at the right of the bar above the composer. **View built-in prompt** (查看内置提示) shows the exact text. You can also write your own.

- The built-in prompt describes “coding assistant” as the job and supplies the actual model and provider names, so the model can answer “Who are you?” or “Which model are you?” Without that information, some models gave only their role or identified themselves as another provider's model.
- If you ask a question in Simplified or Traditional Chinese, Japanese, or Korean, StarBench adds a final line to the built-in prompt that names the language and asks the model to use it for reasoning. DeepSeek otherwise defaulted to English in testing. With deepseek-flash, writing “reason in the user's language” had almost no effect, and switching the entire prompt to Chinese had none. A stronger instruction leaving language detection to the model produced Chinese reasoning in 3 of 7 attempts. Explicitly naming Chinese worked for all of more than a dozen questions tested, including tool calls, pasted English errors, and Max reasoning. Traditional Chinese input usually produced traditional characters. Japanese worked in one test and Korean in one of two. No such line is added for other languages.
- StarBench uses your most recent message in the conversation that contains Chinese, Japanese, or Korean for this instruction. A subsequent “ok,” path, or English error message does not reset the reasoning language. The reply language still follows your latest message.
- A custom prompt belongs to the current provider. Switching providers selects that provider's own prompt. The Prompt button changes color when a custom prompt is set.
- By default the custom prompt follows the built-in one, and the model sees both. Use this for ongoing preferences such as reply language or code style.
- Select **Replace the built-in prompt** (用它替换内置提示) to send your text followed by the environment lines the tools need (workspace, OS, shell, and date), the Skill list, and memory. This omits the built-in working rules, model name, and reasoning-language instruction. To retain Chinese reasoning, you can copy the last line of the built-in prompt. For a fine-tuned model, you can enter the system prompt used during training.
- Changes apply from the next message.
- Plain chat sends only the prompt you wrote, or no system prompt if you left it empty. See “Debugging local models.”

### Memory

Across conversations, the model can remember your habits and preferences, corrections you have given it, and project decisions that the code does not explain. Open **Memory** (记忆) below **Plugins** (插件) in the sidebar to manage those entries.

- Global memories apply to all workspaces. Workspace memories apply only to their own workspace. Each is a Markdown file under `memory/` in the application data directory, outside your project folder.
- The model uses `remember`, `forget`, and `recall` without routine approval. After a write, edit, or deletion, a notice above the composer lets you inspect or undo it for 8 seconds. The countdown pauses while you hover or the window is in the background. Entries resembling secrets, passwords, or personal information require confirmation before writing. A global memory the model creates or edits starts as pending and applies only to its originating workspace until you select **Make global** (设为全局) in the notice or on the Memory page. Explicit `/memory-add` or `/memory-edit` requests do not require that confirmation. The model must ask before changing or deleting memories you authored or edited yourself. These rules limit what hidden instructions in files or web pages can change across workspaces. The model can delete its own entries, and you can restore them from the notice. [Memory documentation](docs/memory.md#english)
- On the first turn, a conversation takes a memory snapshot and reuses it to keep the prompt prefix stable for caching. New memories written by the model join the list starting with the next conversation. Edits or deletions you make on the Memory page apply from the next turn.
- The default memory list limit is 3,000 tokens. Adjust it at the bottom of the Memory page. For small-context models the limit is 5% of context. The page also lets you choose Read/write (读写), Read only (只读), or Off (不用) per provider. By default, entries written during a local-model conversation are shared only with local models.
- Memory is sent with requests to the current provider. Select Off for a provider to exclude it, or disable the feature completely under Built-in features on the Plugins page.
- Type `/` or choose **+ → Commands** to use `memory`, `memory-add`, `memory-edit`, or `memory-del`. You can also ask the model directly to remember something or delete an entry.

See the [memory documentation](docs/memory.md#english) for more.

### Web search

The globe at the upper right of a model card enables the provider's own web search. The provider runs the search and visits the pages itself. StarBench does not open those pages on your computer or require a separate search key. Search terms and URLs are sent to the model provider, which already receives the conversation. A website receives whatever is included in the URL requested from it. Malicious instructions in a file or page could induce a model to include conversation content in a URL. Turn off web search when handling sensitive material. See [known issue N25](KNOWN_ISSUES.md#n25-the-provider-visits-urls-requested-by-web-search).

| Provider | API format | Tool | Pricing checked on 2026-11-23 |
|---|---|---|---|
| OpenAI (API key) | Responses | `web_search` | US$10 per 1,000 calls, plus tokens |
| OpenAI (ChatGPT plan) | Responses | `web_search` | Counts toward the plan allowance |
| xAI | Responses | `web_search` | US$5 per 1,000 calls, plus tokens |
| Anthropic | Messages | `web_search_20250305`, `web_fetch_20250910` | US$10 per 1,000 searches. No additional per-page fetch fee. Token charges apply to both. |
| DeepSeek | Chat Completions | `deepseek_web_search` | Token charges only |
| Google (Gemini 3 and later) | Gemini API | `googleSearch`, `urlContext` | First 5,000 searches per month free across Gemini 3 and later, then US$14 per 1,000, up to 1,500 per day. Billing is per query the model actually searches. Reading a URL incurs token charges only. Free-tier API keys cannot use search. |

- The globe is enabled only for the combinations in the table. It is disabled for other providers, gateways, and local models. xAI needs Responses because its Chat Completions format lacks search. Gemini needs its native Gemini API (the default) because its OpenAI-compatible format does not support search in chat.
- Each search appears as a Search web (搜索网页) row, and each fetch as Read web page (读取网页). Expand a row to see the pages found. When you click one of these links, StarBench asks first, then opens it in your browser, just as it does for a link in a reply. The provider executes the search or fetch itself without a local approval dialog.
- DeepSeek requires reasoning to use search alongside StarBench's tools. Tests without reasoning returned 400 (“client tools can only be used together with `deepseek_web_search` in thinking mode”). Setting reasoning to Off disables the globe and pauses search. The toggle retains its value and search resumes when reasoning is enabled again.
- With DeepSeek search enabled, `search`, `image_search`, `open`, and `find` are reserved tool names. A test on 2026-11-23 returned 400 with the message “the name `search` is reserved when `deepseek_web_search` is used.” StarBench sends its file search tool as `search_files` in that configuration and maps calls back to the original tool. With web search off, it uses the usual name.
- When enabled, the built-in prompt explicitly says that provider-side search and page reading are available alongside local file and command tools. It tells the model to search first when the facts might have changed or it is unsure, and to name the pages it used. Earlier wording only mentioned the option to search. On 2026-11-24, deepseek-flash claimed it lacked internet tools in 9 of 24 High/Low attempts to find the latest Electron version. With explicit wording it searched in all 16 attempts. It searched normally for other questions, such as TypeScript releases or the week's technology news, with either prompt. Results at Low varied as behavior on DeepSeek's side changed. Two hours later (2026-11-24 at 02:10), a freshly packaged build searched only once in 8 Low attempts. The Debug Panel confirmed the tool and prompt were present. All 4 High attempts searched.
- Search records are returned with the reply to the same provider for use on the next turn. In testing, xAI searched again when the record was absent. With search disabled, earlier search parts become a short description of the queries and pages read, without repeating page contents. In testing, Claude wrote citation markers into its reply as ordinary text when given the old search results without the search tool. When the search material was removed entirely, it denied having searched. Neither behavior has recurred since the short description was substituted.
- Claude Opus 5.5 binds signed thinking to the preceding conversation. Turning search off changes the tools and system prompt. On 2026-11-23, after two turns with search on, the third turn, sent with search off, returned 400 (“Invalid `signature` in `thinking` block … bound to a different conversation”). On Anthropic's official API, adaptive-thinking requests now include `thinking.block_binding.prefix_mismatch_behavior: "drop_block"` with the `thinking-binding-controls-2026-08-01` beta. A prefix mismatch makes the service drop the old thinking and continue. The visible reasoning is unaffected. Haiku 5.5 also accepted the setting. Editing the prompt or continuing on another day (which changes the date in the system prompt) also breaks the match and is handled the same way.
- Claude can search up to 8 times and fetch up to 8 pages per step, with up to 40,000 tokens per page. Anthropic allows it to fetch only URLs already present in the conversation. StarBench uses the direct-call versions of the tools because the newer version that filters results with code by default was slower and consumed more tokens in testing.
- Google's “Combine built-in tools and function calling” documentation, checked on 2026-11-23, lists combined search and function tools for Gemini 4 and 3 as a preview. Requests must enable `toolConfig.includeServerSideToolInvocations`, which defaults function calls to `VALIDATED` mode. Gemini 2.5 and earlier must choose one kind of tool, so their globe is disabled.
- Gemini returns each search and page read as `toolCall` / `toolResponse` parts with thought signatures. StarBench returns every part and signature unchanged on the next turn, as required by Google. Disabling search replaces those parts in earlier replies with a text description. Results show site names as titles and use Google's redirect URLs (`vertexaisearch.cloud.google.com/grounding-api-redirect/…`), which lead to the original page.
- The “Grounding with Google Search” section of the Gemini API Additional Terms of Service, effective 2026-03-23, requires Grounded Results and their Search Suggestions to be displayed together to the person who asked, without modification or intervening content. Except in specified cases such as conversation history, these results and suggestions may not be cached, stored, or analyzed. Google supplies the suggestions as HTML buttons linking to Google searches. They accompany each search's `toolResponse` (`search_suggestions`) and can also appear in the final `groundingMetadata.searchEntryPoint.renderedContent`. StarBench displays the suggestions exactly as Google supplies them below the corresponding Search web row, always expanded and following the app's light or dark theme. They appear in an isolated frame without scripts or access to the app. A button opens the corresponding Google search directly in your browser. Suggestions are stored with the reply and reappear when you reopen the conversation.
- **Gemini test results, 2026-11-24**
  - With a free-tier key, Google returned 429 “You exceeded your current quota” within 0.1 seconds for every search-enabled request without identifying the quota. The same key worked with search off, consistent with the price list at the time, which said search was unavailable on the free tier. For a 429 with search enabled, StarBench adds a hint to turn search off if you are using a free-tier key.
  - The following tests used the paid tier after billing was enabled.
    - Gemini 3.5 Flash-Lite (default Minimal) correctly identified the latest stable Electron version with links in 2.5 seconds, using one search, two queries, two pages, 1,296 input tokens, and 113 output tokens. Next it was asked to read a file and find the Node.js LTS version. It located the file with StarBench's search tool (0.9 seconds), then used Google Search and answered (3.4 seconds). Google accepted the previous search parts and signatures. After search was turned off, a follow-up answered normally in 0.8 seconds.
    - Gemini 4 Hydrogen at xHigh searched twice and fetched pages twice. Neither of the first two URLs opened, then the second fetch read three Google redirect links. It correctly identified the TypeScript version in 44 seconds, using 2,006 input, 581 output, and 2,380 reasoning tokens, with a reasoning summary. This question was sent after switching from Flash-Lite and turning search off and back on. Google accepted all the earlier signatures sent with it.
  - The response returned search and fetch results part by part as documented, using `toolCall` / `toolResponse`, with `groundingMetadata` in the last event.
  - Each search's `toolResponse` carried a signature of 27,376–56,440 characters that had to be returned verbatim. Google's search calls had signatures of 412–2,708 characters, versus 196–204 for function calls and the end of an answer. A search can add tens of KB to the saved conversation, but Google does not count signatures as input tokens. After a 27 KB signature, the next request grew by only 116 input tokens.
  - Search Suggestions used 4.6–5.2 KB of HTML per search and displayed as an 820×50 row of buttons in both light and dark themes without errors. Simulated clicks requested the corresponding Google search (`https://www.google.com/search?q=…&client=app-vertex-grounding&safesearch=active`).
  - The model often fetched the Google redirect link from a search result. The Read web page row displays that URL and uses the result title for the page.
  - Google can also interrupt a reply with a 503 under high demand. StarBench shows the error and does not save the partial text.
- Tests on 2026-11-23 asked for the latest stable Electron version. DeepSeek deepseek-flash (3.6 seconds), Grok grok-4.7 (3.0 seconds), and Claude Opus 5.5 (4.4 seconds) all answered correctly with URLs. With ChatGPT sign-in on 2026-11-24, gpt-6.2-sol at xhigh answered correctly with links in 26.5 seconds. Follow-ups worked with search both on and off. At first, with plan sign-in, StarBench did not request the list of pages found, so the search record held only the queries. Once StarBench requested the list, a 31.3-second retest confirmed that the plan route accepted it too. The four searches listed 20, 20, 20, and 6 pages respectively. The API-key route also requests the list but has not yet been tested.

### Signing in with a ChatGPT plan

API keys use metered billing separate from chat subscriptions. OpenAI offers an official sign-in flow for open-source apps that counts requests against your ChatGPT plan allowance. StarBench uses that flow. It does not emulate the official client or read your web session. [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source)

- In Settings → Models, select **Continue with ChatGPT**. You can also choose Add model → **Sign in to an OpenAI account** (登录 OpenAI 账户) and then select that button. Sign-in and authorization take place in your own browser. StarBench never sees your password. After approval the browser returns to `http://127.0.0.1:1455/auth/callback` on your computer, or another port if that one is occupied, where StarBench receives the result.
- Sign-in tokens are encrypted locally. They expire hourly and StarBench renews them automatically. When you sign out, StarBench asks OpenAI to revoke access. If it cannot reach OpenAI, it tells you so you can disconnect StarBench in ChatGPT settings.
- Your account's plan determines which models are available. StarBench reads the list returned by OpenAI.
- At the usage limit, StarBench stops and links to the ChatGPT usage page. It does not switch to another billing method on its own.
- OpenAI labels this feature a preview. Availability depends on your account and OpenAI's rollout. StarBench sends the required `store: false` setting, requests streaming responses, and groups tools in one namespace.
- ChatGPT Business workspaces need administrator approval. In External access, allow use of the ChatGPT plan for “All open-source software (OSS).” Otherwise the sign-in page reports that the organization restricts access to this open-source app (`3p_delegated_access_policy_denied`). [OpenAI admin console](https://admin.openai.com/external-access)
- Sign-in, model selection, and chat were tested with a real ChatGPT account. Less common paths such as token renewal, usage exhaustion, and revocation were implemented from the documentation and have been verified only with the [local mock sign-in service](test/fake-chatgpt.ts).
- The sign-in button uses OpenAI's recommended “Continue with ChatGPT” wording and the ChatGPT icon. The supplied black and white assets are used unchanged. The dark theme uses the black icon on a light button and the light theme does the reverse. [Button assets](src/renderer/src/assets)

You can sign in to multiple ChatGPT accounts at once.

- To add another account, select Add model → **Sign in to an OpenAI account** in Settings → Models. Other signed-in accounts stay connected.
- Each account has its own entry with its email underneath. The model picker at the lower right of the composer groups models by “Name (email).” Choose a model from the group for the account you want to use.
- An account here is one person in one workspace. A personal plan and a Team workspace under the same email appear as separate entries with the same email address. Choose the workspace on OpenAI's sign-in page. As OpenAI's documentation specifies, email and user ID do not distinguish workspaces. StarBench stores each registration under its client ID.
- Additional accounts are named ChatGPT 2, ChatGPT 3, and so on. Rename them on their Manage (管理) page, for example “ChatGPT Personal” and “ChatGPT Team.”
- Signing in to the same workspace again updates the existing entry instead of adding a duplicate.
- OpenAI sometimes rejects credentials just issued by its sign-in page (`invalid_grant`). StarBench follows OpenAI's documentation and automatically requests them once more. The browser shows the account chooser again. StarBench reports an error if the second attempt also fails.
- Signing out or removing an account affects only that entry. Tokens are stored and renewed separately for each account.
- A usage-limit or expired-sign-in notice names the affected account.
- The local mock service covered sequential sign-in to two accounts, sending from each, two workspaces with one email, signing in to the same workspace twice, and automatic retry after rejected credentials. A real attempt to sign in to a second workspace on 2026-11-24 returned `invalid_grant`. Automatic retry was added afterward.
- On 2026-11-25 a Team workspace using gpt-6.2-sol and a personal plan using gpt-6-luna were signed in under the same email. Each sent a message concurrently and received an answer from its own account. Both stayed signed in. The test did not establish whether an automatic sign-in retry occurred, and neither token expired during testing.

Other providers' subscriptions cannot be used this way. Anthropic does not allow third-party apps to offer Claude.ai sign-in or use its subscription allowance. xAI has no public sign-in method for third-party apps. Both providers require an API key in StarBench.

### Running multiple conversations

- The sidebar stays usable while a conversation works. Open another conversation, select New conversation, or use **+** on a workspace row and send a message. StarBench imposes no limit on simultaneous conversations. Each makes its own provider requests and is subject to the applicable charges and rate limits.
- A spinning ring beside a title marks active work. A yellow raised hand means the conversation is waiting for you to allow or deny a tool call. A blue dot means it finished while you were elsewhere and clears when you open it.
- Switching back to a running conversation shows everything produced so far and continues streaming. Approval dialogs belong to the conversation that requested them. If it is out of view, a notification at the upper right tells you one is waiting.
- The Stop button to the right of the composer stops only the visible conversation. Open another conversation to stop it.
- A running conversation cannot be renamed, archived, or deleted. Its workspace cannot be renamed, archived, or removed until that turn finishes.
- Model and reasoning selections are global. Each message uses the model selected when you send it. Changing the selection affects later messages, and a turn already running continues with its original settings.
- Two conversations can work in the same folder at once. If they edit the same file, the last write wins. Assign them different files or use separate folders to avoid overwrites. Git repositories also support separate worktrees as described below, subject to the r.14 restrictions.

### Using a Git worktree for a conversation

If you use 0.1.0-r.14, first read the worktree restrictions in the warning at the top of this page. They come from the [0.1.0-r.14 release notes](https://github.com/Longying-2403/StarBench/releases/tag/v0.1.0-r.14).

A Git worktree is a second checkout of the same repository in another folder, on its own branch. In a worktree conversation, the model edits that checkout. The folder you normally use (the “main checkout” below) stays as it is until you merge the changes back.

**Starting a worktree conversation**

- For a new conversation in a Git repository, the bar above the composer shows a Worktree toggle beside the folder. It starts off. The selected folder must be the repository root containing a `.git` directory. A subdirectory does not qualify. Git must be installed.
- The first time you turn it on for a repository, StarBench asks “Allow Git to run in this repository?” (允许在这个仓库里运行 git 吗？). Manage approvals in Settings → General under Repositories where Git may run (可以运行 git 的仓库). Removing an approval prevents further Git operations there. Existing worktrees stay on disk. To check status, merge, or delete one, select **Allow Git…** (允许运行 git…) in the bar above its conversation's composer. Trying to delete the conversation tells you where to re-enable it.
- After enabling the toggle, select the suggested name (for example `1125-1`, a date and sequence number) to edit it. Names can contain lowercase letters, digits, and hyphens. Sending the first message creates the worktree and starts the conversation in it. A warning appears if another worktree or branch already has the name. If you send the message, StarBench selects the next free name and reports it at the upper right.
- StarBench explains how to handle two common creation failures.
  - Git may distrust a repository owned by another user or stored on a drive that does not record ownership (such as exFAT or a network drive). If it is genuinely your repository, run the suggested `git config --global --add safe.directory "path-to-repository"` once and retry. That one command is enough. Git treats the nested worktree as another folder and would otherwise ask again. Once Git trusts the repository itself, StarBench also tells Git about the worktree it created there. It does this only for a repository Git already trusts. If a repository with an existing worktree later becomes untrusted, for example after moving to exFAT, status, merge, and deletion show the same guidance.
  - The worktree sits inside the repository, so each path in it is about 30 characters longer than in the main checkout. Creation fails if a path exceeds the 260-character Windows limit. Try a shorter worktree name or repository path, or configure Git for long paths (`git config --global core.longpaths true`). StarBench cleans up a partially created worktree.

**Location and contents**

- Worktrees live under `.starbench\worktrees\name` in the repository, on branches named `starbench/name` starting at the main checkout's current commit. StarBench adds an entry to `.git\info\exclude` so `git status` and `git add` in the main checkout ignore `.starbench`. File searches in main-checkout conversations skip it as well.
- Uncommitted changes and ignored files such as dependencies and local `.env` files are absent from the worktree. Programs running in it can still resolve `node_modules` in the main checkout, so most JavaScript projects do not need a second dependency installation.
- Line endings follow your Git `core.autocrlf` setting. With `true` (the default installer option in Git for Windows), worktree files use CRLF. Files touched in the main checkout by a merge also use CRLF. Git still considers those line endings equivalent.
- The sidebar lists the conversation under its repository, with a branch marker to the right of the title. Folder trust and workspace memory belong to that same repository.

**During a conversation**

- The bar above the composer shows “Repository › worktree,” a changed-file count, and a **Merge into …** (合并到 …) button. The branch name on the button is the current branch of the main checkout.
- The model gains five tools. It can check status without asking. Committing worktree changes, merging new commits from the main checkout into the worktree, and choosing a side for a conflicted file are treated like file edits under Workspace edits (工作区内修改), because they change only the worktree. Merging the worktree into the main checkout writes outside the conversation's folder and requires approval in every mode except Full access.

**Merging**

- Select Merge into… or ask the model to merge. StarBench first commits any uncommitted worktree changes using the conversation title as the commit message.
- The main checkout can only fast-forward to the worktree commit. It is never left half-merged. If the main checkout has new commits, StarBench first tries to merge them into the worktree. If there is a conflict, the merge into the main checkout stops, leaving both sides in place. Conflicts can be resolved in the worktree before trying again.
- Conflicted text files can be resolved by editing out the conflict markers, which StarBench checks even in large files. Binary files and modify/delete conflicts have no markers. If such a file is still in its conflicted state, StarBench declines to commit or merge and asks the model to use the side-selection tool to keep the worktree or main-checkout version, including deletion if that side deleted it. Choosing one side discards the other side's changes to that file. You choose which version to keep. The model is instructed to ask when you have not specified a side, but it may not always do so. Workspace edits and Full access do not prompt for the side-selection step. Workspace edits still prompts before merging into the main checkout. The tool handles one file at a time. Passing a directory does not modify its contents. To help explain what is at stake, conflict details list the last two commits touching each side (short hashes and subjects) for up to 12 files. Merge commits are excluded so an earlier merge from the main checkout does not count as a worktree change. For a renamed or moved file, both names are considered and the other name is shown. Invisible characters in subjects, including control, bidirectional, and zero-width characters, become spaces. Long subjects are truncated at character boundaries. StarBench runs this inspection with its own Git integration rather than asking the model to invoke Git through the shell, where repository-configured programs such as filters could run. Files with a repository-specified merge driver use the same side-selection handling because StarBench does not run that driver.
- StarBench also stops a merge if it would overwrite uncommitted files in the main checkout and identifies the files involved. This includes an existing file in the path of a new tracked file, even when the existing file is ignored. For example, the main checkout could have a local `.env` where the worktree added a tracked file of the same name. Git itself would silently overwrite the ignored file. StarBench prevents that. Unrelated uncommitted changes are left alone.
- A completed merge is recorded in the conversation and in a notification at the upper right. Select **View** (查看) to see the changed files or **Undo** (撤回) to return the main checkout to its pre-merge state. Undo is available only while the main checkout is on the same branch and commit as immediately after the merge. Switching branches, even to one at the same commit, disables it to avoid moving the wrong branch. Worktree commits remain available for a later merge.

**Deleting a worktree**

- Deleting its conversation also deletes the worktree and its branch. If it has unmerged changes, StarBench asks for confirmation. Confirming discards those changes irreversibly. Archiving keeps the worktree.
- When a worktree contains a junction to another folder, such as a linked `node_modules`, removal deletes only the junction and leaves its target intact.
- Windows can block removal while a program is running in that folder, such as a development server, or another process has a file open. StarBench keeps the conversation and reports the path. Close the program or file and retry.
- For a worktree you locked with `git worktree lock`, deleting the conversation asks whether to unlock and delete it and shows the reason recorded when you locked it. If there are unmerged changes, the prompt asks whether to discard them. Confirming with **Unlock and delete** (解锁并删除) also unlocks and deletes the worktree.
- If a worktree folder lacks the `.git` file written by Git, or the file points outside this repository, StarBench stops treating the folder as a worktree and does not run Git in it. Git there could otherwise find the main checkout or another repository. Deleting the conversation cleans up the folder, with confirmation if files remain.
- After you remove repository approval in Settings → General, StarBench cannot delete a conversation whose worktree still exists because removal requires Git. Deleting from a conversation's menu shows a notification with **Open conversation** (打开会话). Removing an entire workspace stops before deleting any of its conversations, and a red box below the sidebar names the one blocking removal. Open it and select **Allow Git…** (允许运行 git…) in the bar above the composer before retrying. A conversation whose worktree folder and branch are both gone can be deleted without Git.

**How StarBench runs Git**

- StarBench runs Git only in repositories you have approved. Its operations are local and do not push or pull.
- It skips repository hooks and programs specified in the repository's `.git/config`, such as filters, merge drivers, signing programs, and file monitors. Your global Git configuration still applies, including a globally installed Git LFS. StarBench declines to run Git in repositories that redirect the working directory using `core.worktree`.
- Git itself decides trust from ownership and `safe.directory`, and StarBench follows that decision. It performs no Git operations in a repository Git distrusts. The only exception is the nested worktree described above. Once the repository itself is trusted, StarBench also tells Git about the worktree it created inside it.
- StarBench uses UTF-8 for its Git operations. Even if your configuration uses another encoding for output or commit messages (`i18n.logOutputEncoding` or `i18n.commitEncoding`, commonly `gbk` on Chinese Windows systems), StarBench reads subjects correctly and does not label its own commits with that encoding. This does not affect Git in your terminal.
- These conventions apply to Git operations launched by StarBench itself. When the model uses the Run command tool to invoke Git, the normal command permission rules apply.

### Links and code in replies

**Confirming before opening a web page**

- Clicking a web link in a reply or a web-search result opens a dialog with the complete URL and the site highlighted. Cancel has focus by default. Select Open to launch it in your browser, or Copy URL to copy the address.
- The model writes the link text, which can differ from its destination. A malicious instruction in a file or web page could also cause information to be included in the URL. Opening it sends that information to the site.
- Select “Don't ask again” to open future links to this origin directly. The origin includes the scheme, hostname, and port if present. For example, `https://github.com`, the same host using `http://`, and `docs.github.com` are separate. Settings → General → Sites that no longer require confirmation lists up to 200 exceptions and lets you remove them.
- The dialog adds a warning if the URL contains a username before the host, as in `https://github.com@another-site.example/`. Internationalized hostnames are displayed in their ASCII form (starting with `xn--` where applicable) to help distinguish lookalike names.
- Ctrl-click and middle-click use the same confirmation process.
- Google Search suggestion buttons go directly to the search page as required by Google's terms (see “Web search”). StarBench's own links, including the repository in Settings → About and the download page from update checks, also skip this prompt. Workspace file links keep their usual local-file handling.

**GitHub links**

- Links to github.com have a GitHub icon. Link text consisting of a commit hash is displayed as a small label.
- References of the form `owner/name#12` become links in any workspace.
- In a clone of a GitHub repository, StarBench also links the following references without an explicit URL.
  - “PR #5,” “pull request #5,” “拉取请求 #5,” or “合并请求 #5.”
  - “Issue #7” or “议题 #7.”
  - A hash after “commit” or “提交,” optionally separated by words such as “号,” “是,” or “hash,” or by a colon. The hash must contain both letters and digits and be 7–40 characters long. Inline code is supported.
- StarBench reads the owner and repository name from the origin URL in `.git/config` without running Git.
- StarBench does not check these references with GitHub. A wrong number or hash leads to a missing page. Text in fenced code blocks and existing links is left as written.

**Code blocks**

- Each code block has a language label and a Copy button. Long lines scroll horizontally, and copying preserves the code as shown.
- Syntax highlighting uses highlight.js for more than 30 common languages, plus PowerShell, Dockerfile, and batch files. Both themes use blue for keywords and built-in commands, green for strings, orange for variables, purple for numbers and literals such as `true`, and gray for comments.
- An unlabeled block is titled Code and shown without highlighting or language detection.

**Conversation markers**

- Starting with the second turn, a marker on the left edge corresponds to each message you sent. The turn currently in view has the longest and brightest marker.
- Hover over a marker to enlarge it. Nearby markers taper in length and a card previews the start of the message and reply. Clicking jumps to the message and briefly highlights it.
- Markers move closer together in long conversations. When there are too many, only the range near the current position is shown.
- Use Tab to focus the markers, the up and down arrows to move between them, and Enter to jump.

### Other behavior

- Switching models mid-conversation carries over text, tool calls, and results. Private reasoning material, including encrypted or signed blocks, is returned only to the provider that produced it.
- Some Anthropic models may decline a request for safety reasons. On supported models, StarBench asks the service to switch automatically to another model to answer, using its beta `fallbacks` feature. If that fails, the conversation displays the refusal.
- Incomplete tool arguments, for example when output is truncated, prevent the tool from running. StarBench returns the error to the model so it can try again.
- When StarBench truncates content, it cuts at character boundaries, preserving emoji and uncommon characters. Limits include 30,000 characters for tool results and 300 characters for a line in search results. Long tool and Skill descriptions are also shortened. A note at the end of each truncated tool result gives the number of characters omitted. Before sending, StarBench scans the whole request and replaces any unpaired surrogate with U+FFFD. Older versions could leave half a character behind and cause the service to reject every subsequent turn. After upgrading, an affected conversation can continue. [Known issue B26](KNOWN_ISSUES.md#b26-truncation-left-half-a-character-and-every-later-turn-failed)
- Fast Mode uses each provider's own switch on official endpoints only. For OpenAI it sends `service_tier: "priority"` with either an API key or ChatGPT sign-in. The plan route does not accept the newer `"fast"` name, so both routes use the older value. For Anthropic it sends `speed: "fast"` (currently Claude Fable 5.2, Mythos 5.2, and Opus 5.5). DeepSeek and xAI have no such option. StarBench does not yet expose it for Gemini.
- Availability depends on the model and account. If the provider rejects Fast Mode, StarBench resends at normal speed, disables the switch for that model, and explains the change in the conversation. Exhausting Anthropic's separate Fast Mode rate limit also sends that request at normal speed.
- When a provider does not report a model's supported reasoning levels, StarBench uses its default table. The provider may reject a level offered by the slider. For example, xAI's `grok-4.20-0309-non-reasoning` returns 400 for any request specifying a level.
  - If an OpenAI-compatible, Responses, or native Gemini service rejects the level (including DeepSeek, xAI, OpenAI, Gemini, local models, and other compatible servers), StarBench retries this message once without it. On success it clears the selected override, quotes the provider's explanation, and stops sending that selection on later messages. If the retry fails it shows the error and keeps the selection.
  - For an unrecognized model, clearing the selection restores Default and omits the parameter. A recognized model returns to its preset, which StarBench still sends. If even the preset is rejected, for example by a gateway that does not support this parameter, every message is rejected once and then resent, with a notice in the conversation on every turn.
  - The native Gemini API receives no reasoning level for non-reasoning models. For reasoning models, known names offer only the levels in Google's documentation. Other names, including aliases such as `gemini-flash-latest`, Gemma models, and new names, use the default table and send the selected level verbatim. If Google returns 400 (`INVALID_ARGUMENT`), StarBench retries as described above. One such message reads “Thinking level MINIMAL is not supported for this model. Please retry with other thinking level.”
  - For Anthropic, StarBench first queries whether the model supports levels and omits the setting if it does not. Selecting a level an older model does not recognize, such as Max, still produces the provider's error.
  - On 2026-11-25, xAI's real `grok-4.20-0309-non-reasoning` at High rejected the first request, accepted the automatic retry, returned to Default, and answered the next message on the first attempt. The same day, real Gemini 4 Hydrogen, Gemma 4 31B, and `gemini-flash-latest` each answered after one retry, with Google's explanation displayed and the override cleared. Hydrogen answered the next message in the same conversation on its first attempt. The Responses path has been tested only with a local mock. Older Gemini models using a numeric `thinkingBudget` have not been tested against the real service. `gemini-2.5-pro` was already returning 404 for new users.
- Title generation is a separate small request after the first completed reply. It sends the current model only your first message (up to 1,500 characters, with filenames only for attachments) and the first 800 characters of the reply. It omits tools, search, and Fast Mode and selects the provider's lowest reasoning level, leaving it unspecified for local models or others with no configured level. The request is excluded from the visible conversation, turn count, and usage statistics. The provider bills it normally and the Debug Panel can show it. StarBench keeps the existing title if the result is empty, exceeds 40 characters, or takes more than 45 seconds. If a stopped or failed first turn left no answer, title generation waits until a reply exists.
- Message timestamps are saved locally with the conversation and excluded from provider requests. Messages predating this feature have no timestamp. Completion time appears once at the end of a turn, after generation and any tool calls.
- An error ending a turn, such as a provider 400, is saved locally at the end of that turn and is excluded from provider requests. It remains visible after switching conversations or restarting. Each conversation retains its latest 50 errors. Older errors from before the feature cannot be restored.
- An update check makes one request for published releases at `https://api.github.com/repos/Longying-2403/StarBench/releases`. The request includes no API keys, sign-in details, or anything about you. As with any website, GitHub sees the computer's network address and that StarBench made the request. To avoid this contact, leave automatic checking off and do not select Check for updates.
  - Recognized tags look like `v0.1.0-r.N` (a revision) or `v0.2.0` (a final release without a revision number). Published prereleases count. Drafts are invisible. For the same base version, a final release ranks above every numbered revision. Other tag formats are ignored.
  - When a newer version is found, StarBench builds the GitHub release URL from the tag. It does not use a URL supplied in the response or display the release note text.
  - Selecting Check for updates again within one minute makes no new request. GitHub allows 60 unauthenticated requests per network address per hour. At the limit, StarBench suggests trying again in an hour.
  - An automatic check that finds an update shows one notification at the upper right for that version. A failed automatic check produces no notification. You can see it only on the About (关于) page.
  - The last check time and result are stored in `updates.json` in the app data directory. While an update is available, a cloud-and-arrow button stays beside Settings at the bottom of the sidebar (above Settings when collapsed). It disappears after the newer version is installed.
  - Both manual and automatic update checks are labeled Beta and may not work in beta builds. Before any GitHub releases existed, the result was “No published releases yet.”

## Development

Run these commands from the repository root.

```sh
npm test            # Run the tests
npm run typecheck   # Check types
npm run build       # Build into out/
npm start           # Run the built app
```

To keep development sessions and settings separate from your own, point StarBench at a different data directory.

```sh
# macOS / Linux
STARBENCH_USER_DATA=/path/to/a/scratch/folder npm run dev
```

```powershell
# Windows PowerShell
$env:STARBENCH_USER_DATA = "D:\scratch\starbench"; npm run dev
```

Only one StarBench instance can use a data directory at a time. Starting a second brings the existing window to the front. If the installed app is open, `npm run dev` exits immediately unless you choose a different data directory as shown above. With separate directories, both can run at once.

To debug ChatGPT sign-in with a local stand-in for OpenAI, start StarBench with this setting.

```powershell
$env:STARBENCH_SIGNIN_TEST_SERVER = "http://127.0.0.1:9555"; npm run dev
```

In this configuration StarBench shows the sign-in URL in Settings without opening a browser automatically or using accounts signed in with OpenAI. The tests use the same local service, `startFakeChatGpt(9555)`, defined in [`test/fake-chatgpt.ts`](test/fake-chatgpt.ts).

## Packaging a standalone app

```sh
npm run dist
```

On Windows, for example, the following files are written to `dist/`.

| File | Description |
|---|---|
| `StarBench-<version>-win-x64-setup.exe` | Installer for the current user. No administrator privileges are required. You can choose the installation location. |
| `StarBench-<version>-win-x64.zip` | Portable package. Extract it and run `StarBench.exe`. |

A packaged app runs without a separate Node.js installation. The first time you package it, electron-builder downloads the packaging tools.

**Packaging notes**

- **The installer is unsigned.** On the first launch after downloading it, Windows shows “Windows protected your PC.” Select More info → Run anyway to continue.
- The packaged build enables Electron safety fuses. It cannot run as Node.js, ignores `NODE_OPTIONS` and `--inspect`, and checks `app.asar` for tampering at startup.
- The installed, portable, and source versions share one data directory (`%APPDATA%\StarBench` on Windows) so conversations, settings, plugins, and Skills are available across all three. Conversation images are stored separately in `attachments` within that directory. Copy it together with `sessions` when backing up or moving. Uninstalling the app leaves this directory in place.
- Local MCP servers launched with `npx` or `uvx` still need Node.js or Python installed on the machine. StarBench does not bundle these runtimes for them.
- Packages have been built and verified only on Windows. On macOS and Linux, the same build command must run on the respective operating system. Those builds have not been tested.

## Security notes

**Version 0.1.0-r.8 and earlier had nine security issues fixed in 0.1.0-r.9. Version 0.1.0-r.11 and earlier had another nine security and privacy issues fixed in 0.1.0-r.12.** If you still use one of those older versions, do not select a folder of unknown origin, such as an extracted download or someone else's repository, as your workspace. On newer versions, keep Ask every time enabled when handling such folders and avoid Workspace edits and Full access. See the [known issues](KNOWN_ISSUES.md#english). Version 0.1.0-r.14 also has unresolved security issues and operations that can lose files. See the [release notes](https://github.com/Longying-2403/StarBench/releases/tag/v0.1.0-r.14). The warning at the top of this page translates their opening section.

Report a new security issue privately to the author using the repository's [private vulnerability reporting form](https://github.com/Longying-2403/StarBench/security/advisories/new). Do not open a public issue for it.

The [known issues list](KNOWN_ISSUES.md#english) covers security issues and bugs, including resolved ones, with severity, the version where each was found, impact, workarounds, and fixes.

### Other precautions

- **Commands can operate outside the workspace.** Path checks apply only to the file tools. Once allowed, a command can do anything your user account can do. Read it before approving. Full access allows every command without prompting, and that mode persists with the conversation across app restarts until you change it.
- **In Workspace edits mode, project scripts can change without a prompt.** From 0.1.0-r.12 onward, writes inside `.git`, `.vscode`, and `.idea` still need approval. Project scripts, such as the scripts in `package.json`, are treated as ordinary files in this mode. They can be changed without a prompt, and the changes take effect when you later run the corresponding script. Review the changes before running it. Keep Ask every time enabled for folders of unknown origin. [Known issue S10](KNOWN_ISSUES.md#s10-workspace-edits-could-allow-indirect-command-execution)
- “Don't ask again in this conversation” applies to the tool type. Selecting it for Run command allows all subsequent commands in that conversation without asking until StarBench restarts.
- **Trusting a folder is not a security boundary.** It only confirms that you know the model will read the folder and that its contents will be sent to the model provider. Folders of unknown origin, such as downloaded archives or other people's repositories, can contain instructions aimed at the model. After trusting such a folder, keep Ask every time (每次询问) enabled and read each command before allowing it.
- Attachments are not limited to the workspace. Choosing a file for a message can send its contents to the model provider as described under “Attaching files to a message.”
- **Allow Git only in repositories whose origin you understand.** Git runs programs named in a repository's own configuration and hooks. A downloaded or extracted folder can carry such configuration. StarBench disables hooks and skips programs configured in the repository when it runs Git (see “Using a Git worktree for a conversation”). This is an additional precaution and cannot guarantee safety.
- **Plugins have full access.** They run in the app's process and can read or write any file accessible to it, run commands, and access your API keys and ChatGPT sign-in credentials. A plugin with a UI also runs its UI code in the app window. Enable only plugins you trust. New plugins start disabled. If a plugin prevents StarBench from opening or makes its window unresponsive, start it once with `--no-plugins`, then disable the plugin on the Plugins page.
- Skill files contain instructions for the model. MCP servers are either programs running on your machine or remote services receiving your data. Check what an unfamiliar Skill or server does before installing it.
- **Credential encryption cannot stop programs running as you.** It keeps another computer or Windows account from reading the stored secrets, but a program running under your own identity can decrypt them. Avoid running software from unknown sources on this machine.
- Your code and conversation content are sent to the model provider you configure. The system prompt includes the full workspace path, which often contains your Windows username. Loading a Skill also includes its folder path.

## Project layout

```
src/
  main/          Electron main process
    agent.ts     Agent loop: request a model response, execute tools, return results
    tools.ts     Tool registry and built-in tools
    providers/   API adapters (chat.ts, responses.ts, anthropic.ts, gemini.ts) and provider search record parsing (web-search.ts)
    chatgpt/     ChatGPT sign-in protocol (oauth.ts) and end-to-end sign-in flow (login.ts)
    models.ts    Model lists, names, and reasoning levels from OpenAI-compatible providers
    settings-model.ts  Settings schema and migration of earlier formats
    workspaces.ts  Previously used workspace folders
    workspace-files.ts  Workspace file links in replies, image previews, and open behavior
    attachments.ts  Read attachments and determine whether they are images, text, or unsupported
    language.ts  Detect the user's language for the model's reasoning instruction
    kernel.ts    Cordis plugin kernel and services exposed to plugins
    plugins.ts   Discover, enable, disable, and reload plugins
    plugin-channel.ts  Communication between plugin UIs and their backends
    sampling.ts  Plugin-controlled sampling parameters and per-message plain chat mode
    plain.ts     Represent historical tool calls as text in requests without tools
    trace.ts     Request and response records for observer plugins
    meter.ts     Request timings and usage for the meters below the composer
    compaction.ts  Trim or clear tool results, summarize earlier turns, and construct post-compaction requests
    skills.ts    Discover and load Skills
    mcp.ts       MCP client
    memory.ts    Memory files, per-conversation snapshots, and memory tools for each turn
    session-search.ts  Find conversations by title and message content
    title.ts     Generate conversation titles, choose request content, and clean up the result
    update-check.ts  Query GitHub releases and store the last update check time and result
    github.ts    Identify the GitHub repository from the origin URL in .git/config without running Git
    git.ts       The only entry point for Git run by the app. Only approved repositories, with hooks and repository-configured programs disabled
    worktrees.ts  Worktree creation, status, commits, merges, undo, and deletion
    worktree-tools.ts  Model instructions and five tools for worktree conversations
    worktree-ipc.ts  Interface for querying and operating on worktrees from the UI
    window-look.ts  Window background and the color and height of Windows caption controls
    store.ts     Local settings and conversation storage
    index.ts     App windows, IPC, and which files a page may load
  preload/       Bridge between the renderer and main process
  renderer/      React UI
  shared/        Shared types, folder paths, plugin UI URLs, notifications and shortcuts, usage totals,
                 model context lengths and compaction settings, permission rules, attachment types and limits,
                 themes, relative timestamps, memory formats and lists, version formatting and comparison,
                 worktree names and paths, turn-error records, and Unicode-safe text truncation
test/            Tests (node:test)
docs/            Documentation for plugin backends and UIs, Skills, MCP, and memory
types/           Type definitions for plugin authors, also used to check the app's code
plugins/         Plugins shipped with the app (Debug Panel)
memory-commands/ The four memory commands (memory, memory-add, memory-edit, memory-del)
examples/        Sample plugins and a sample Skill
electron-builder.yml   Packaging configuration
```

Every `src/main` module except `index.ts` and `store.ts` is independent of Electron and can run and be tested separately in Node.js.

## Not yet implemented

- StarBench uses its own context compaction. Native compaction from Anthropic and OpenAI's Responses API is not integrated. There is no separate summarization model, summary editing, or compaction undo.
- Diff previews before file edits.
- Plugins can add UI in only two places so far, at the right end of the bar above the composer and in the panel to the right of the conversation. There is no shared plugin settings page, and code changes require selecting **Reload** (重新加载) manually.
- The content of Office documents attached to a message is not yet sent directly to the model. The model receives only the file's location and must use tools to read it. Direct PDF input is limited to the official Claude, Gemini, and GPT APIs. Folders cannot be attached. Trusted folders have no separate management page (removing a workspace revokes trust). There is no automatic-review permission mode.
- MCP OAuth sign-in, resources, and prompts.
- Subagents that split one conversation's work among several background agents have not been implemented yet. Worktrees currently apply only when starting a new conversation. Local files ignored by Git, such as `.env`, are not carried into the worktree. There is no view listing all worktrees. A repository subdirectory or a pre-existing worktree created elsewhere cannot serve as the starting workspace for this feature.
- macOS and Linux installers, code signing, and automatic updates.

## Feedback

StarBench was written primarily for the author's own use. You are welcome to try it. Send usage questions and suggestions to [Issues](https://github.com/Longying-2403/StarBench/issues), and use the [private vulnerability reporting form](https://github.com/Longying-2403/StarBench/security/advisories/new) for security reports.

## License

[MIT](LICENSE)
