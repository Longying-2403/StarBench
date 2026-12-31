# StarBench

[简体中文](README.md) · **English**

StarBench is a desktop AI coding assistant (an agent harness). Choose a workspace folder and ask a model to read or write files, search code, or run commands. The permission mode you choose determines which actions it can take on its own and which need your approval.

You can configure several model providers at once, including DeepSeek, OpenAI, Anthropic, xAI, Google Gemini, models running on your computer or local network, and services with an OpenAI-compatible API. You can also sign in with a ChatGPT account to use OpenAI models against your plan's allowance. Switch models mid-conversation or run several conversations at the same time. MCP, Skills, and plugins can give the model additional tools and workflows.

**Beta** · [Download for Windows x64](https://github.com/Longying-2403/StarBench/releases) · [Quick start](#quick-start) · [Run from source](#run-from-source) · [User guide](#user-guide) · [Phone version (in development)](https://github.com/Longying-2403/StarBench-Mobile)

StarBench can show its interface in Simplified Chinese, Traditional Chinese, or English. The first start follows your system's language, and you can change it in Settings → General → Interface language. This guide uses the English names of controls and gives the Simplified Chinese names in parentheses, such as Settings → General (设置 → 通用).

> [!WARNING]
> **Versions 0.1.0-r.14 and earlier have security issues and operations that can lose files. They are fixed starting with 0.1.0-r.16** (0.1.0-r.15 was not released separately). **Version 0.1.0-r.16 also has several security and privacy issues, fixed starting with 0.1.0-r.17, and 0.1.0-r.17 has a few more, fixed starting with 0.1.0-r.18.** If you still use an older version, please update to 0.1.0-r.19. Until you update, the warnings at the beginning of the [0.1.0-r.14 release notes](https://github.com/Longying-2403/StarBench/releases/tag/v0.1.0-r.14) still apply. Also, please update Git to Git for Windows 2.56.1 or later. Earlier versions have security vulnerabilities that the Git project has published.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshot-dark-en.png">
  <img alt="StarBench's chat view: in the todo-cli workspace the model reads the project's files (the run of tool calls folded into one row), then explains that done() in todo.py uses the 1-based item number as a list index, one off." src="docs/images/screenshot-light-en.png">
</picture>

## Quick start

1. **Download and run StarBench.** Under Assets on the release page, choose the installer ending in `-win-x64-setup.exe`. For the portable version, download the archive ending in `-win-x64.zip`, extract it, and run `StarBench.exe`. Neither package requires a separate Node.js installation. The installer is not signed yet, so Windows shows “Windows protected your PC” on first launch. Select **More info → Run anyway** to continue. If you do not see that option, read the note under [Packaging a standalone app](#packaging-a-standalone-app). [Windows downloads and release notes](https://github.com/Longying-2403/StarBench/releases)
2. **Connect a model.** Settings → Models (设置 → 模型) opens on first launch. Select **Add model** (添加模型) in the upper right, choose your provider, and enter its API key. To use DeepSeek, which is already listed on the page, select **Edit** (编辑) in its row instead. To use your ChatGPT plan, select **Sign in to an OpenAI account** (登录 OpenAI 账户) from the **Add model** menu. [Model providers](#model-providers) · [Signing in with a ChatGPT plan](#signing-in-with-a-chatgpt-plan)
3. **Start a conversation.** Choose a workspace folder that you created and that no one else can modify. Keep the default **Ask every time** (每次询问) mode and try asking, “Read this project's README and tell me how to start it.” [Permission modes and trusted folders](#permission-modes-and-trusted-folders)

### Run from source

Use Node.js 22.18 or later. The tests run TypeScript files directly, which Node supports by default starting in 22.18.

Run these commands from the repository root.

```sh
npm install
npm run dev
```

## Contents

- **Using StarBench** · [Features](#features) · [User guide](#user-guide) · [Plugins, connectors, Skills, and MCP](#extensions)
- **Development and packaging** · [Run from source](#run-from-source) · [Development](#development) · [Packaging a standalone app](#packaging-a-standalone-app) · [Project layout](#project-layout)
- **Project information** · [Security notes](#security-notes) · [Known issues](KNOWN_ISSUES.md#english) · [Changelog](CHANGELOG.md#english) · [Roadmap](ROADMAP.md#english) · [Not yet implemented](#not-yet-implemented) · [License](#license)

## Features

Connect an OpenAI-compatible service and switch between a hosted model and a local one in the same conversation. Multiple conversations can work at once, and StarBench automatically compacts the context of long conversations. MCP, Skills, and plugins can add tools and workflows, and with the GitHub connector the model can read your repositories, issues, and pull requests. Once you also turn on writing, it can open issues, comment, change files on a separate branch, and open pull requests, and StarBench asks you before every write.

<details>
<summary>Model providers, web search, and debugging</summary>

- Each provider has its own API key. Select the model name at the lower right of the composer to switch between models, even mid-conversation.
- For each provider, choose which models appear in the model list. Unchecked models can still be found by searching. See “Choosing which models to show.” When you add or edit a provider, you can select **Test** (测试) first to check that the address, API key, and model work. See “Testing a provider.”
- Each conversation remembers its model. When you open a conversation, the model at the lower right switches back to the one it used last (or the one you last chose in that conversation). If that provider has been deleted or signed out, the current model stays. New conversations use the model you chose last, in any conversation; a model restored by opening a conversation does not count. To use the restored model for new conversations too, select it once in the model list.
- Sign in with a ChatGPT account to use your plan's allowance without an API key. You can sign in to several accounts. Each gets its own group in the model list. See “Signing in with a ChatGPT plan” below.
- Connect a model running on your computer or local network through Ollama, LM Studio, llama.cpp, vLLM, or a similar server. No API key is required. See “Using local models.”
- The bundled Debug Panel (调试面板) plugin lets you adjust sampling parameters such as temperature and Top-p, inspect what each request actually sent and received, or send a message in plain chat mode without tools or StarBench's prompts. By default it applies only to local models. See “Debugging local models.”
- Use **Prompt** (提示词) at the right end of the bar above the composer to append your own system prompt to the built-in prompt or replace it for the current provider. See “System prompts.”
- The reasoning slider uses each provider's own levels. Anthropic offers Low, Medium, High, xHigh, and Max. OpenAI calls xHigh “Extra High,” xAI goes up to xHigh, and DeepSeek offers Off, Low, High, and Max. Gemini levels depend on the model. Gemini 4 Hydrogen offers Low through xHigh, and several Flash models also offer Minimal. For a recognized model, StarBench starts the slider at a preset and sends that level to the provider. The slider shows the level actually used. The presets use the providers' documented defaults (checked on 2026-11-23). Most Claude models use High, while Opus 5.5 and Haiku 5.5 use Medium. The grok-4.5 through grok-4.7 models and DeepSeek use High. GPT-6.1 Sol, GPT-6 Sol, GPT-6 Luna, GPT-5.6, and gpt-5.5 use Medium. For GPT-6.2 and GPT-6.1 Terra, whose defaults are not documented in those sources, StarBench uses Medium. Local and unrecognized models have no preset. The slider starts at Default (默认) on the far left, and StarBench omits the parameter because some models reject it. Moving the slider back to Default omits the parameter again. If a provider rejects a selected level, StarBench retries without it and resets the slider. For Gemini, StarBench likewise omits the parameter until you select a level. The slider initially shows Google's documented default for that model. StarBench remembers each model's setting. See “Using Gemini” and “Other behavior.”
- The lightning bolt at the upper left of a model card enables Fast Mode where the provider offers it. The same model produces output faster at roughly twice the price or plan usage. StarBench remembers the choice per model.
- The globe at the upper right of a model card enables the provider's own web search and page reading. For OpenAI, xAI, Anthropic, and DeepSeek, this uses each provider's built-in search. Gemini 3 and later use Google Search. You do not need another key. The conversation shows the queries and pages found, and Claude's answers also show their sources. Providers charge separately at their own rates. The setting is saved per model. See “Web search.”
- StarBench reads model version names, such as DeepSeek-V4.1-Flash, and supported reasoning levels from the provider's model list. If the provider does not return a name, StarBench displays the one you entered.
- **Add model** in the upper right of Settings → Models lists DeepSeek, OpenAI, Anthropic, xAI, and Gemini with API keys, OpenAI account sign-in, local models, and other services. Existing entries are marked “Already added” (已添加). You can still add another entry, for example to use a second key or another OpenAI account.

</details>

<details>
<summary>Files, tools, and permissions</summary>

- The left side of the bar above the composer shows the conversation's workspace folder. For a new conversation, choose a recent folder or add one. Once the conversation starts, the folder is fixed. StarBench asks whether you trust a folder the first time you enter it, and asks again if its actual location changes later (for example, when `git pull` replaces it with a link). The right end of the bar contains the Prompt button and plugin buttons such as Debug (调试). See “Permission modes and trusted folders.”
- Six built-in tools read, write, and edit files, list directories, search, and run commands.
- Read file reads long files in parts. It states the total number of lines, how far this read went, and which line to continue from. For files that are not text, such as Word, PDF, archives, images, and programs, it says right away that it cannot read them instead of putting garbled text into the conversation.
- When the model repeats the same call within a turn and gets the same result, it is told from the third time on to try something else. If reading, listing, searching, writing, or editing files still gives the same result the sixth time, the turn stops, and a message names the call, how often it was repeated, and, if it failed, the last error. Send a message and the model goes on. Commands and the tools of plugins, MCP servers, and connectors never stop a turn this way.
- The permission button at the lower left of the composer sets what the model can do without asking in this conversation. The four modes are View only (仅可查看), Ask every time (每次询问), Workspace write (工作区内修改), and Full access (完全权限). Ask every time is the default. See “Permission modes and trusted folders.”
- Approval dialogs identify the workspace folder and mark invisible characters in commands, such as control characters that reverse text direction, with a red box. You can also choose an option such as “Don't ask again about running commands in this conversation” (本次会话不再询问「执行命令」). Approval dialogs and code in replies show every character exactly as it is, so `<=` and `!=` are not drawn as ≤ and ≠. An approval dialog appears only in its own conversation. When another conversation is waiting for your approval, a blue notice appears at the top right. Select **Open conversation** (打开对话) to go there. The notice itself never approves anything for you.
- File operations are confined to the selected workspace folder.
- Use **+** at the lower left of the composer to attach files of any type or choose a Skill or command. You can also drag or paste files into the composer. Typing `/` opens the picker with separate groups for commands and Skills. See “Attaching files to a message.” When you attach a file whose content the model cannot get (such as a Word file, an archive, or a PDF the current model cannot read directly), a notice at the top right says **Only the file’s location reaches the model** (模型只会拿到文件的位置), and the file shows a yellow triangle in the composer.
- API keys, ChatGPT sign-in details, connector tokens, and the values of environment variables and request headers in MCP configurations are encrypted with operating-system credentials (Windows DPAPI, macOS Keychain, or Linux libsecret). They are stored outside the project directory. Enter them again if you change computers or Windows accounts.

</details>

<details>
<summary>Messages, links, and code</summary>

- Responses stream as they arrive. Expand Reasoning (思考过程) to see the model's reasoning. When you ask a question in Chinese, StarBench asks the model to reason in Chinese as well.
- Images from the workspace referenced in replies, such as a generated `sunset.png`, appear in the conversation. Click one to open it in the default viewer. Links to workspace files also work. Images, PDFs, text, audio, and video open directly. For web pages, SVG, Office documents, RTF, scripts, programs, and other file types, StarBench shows the item in its folder. Some of these formats can run scripts or macros when opened. On Windows, when the system might find a different file by that path (for example, when a name in the path ends with a dot or a space), StarBench neither opens nor shows the item, and the link explains why. Files outside the workspace are neither read nor opened through these links.
- Remote images in replies initially show their full URL. StarBench fetches an image only when you click it, and only over HTTPS. A malicious instruction in a file or web page could prompt a model to put sensitive information in an image URL. Fetching that URL would send the information to the remote server.
- Clicking a web link in a reply opens a confirmation dialog with the full URL and the site highlighted. Confirm to open it in your browser. Check “Don't ask again for links to this site” (不再询问 … 的链接), where the hostname appears in the middle, to open that site's links directly in the future. You can remove the exception under Sites that open without asking (不再询问的网站) in Settings → General. Hover over a web link in a reply to see its full address. See “Links and code in replies.”
- GitHub links have a GitHub icon, and commit hashes appear as small labels. When the workspace is a clone of a GitHub repository, references such as “PR #5,” “Issue #7,” and “commit b446e11” also become links without an explicit URL.
- Code blocks in replies have syntax highlighting, a language label, and a Copy button. Long lines scroll horizontally.
- A marker on the left edge of the conversation corresponds to each message you sent. Hover for a preview of the message and reply, or click to jump there.
- Enter sends a message and Shift+Enter inserts a line break. To use Enter for a new line, change the Enter key setting (按 Enter 键) in Settings → General to New line (换行). Then use Ctrl+Enter (⌘Enter on Mac) or the Send button (发送). The change takes effect immediately.
- You can send messages while the model is working. They wait above the composer and reach the model once it finishes its current step, and it continues with them. If one cannot wait, select **Send now** (立即发送). See [Sending messages while the model works](#sending-messages-while-the-model-works) below.
- Right-click in the composer or another text field, such as a setting or sidebar search, for Undo, Redo, Cut, Copy, Paste, and Select all. Unavailable actions are dimmed. Right-click a misspelled English word in the composer to choose a spelling suggestion at the top of the menu. In a reply, a code block, or an empty area, the menu offers Copy (复制) and Paste into composer (粘贴到输入框). Copy requires a text selection. Pasting acts like Ctrl+V in the composer, adding images and files as attachments. It is disabled if Settings covers the composer or the composer is unavailable. The menu has no Open link item. Click the link as usual and confirm to open it.
- Point at a message you sent to show **Send again** (重新发送), **Edit this message** (修改这条消息), and **Copy** (复制) below it. A very long message shows only its beginning; click it to expand the full text. What is sent to the model stays the same.
- At the end of each turn, a **Copy** (复制) button appears beside the time when you point at it. It copies all the text the model wrote in that turn, as Markdown, without thinking or tool results.
- When a turn has 3 or more tool calls in a row, they are folded into one line that shows how many there are and of which kinds. Expand it to see each call. A group expands by itself while its turn is in progress, or when one of its calls failed, was denied, or was cancelled.
- Click a picture or file you sent to open it. Pictures and text files open in a viewer inside the window. Other files open in the system's default program, or are selected in their folder.

</details>

<details>
<summary>Workspaces and multiple conversations</summary>

- Conversation history is stored on your computer and grouped by workspace folder in the sidebar. Rename, archive, or delete a conversation, or choose an icon from its **⋯** menu. A spinning ring beside the title means work is in progress. A yellow raised hand means a tool call is waiting for your approval.
- When archiving, you can put a conversation into a category: **Archive to…** (归档到…) under **Archive** (归档) in the conversation menu lets you choose an existing category or enter a new name. **Archived** (已归档) is grouped by category, and each group can be collapsed; conversations without a category are in **Uncategorized** (未分类) at the bottom. You can rename a category. Deleting a category only dissolves the group and does not delete its conversations.
- You can open or start another conversation and send messages while others are running. Each continues independently. Switch back to see its progress. A blue dot marks a conversation that finished while you were elsewhere and disappears when you open it. See “Running multiple conversations.”
- When the workspace is a Git repository, a new conversation can work in a separate worktree on its own branch. Changes can be merged into the main checkout and the merge can be undone. Separate worktrees keep simultaneous conversations from overwriting one another's working files. See “Using a Git worktree for a conversation.”
- A new conversation starts with the opening words of your first message as its title. After the first completed reply, StarBench asks the current model for a short topic title, such as “Windows-MCP overview” for “Find the Windows-MCP plugin on GitHub.” This runs once per conversation and preserves names you set yourself. You can turn off automatic conversation titles (自动给对话起标题) in Settings → General. See “Other behavior.” The top bar of a conversation shows its title. Click the title to rename the conversation.
- Each of your messages shows when you sent it, and the end of each turn shows when the model finished. The display ranges from “just now” and a number of minutes ago to a time today or yesterday, a number of days ago, or a calendar date for items more than a month old. Hover for the exact date and time. A line under each conversation's name in the sidebar shows when it was last updated. To hide it, open Settings → Appearance (设置 → 外观) and turn off Show conversation update times in the sidebar (侧栏里显示每个对话的更新时间).
- Open a workspace row's **⋯** menu, or right-click it, to change its display name, archive all its conversations, or delete the workspace entry with the conversations listed there (for conversations in a worktree, the worktree and its Git branch are deleted too). Renaming changes the name in StarBench only; the folder and the other files in it are not touched. An archived conversation shows which workspace it belongs to.
- Select **+** next to Workspaces (工作区) in the sidebar to add a workspace directly. Choose a folder (StarBench first asks whether the model may read a folder you have not used), and it appears in the list, even before it has any conversations, until you delete the workspace.
- Move a conversation to another workspace by dragging it onto that workspace or choosing **Move to…** (移到…) from its **⋯** menu. It then continues in the new workspace's folder, and the model is told that the conversation changed folders and that paths mentioned earlier refer to the old folder. You can undo from the notice at the top right. After a move, anything you chose “Don't ask again in this conversation” for must be allowed again, also after moving back to the original workspace. Conversations in a worktree and conversations that are working (including ones that just sent a message or started compacting) cannot be moved. When the last conversation leaves a workspace, the workspace stays in the list.
- Search conversation titles and message text from the top of the sidebar (`Ctrl+K`). All search terms must match. Reasoning and tool output are excluded.

</details>

<details>
<summary>Usage, context, and memory</summary>

- Below the composer, meters show turns and steps, output speed, token usage and cache hits, and context usage. Once the model has written a file, another one shows how many lines were changed and lets you see which ones. See “Usage and context.”
- Settings → Usage (设置 → 用量) lists requests and tokens sent by StarBench. It keeps daily totals for 12 months, stores numbers only, and follows the Track usage and context setting (统计用量和上下文). DeepSeek balance lookup (查询 DeepSeek 余额) is off by default. Enabling it also shows the balance below the composer. Standard OpenAI, Anthropic, xAI, and Gemini API keys cannot retrieve balances, so the page links to their dashboards. The page also shows a calendar of daily usage for about the last six months, and four numbers: Active days (活跃天数), Average per active day (活跃日平均), Busiest day (用得最多的一天), and Current streak (连续使用天数). Point at a day to see that day's usage by provider and model.
- When the conversation approaches the model's context limit, StarBench first trims older tool results. If more space is needed, it asks the model to summarize earlier messages. Your on-screen history stays intact. You can also compact manually at any time. See “Context compaction.”
- Memory lets the model remember things about you and your projects across conversations. Global and workspace memories are stored locally and enabled by default. View, edit, and delete them under **Memory** (记忆), below Plugins (插件) in the sidebar. The model writes memories without asking for confirmation. Each write shows a notice above the composer where you can undo it. StarBench asks before writing an entry that looks like a secret or personal information. See “Memory.”

</details>

<details>
<summary>Window, settings, and updates</summary>

- Hover over buttons or truncated names for a tooltip styled by StarBench. A disabled button's tooltip explains why it is unavailable.
- Drag the sidebar's right edge to resize it. Double-click the edge to restore the default width.
- Use the button at the upper right of the sidebar or press `Ctrl+B` to collapse it to a narrow strip showing the StarBench icon, Expand (展开侧边栏), New conversation (新对话), and Settings (设置). StarBench remembers whether it was collapsed. Pressing `Ctrl+K` while it is collapsed expands it and focuses the search box.
- On Windows, the StarBench icon and name occupy the upper left of the window in place of the system title bar. Minimize, Maximize, and Close are at the upper right. Drag the blank area at the top, the sidebar icon, or the app name to move the window.
- Settings → About (设置 → 关于) shows the app version and revision, such as 0.1.0-r.19, links to the GitHub repository and issue tracker, and author information. After an update, its **This update** (本次更新) row lists the fixes and changes of that version and links to the full release notes, and a blue dot marks the sidebar entry and the tab of each page with new features until you open that tab (not after a first install).
- **Check for updates (Beta).** Select Check for updates (检查更新) in Settings → About (设置 → 关于) to query GitHub for a newer published version. If one is available, StarBench links to its download page, which opens in your browser. The app does not download or install the update itself. A cloud-and-arrow button beside Settings in the sidebar then opens About. You can turn on automatic update checks (自动检查更新) to check at startup, at most once a day. This is off by default. The checker is in beta and may not work in beta releases. See “Other behavior.”
- Select **Plugins** (插件) in the sidebar to open the Plugins page in the main view, with four tabs: Plugins, Connectors, MCP, and Skills. Select it again or choose Back to conversation (返回对话) to return with your draft intact. On the Plugins tab, the Built-in features (内置功能) group currently contains Memory. You can turn it off there.
- Plugins can listen to conversations and write messages into them under a name of their own, for example a bot that chats along. Such messages are framed on their own, labeled with the signature and the plugin's name, and do not make the model answer. When they are sent to the model, they are marked as not coming from you, and the model treats them as what another participant said. The Plugins page shows which plugins can read and write conversations. See “Conversations” in [docs/plugins.md](docs/plugins.md#conversations).
- Settings opens in the main view with tabs for Models (模型), Usage (用量), General (通用), Appearance (外观), and About (关于) on the left and their content on the right. At startup, StarBench opens Settings if no usable provider is configured.
- The interface can be in Simplified Chinese, Traditional Chinese, or English. The first start follows your system's language, or uses English if your system is set to none of these. You can change it in Settings → General → Interface language (设置 → 通用 → 界面语言); the change takes effect immediately and is kept after a restart. The descriptions of built-in Skills and the built-in plugin “调试面板” (debug panel) are available only in Simplified Chinese for now.
- In Settings → Appearance, choose System (跟随系统), Light (浅色), or Dark (深色). Changes take effect immediately and are remembered. System is the default. Plugin panels and Google Search suggestions follow the app theme. This page also adjusts the text size, the font, and the code font, with a preview. If the computer has Noto Sans (思源黑体), it is the default font.
- Notifications appear at the upper right, with a colored stripe for each type. A notice might tell you that this conversation is using your ChatGPT plan or that a plugin's interface encountered an error. Normal notifications disappear automatically, while errors remain until dismissed. A yellow warning or red error stripe flashes five times, unless animations are disabled in your system settings. Notifications are at most 480 pixels wide and slide in when they appear and out when they go, except with animations disabled.

</details>

## Extensions

There are four ways to extend the model's capabilities, all managed on the sidebar's Plugins page, in four tabs: Plugins, Connectors, MCP, and Skills.

| Extension | What you provide | When to use it | Documentation |
|---|---|---|---|
| Plugin | A JavaScript module that registers tool functions and can add buttons or panels | Run code, access the local machine, or provide a custom interface | [Plugin API](docs/plugins.md#english) · [Plugin UI](docs/plugin-ui.md#english) |
| Skill | A `SKILL.md` instruction file | Teach the model a procedure or convention | [Skills](docs/skills.md#english) |
| MCP | A server configuration | Connect an existing tool server | [MCP](docs/mcp.md#english) |
| Connector | A read-only token created on GitHub, and a second token if the model is to write | Let the model read your GitHub repositories, issues, and pull requests, private ones included, and, once writing is turned on, write to them with your approval each time | [Connectors](docs/connectors.md#english) |

The [`examples/` directory](examples) contains two plugins you can copy (one adds a tool, one adds a panel) and a sample Skill. The bundled [Debug Panel plugin](plugins/debug) uses the same plugin API. Two [bundled Skills](skills), `create-skill` and `create-plugin`, help the model write Skills and plugins in StarBench's format.

## User guide

These instructions apply to the installed app, the portable package, and builds run from source.

- **Configure models** · [Model providers](#model-providers) · [Choosing which models to show](#choosing-which-models-to-show) · [Testing a provider](#testing-a-provider) · [Signing in with a ChatGPT plan](#signing-in-with-a-chatgpt-plan) · [Using Gemini](#using-gemini) · [Using local models](#using-local-models) · [Debugging local models](#debugging-local-models)
- **Work with files** · [Permission modes and trusted folders](#permission-modes-and-trusted-folders) · [Attaching files to a message](#attaching-files-to-a-message) · [Links and code in replies](#links-and-code-in-replies)
- **Manage conversations** · [Running multiple conversations](#running-multiple-conversations) · [Sending messages while the model works](#sending-messages-while-the-model-works) · [Using a Git worktree for a conversation](#using-a-git-worktree-for-a-conversation) · [Usage and context](#usage-and-context) · [Context compaction](#context-compaction)
- **Adjust model behavior** · [System prompts](#system-prompts) · [Memory](#memory) · [Web search](#web-search) · [Other behavior](#other-behavior)

### Model providers

| Provider | API format | Tested | Notes |
|---|---|:---:|---|
| DeepSeek | OpenAI-compatible (Chat Completions) | ✓ | Tested with deepseek-flash. |
| xAI | OpenAI (Responses API) or Chat Completions | ✓ | Tested grok-4.7 with both formats. New xAI entries use the Responses API by default, as xAI's documentation recommends. |
| OpenAI | Responses API | △ | Tested with an API key and gpt-6.2-sol on 2026-11-23 for tool calls in a conversation, passing reasoning back to the model, and context compaction. |
| Anthropic | Messages API | ✓ | Claude Opus 5.5 and Haiku 5.5. |
| ChatGPT plan | Responses API with ChatGPT account sign-in | △ | No API key needed. Tested real account sign-in, conversations with tool calls, and context compaction with gpt-6.2-sol on 2026-11-23. |
| Gemini | Native Gemini API or OpenAI-compatible | △ | Tested Gemini 3.5 Flash-Lite and Gemini 4 Hydrogen on 2026-11-24 for tool calls, web search, reasoning summaries, context compaction, and continuing a conversation started with DeepSeek. The OpenAI-compatible format has not been tested against the real Gemini service. See “Using Gemini.” |
| Local models | OpenAI-compatible (Chat Completions) | △ | Ollama, LM Studio, llama.cpp, vLLM, and similar servers. No API key is needed. A friend of the author ran Qwen 3.5 9B without reasoning using LLaMA-Factory and vLLM. Apart from that run, local-model support has been verified only with local mock servers. |
| Other services | Any of the four API formats | — | Enter the endpoint URL. For most third-party providers, choose OpenAI-compatible (shown as “OpenAI 兼容（Chat Completions）”). |

✓ means testing with the real API covered fetching the model list, a conversation turn with a tool call, each reasoning level, and switching to another provider and back within one conversation. △ covers only the checks listed in the notes. Reasoning levels and provider switching have not been tested individually in those cases.

### Choosing which models to show

Some providers list dozens of models, with every dated version counted separately. In Settings → Models (设置 → 模型), select a provider's **Available models** (可用模型) and check the ones to show in the model list at the lower right of the composer. Changes take effect immediately, without saving.

- For a provider you have not changed, all models are shown, including ones the provider adds later. Checking everything is the same as not changing anything.
- After you change it, models the provider adds later are not shown at first, and Settings → Models marks how many new models the provider has. Once you have seen that page and left it, they no longer count as new.
- The checkboxes affect only the list, not what you can use. Searching the model list also finds unchecked models, listed last; selecting one uses it but does not check it. The model in use is shown even if unchecked, until you switch to another. Opening an old conversation still switches back to the model it remembers.
- If nothing is checked, the provider does not appear in the model list, except while one of its models is in use.
- Models the provider does not list can be added by ID and removed again.
- The choice is kept per provider, and per ChatGPT account. If the provider's address moves to another host, or its API type switches between the Gemini API and another type, all models are shown again.
- When you open the model list or Settings → Models, StarBench asks each usable provider once for its model list. If that fails, Settings → Models shows the reason, with the provider's exact words when you point at it; checked and manually added models stay in the model list. Problems such as an insufficient balance or an exhausted quota do not show in whether the list can be fetched. Only **Test** below reveals them.

### Testing a provider

When you add or edit a provider, you can select **Test** (测试) after filling in the form, without saving first. The test has two steps:

1. It asks the provider for its model list. If that works, the address is usable. Most providers also check the API key at this point, but some return the list without checking the key.
2. If you entered a model, it sends the model a very short message to see whether it answers. This uses a few tokens, belongs to no conversation, and is recorded only on the Usage page (not at all if Track usage and context is off). Without a model, only the first step runs. If the provider offers no model list, the second step runs directly.

- If the API key is left empty, the saved key is used. Keys are sent under the same rules as when saving: if the address moves to another host, the old key is not sent, and an address that would send the key over the network in plain text cannot be tested.
- On failure, the reason and the exact words (the provider's or StarBench's error, with any API key masked) are shown. There is no automatic retry. If a local or LAN provider does not support streaming, or a provider does not recognize a field, the test asks again another way, as in conversations. It waits up to 60 seconds for a model; a model on this computer or LAN may need to load first, so it waits up to 3 minutes. Changing the form or leaving the page before the test finishes stops it.
- Accounts signed in with ChatGPT have no API key and therefore no Test button. Settings → Models shows when you are not signed in or the plan's usage is not enabled.
- Tested against DeepSeek's real API (2026-11-29, deepseek-flash): one test used 26 tokens (25 input, 1 output) and took under a second. With a wrong key or a nonexistent model name, the reasons were correct. Other providers were verified against local mock providers that follow their error formats.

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

Ollama, LM Studio, llama.cpp, vLLM, and similar programs for running models on your computer or local network expose OpenAI-compatible APIs that StarBench can use directly.

- In Settings → Models, select Add model → **Local model** (本地模型), choose a preset address, and save. The default is Ollama at `http://localhost:11434/v1`. Then choose a model at the lower right of the composer. No API key is required for a server on your computer or LAN. Replace `localhost` with the server's address if it runs on another machine.
- **Which addresses count as this computer or the local network.** StarBench goes by the service's address only. These count: `localhost`, addresses starting with `127.`, and `[::1]`; addresses starting with `10.`, `172.16.` through `172.31.`, `192.168.`, or `169.254.`; addresses starting with `100.64.` through `100.127.` (often used by VPNs); IPv6 addresses starting with `fc` or `fd`, and those in `fe80::/10`; machine names without a dot, and names ending in `.local`, `.lan`, `.internal`, `.home.arpa`, or `.localhost`. Machines on a VPN or a company network may use such addresses too, and they count the same way. This decides, among other things, whether an API key is needed, which options the reasoning slider offers, and where memories marked **Only for models on this computer or the local network** (只给本机或局域网里的模型用) may go.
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

| Mode | Read files, list directories, search | Write or edit files | Run commands or use MCP, connector, and plugin tools |
|---|---|---|---|
| View only (仅可查看) | Allowed | Blocked | Blocked |
| Ask every time (每次询问), default | Allowed | Ask each time | Ask each time |
| Workspace write (工作区内修改) | Allowed | Allowed | Ask each time |
| Full access (完全权限) | Allowed | Allowed | Allowed |

- New conversations start in Ask every time. Each conversation saves its own mode and restores it when reopened. A change made while work is running applies to the next tool call. A dialog already on screen still needs an answer.
- In View only mode, blocked calls show “Access denied (view only)” (存取被拒（仅可查看）) without asking. The model is told the conversation has read-only access.
- A call you refuse shows “Access denied” (存取被拒). A call interrupted with Stop (停止) shows “Cancelled” (已取消). These actions are your decisions, so their cards have a yellow border and a warning icon. Actual failures and timeouts appear in red text.
- Workspace write grants automatic approval only to the built-in write and edit tools, which cannot write outside the workspace. Commands can operate beyond it and still require approval. Writing under `.git`, `.vscode`, or `.idea` also requires approval because Git and editors can run commands configured there.
- The button turns red in Full access mode. Choosing it in the mode menu first opens a confirmation, and only **Turn on Full access** (开启完全权限) switches to it. Commands can do anything your account can do, including outside the workspace. Use this mode only when you understand what the model is about to do.
- Plugin tools declared read-only and exempt from confirmation run directly in every mode.
- Once writing is turned on for the GitHub connector, its write tools do not follow the table above: StarBench asks before every call, in Full access too, and there is no **Don't ask again** for them. In View only they do not run. This covers only the connector's own tools: commands the model runs use the accounts signed in on this computer (gh or git, for example) and may also write to GitHub or merge pull requests. They follow the table above, and in Full access you are not asked first. See [Connectors](docs/connectors.md#english).

Before the first conversation in a folder, StarBench asks **“Do you trust this folder?”** (信任这个文件夹吗？). Selecting it alone does not load or run anything in it. Trust allows the model to read its files without asking and sends what it reads to the provider. Writes and commands still follow the permission mode above. Cancel keeps the previous folder. StarBench does not ask again about a trusted folder as long as its actual location stays the same. After you remove the workspace from the sidebar, it asks again when you choose the folder or continue one of its archived conversations. Folders used before upgrading are treated as trusted.

**Trust applies to the folder's current actual location.** If the way to the folder goes through a link (a symbolic link, or a junction), the question states where the folder actually is. `git pull` and switching branches can replace the folder or one of its parent folders with a link, or change an existing link, without any notice. So StarBench checks the location every time it needs the folder, even in the middle of a turn. When the location has changed:

- The model's file tools, Run command, and plugin tools all refuse; images in replies are not loaded, file links do not open, and StarBench does not run Git there. When you send the next message or choose the folder again, StarBench shows its current actual location and asks whether you still trust it. **Trust current location** (信任现在的位置) continues sending. **Cancel** (取消) does not send, and puts the text, attachments, and chosen Skill back into the composer. If you have switched to another conversation in the meantime, the model in use may differ, so neither choice sends automatically: the content goes back into the composer, and a notice explains why.
- The conversation's permission mode stays the same. If it is Workspace write or Full access, the question states what the model can do without asking once you trust the folder. Earlier approvals to run Git in this repository and “Don't ask again in this conversation” must be given again.
- If the new location is on another computer, StarBench does not connect to it until you choose to trust it.
- Some links do not show where they lead (for example, `\name` counted from the root of the drive, or a path with two separators in a row). Such folders cannot be used; choose the folder's real location directly. For a folder reached through a link, when the location StarBench works out matches the one you trusted, it also has the system follow the path once more; if that leads somewhere else, the folder cannot be used either.
- A folder that is temporarily unavailable (a USB drive that is not plugged in, a network drive that cannot be reached) does not count as moved. It works as usual once it is back.
- The location is checked before every send. If the folder is on a slow network location, the model may take a moment to start answering after you send. You can press stop while waiting: the turn then makes no request to the model, and the message stays in the conversation and is sent with your next message.
- Folders trusted before upgrading have no recorded location. If there is no link on the way, the location is recorded the next time the folder is used; if there is one, StarBench asks once more.
- Only one location is kept per folder. If you switch back and forth between two branches, one with the folder as a real folder and one with it as a link, StarBench asks every time.
- Two things StarBench cannot do: when Git replaces a folder, ignored files in it (such as `.env`) are lost with it, so back them up separately; and links that a server resolves on a network drive look like ordinary folders on your computer, so StarBench cannot notice when they change.

### Attaching files to a message

At the bottom left of the composer, select **+ → Add file…** (添加文件…). You can also drag a file onto the composer or paste one, such as a screenshot. Attached files appear in the composer. Select **×** on an attachment to remove it before sending. A message can have up to 10 files, including files outside the workspace.

- **Images.** PNG, JPEG, GIF, and WebP are sent as images. BMP and AVIF are converted to PNG. Images larger than 2,000 pixels on the long edge or 4 MB are resized first.
- **Text files.** Code, Markdown, logs, CSV, JSON, and other text up to 1 MB and 200,000 characters are placed before your message along with their filenames. StarBench can read UTF-8, UTF-16 with a BOM, and the system code page, such as GBK or Big5.
- **PDFs.** Files up to 20 MB are sent directly to Claude through the official Anthropic API, Gemini through Google's official API, and GPT through the official OpenAI API or ChatGPT sign-in. The model can read the text and layout. Context estimates use per-page estimates of about 1,500 tokens for Claude, 560 for Gemini, and 1,000 for GPT, using the low end of each provider's range. StarBench reads the PDF's page tree, decompressing it if necessary, or falls back to one page per 100 KB. If the PDF's own page count indicates that it alone exceeds the model's context (for example, a 700-page document for Claude with a 1M context), StarBench gives the model only its location from the outset and shows a notice without first compacting the conversation. A size-only estimate does not trigger this shortcut. Switching to a model with enough context sends the PDF directly. DeepSeek, Grok, local models, and third-party gateways receive only the file-location description described below, which is all that counts toward their context. As with images, the PDF is saved alongside the conversation for later use with a compatible model.
- If the service rejects a PDF, StarBench retries once with only its location and displays the provider's own explanation. Common reasons include too many pages, an oversized request, a damaged file, or a model that cannot read PDFs. For the rest of that conversation, the same model receives only the location. If the service reports that the conversation is too long, StarBench first compacts as usual. If it is still too long and contains a PDF, StarBench sends only the PDF's location.
- **Other files.** For Office documents, archives, audio, video, programs, and other types of any size, StarBench does not send the content. It gives the model only the filename, size, and full local path. The same applies to text above the limits, images over 30 MB, and PDFs over 20 MB. The model can try reading the file with tools and tell you if it cannot. The read and search tools work only inside the workspace. Reading a path outside it requires a command, subject to the permission mode. In View only (仅可查看), commands cannot run, so the model cannot read such a file outside the workspace. To identify a file's type, StarBench reads only a small prefix, even for very large files. When you attach such a file (except a PDF sent to the official Claude, Gemini, or GPT APIs), a notice at the top right says **Only the file’s location reaches the model** (模型只会拿到文件的位置), and the file shows a yellow triangle in the composer.
- Adding a text file over 1 MB or 200,000 characters, an image over 30 MB, or a PDF over 20 MB shows a “File too large” (文件过大) notification at the upper right. The attachment remains and only its location is sent. Hover over it to see the size and a note explaining that behavior.
- For files shared by location, the full path is sent to the model provider with the message. A typical path includes your Windows account name. The system prompt already contains the full workspace path. A file of this kind pasted from a web page has no local path. StarBench does not know where it is, and the model cannot read it.
- Folders cannot be attached. Dragging one in displays a notice that only files can be added.
- A text-only provider or a local model without vision rejects a request containing an image. StarBench then retries with only the filename and shows a notice. The image stays in the conversation and can be sent normally after switching to a model with vision.
- All the images in a conversation are sent again with every message. When the provider refuses them because they are too large together or too many, StarBench leaves out older ones and tries again by itself. It first keeps the newer half, then fewer if that is not enough, and in the end only those of the latest message. A line in the conversation says **Too many images. Older ones no longer sent to the model: N** (图片太多，较早的 N 张不再发给模型). No text is lost, and the images are all still on the page. If the model needs to see one of them again, attach it again.
- Images and PDFs are stored beside the conversation history, so these conversations take more disk space. Each image counts as about 1,500 tokens in the context estimate. In Debug Panel logs and records visible to observer plugins, a short description replaces the image or PDF data.
- Tests on 2026-11-24 used a solid red 96×96 PNG. In separate requests, deepseek-flash (reasoning off, Chat Completions), claude-haiku-5-5 (Low, Anthropic Messages), and grok-4.7 (Low, Responses) each identified red. In a separate text test, deepseek-flash correctly identified the second line of a three-line Markdown file. Image input via OpenAI's own API (key or ChatGPT sign-in) and Gemini has not been tested. Retrying with only the filename after image rejection has been verified only with a mock service. No real rejection has been observed. These tests used paste because the file picker and drag-and-drop could not be automated in that test. All three paths share the same file-reading code.
- On 2026-11-26 the debug protocol was used to drag real items into the composer, including a Word document, a 1.3 MB log, a disk image and a picture that each exceeded 30 MB, and a folder. The attachments and the “File too large” (文件过大) and folder notices matched the behavior above. The model deepseek-flash then received a log and Word document outside the workspace and a pasted file without a path. After approval for each command, it found the log's single ERROR line and read the document text. It said it could not read the pasted file and asked for its path. Other providers have not been tested with these attachment types.
- PDF tests on 2026-11-26 ran in View only, preventing the models from reading via commands. Both claude-haiku-5-5 and gemini-4-hydrogen directly identified a code word on page two of a two-page PDF. Gemini received the PDF before the text. The model claude-haiku-5-5 also accepted a 101-page PDF (159,774 cache-write tokens, about 1,550 per page) and identified the color on page 58. Anthropic returned 400, “The PDF specified was not valid,” for a file with a PDF header followed by garbage. StarBench retried with only its location and showed a notice. The model deepseek-flash received only a location description. In a separately launched test build that day, gpt-6.2-sol signed in with a ChatGPT Team account also identified the code word. The PDF was an `input_file` before the text. Neither OpenAI API-key format has been tested because no OpenAI API key was configured.

### Usage and context

Three meters appear below the composer after the first reply. Once the model has written a file, there is a fourth, Lines changed (改动的行数). Hover for a short explanation, or click for details. Click again, click elsewhere, or press `Esc` to close.

- **Conversation statistics** (会话统计). See messages sent (turns), requests to the model (steps, with another step for each tool use), model time, tool execution time excluding approval waits, average time to first token, and output speed.
- **Token usage** (Token 用量). Conversation totals distinguish uncached input, cached input, and output. Separate rows appear for reasoning or cache writes if the service reports them. Claude and OpenAI report cache writes, with OpenAI doing so for models from gpt-5.6 onward. The cache hit rate is the share of all input read from cache.
- **Context usage** (上下文). See the tokens in context after the latest request, the percentage of the model's context used, and what remains. The breakdown covers messages, reasoning, compaction summaries, tool calls and results, built-in tools, plugin tools, MCP tools, system and custom prompts, the Skill list, and memory. Categories are estimated from text length, then reconciled to provider-reported totals when available. Reasoning sent back with replies has no text to measure for this estimate. StarBench uses the part of the reported total that exceeds the text estimate. It is counted under Conversation messages if the provider has never reported reasoning tokens or StarBench does not yet know the sizes of the system prompt and tools. In conversations where Claude or Grok has searched the web, the row is called Reasoning and search (思考和搜索内容) and also holds what the searches found and the replies carry back.
- **Lines changed** (改动的行数). See how many lines the model has added to files and removed from them in this conversation. Click for a list of the files, then select one to open the Changes page (改动) with the removed and added lines; the removed lines can be copied. Each file is compared with what it was before this conversation first wrote it: a line changed several times counts once, and a change that was taken back does not count.

**Reading the meters**

- The numbers for tokens and context are reported by the provider, are saved with the conversation, and survive restarts. A dash means the provider supplied no figure. A reported zero appears as 0. Local services generally do not report cache usage. LLaMA-Factory omits usage in streaming replies, so token counts show a dash and speed is marked approximate, based on the number of chunks received.
- Context length comes first from your manual setting, then from the provider (Anthropic, DeepSeek, and Gemini report it), then from StarBench's table of common models (DeepSeek, OpenAI, and xAI documentation checked on 2026-11-22). With no known length, only used tokens are shown. Select Set in the details card to enter a length per model. For local models, use the value configured on the server.
- To collect usage for streaming OpenAI-compatible requests, StarBench adds `stream_options`. If a provider explicitly rejects it, StarBench retries without it and omits it for that provider thereafter. Turn off Track usage and context in Settings → General to hide the meters and omit the field. Changed lines are then no longer recorded either; what was recorded before stays in the conversation.
- **Counting changed lines.** StarBench counts these itself, and only what the model changed with Write file (写入文件) and Edit file (编辑文件), not what commands, plugins, MCP tools, or you changed. A conversation keeps up to 1,000,000 characters of this, and a file up to 250,000 characters and 20,000 lines. Beyond that, and for files that were not UTF-8 text before, only the number of lines is shown. A file longer than 1,000,000 characters after a write is not compared line by line: all of it counts as new, and only the number of lines is shown.
- **Old content that was overwritten is saved with the conversation too**, on this computer only, and is not sent to any model provider. So the Changes page still shows it after the file was changed again or deleted. It stays when you turn the statistics off, edit a message, or send it again, and is gone only once you delete the conversation.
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

StarBench still reads the file each time the model asks. If two full reads of the same path show identical UTF-8 text from line one to the end, and the earlier text is still in the request, StarBench sends a one-line note when that saves space. If the earlier copy was cleared or summarized, the next surviving read carries the full text. The conversation on screen keeps the originals. This does not apply to plain chats or conversations moved between workspaces.

- **When it runs.** StarBench checks before each request. The default threshold is 80% of context. In Settings → General (设置 → 通用), you can set it to 50–95% or turn off Automatic context compaction (自动压缩上下文). You can also set a token ceiling (token 上限), such as 200K. Crossing it triggers compaction regardless of context length. Some providers charge by length, so a ceiling can save money on long-context models. Under the xAI price list checked on 2026-11-23, the entire grok-4.7 request costs double once its input reaches 200,000 tokens. A ceiling below that avoids the higher tier.
- **Unknown context length.** For most local models, automatic compaction needs either a configured token ceiling or a length entered in the context meter. If the provider explicitly reports that a conversation is too long, or that a request without images is too large, StarBench compacts and retries once. If the error gives a context length, the remaining requests in that turn use it.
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
- The default memory list limit is 3,000 tokens. Adjust it at the bottom of the Memory page. For small-context models the limit is 5% of context. The page also lets you choose Read/write (读写), Read only (只读), or Off (不用) per provider. By default, entries written during a local-model conversation are shared only with local models. Memories read in a conversation stay in that conversation. When you switch to a provider that may not see them, it reads from your next message onward, the earlier messages are not sent to it, and a line in the conversation explains this (see S83 in the [known issues](KNOWN_ISSUES.md#english)).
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
- Each search appears as a Search the web (搜索网页) row, and each fetch as Read webpage (读取网页). Expand a row to see the pages found. When you click one of these links, StarBench asks first, then opens it in your browser, just as it does for a link in a reply. The provider executes the search or fetch itself without a local approval dialog.
- When Claude searches the web before it answers, the answer shows its sources: a small number follows each passage that rests on a web page, and a line below the answer says how many sources there are (Sources: N, N 个来源). Open it to see the title and site of each source. Selecting a number or a title asks first, too; the page itself wrote the title. Copying an answer leaves the numbers out. An answer lists up to 100 sources and holds up to 500 numbers. Answers from before 0.1.0-r.19 have no sources recorded, and none are added.
- When Claude searches many times within one answer, the service pauses on the way. StarBench has Claude go on by itself, up to 5 times. If the answer is still not finished, it stops there and says why; send “continue” and Claude goes on with it.
- DeepSeek requires reasoning to use search alongside StarBench's tools. Tests without reasoning returned 400 (“client tools can only be used together with `deepseek_web_search` in thinking mode”). Setting reasoning to Off disables the globe and pauses search. The toggle retains its value and search resumes when reasoning is enabled again.
- With DeepSeek search enabled, `search`, `image_search`, `open`, and `find` are reserved tool names. A test on 2026-11-23 returned 400 with the message “the name `search` is reserved when `deepseek_web_search` is used.” StarBench sends its file search tool as `search_files` in that configuration and maps calls back to the original tool. With web search off, it uses the usual name.
- When enabled, the built-in prompt explicitly says that provider-side search and page reading are available alongside local file and command tools. It tells the model to search first when the facts might have changed or it is unsure, and to name the pages it used. Earlier wording only mentioned the option to search. On 2026-11-24, deepseek-flash claimed it lacked internet tools in 9 of 24 High/Low attempts to find the latest Electron version. With explicit wording it searched in all 16 attempts. It searched normally for other questions, such as TypeScript releases or the week's technology news, with either prompt. Results at Low varied as behavior on DeepSeek's side changed. Two hours later (2026-11-24 at 02:10), a freshly packaged build searched only once in 8 Low attempts. The Debug Panel confirmed the tool and prompt were present. All 4 High attempts searched.
- Search records are returned with the reply to the same provider for use on the next turn. In testing, xAI searched again when the record was absent. With search disabled, earlier search parts become a short description of the queries and pages read, without repeating page contents. In testing, Claude wrote citation markers into its reply as ordinary text when given the old search results without the search tool. When the search material was removed entirely, it denied having searched. Neither behavior has recurred since the short description was substituted.
- Claude Opus 5.5 binds signed thinking to the preceding conversation. Turning search off changes the tools and system prompt. On 2026-11-23, after two turns with search on, the third turn, sent with search off, returned 400 (“Invalid `signature` in `thinking` block … bound to a different conversation”). On Anthropic's official API, adaptive-thinking requests now include `thinking.block_binding.prefix_mismatch_behavior: "drop_block"` with the `thinking-binding-controls-2026-08-01` beta. A prefix mismatch makes the service drop the old thinking and continue. The visible reasoning is unaffected. Haiku 5.5 also accepted the setting. Editing the prompt or continuing on another day (which changes the date in the system prompt) also breaks the match and is handled the same way.
- Claude can search up to 8 times and fetch up to 8 pages per turn (all the requests of a turn count together), with up to 40,000 tokens per page. Anthropic allows it to fetch only URLs already present in the conversation. StarBench uses the direct-call versions of the tools because the newer version that filters results with code by default was slower and consumed more tokens in testing.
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
- Two conversations can work in the same folder at once. If they edit the same file, the last write wins. Assign them different files or use separate folders to avoid overwrites. Git repositories also support separate worktrees, as described below.

### Sending messages while the model works

- While the model is working, you can still type and send messages. They wait above the composer and are handed to the model together once it finishes its current step (when the running tool call ends), and it continues with them. Messages handed over this way are marked **Mid-turn** (插话) in the conversation.
- If they cannot wait, select **Send now** (立即发送). What the model is thinking or writing is cut short, what it has already written stays in the conversation, and it continues with your messages. While the model is running a tool or waiting for your answer to an approval, while StarBench is compacting the context automatically, or after the conversation's model was changed, Send now is not available and the messages keep waiting.
- If messages are still waiting when the turn ends normally, they are sent as a new message if you are looking at that conversation. If you are in another conversation, they stay, and a notification at the upper right tells you. After Stop or an error, they also stay above the composer. You can send them, or select **Take back** (收回) for one or **Take all back** (全部收回) to put them back into the composer.
- If you change the model during the turn, the messages are not handed to the working model. They go to the newly selected model after the turn ends.
- Up to 10 messages can wait at a time, with up to 10 files among them. A message with a Skill has to wait until the turn is over.
- On 2026-12-14, queuing and **Send now** (立即发送) were tried with real services and worked: DeepSeek, Anthropic's claude-opus-5-5, xAI's grok-4.7 (through the Responses API), and Google's gemini-4-hydrogen. OpenAI's GPT has not been tried. Later changes to this feature have not been tried with real services.

### Using a Git worktree for a conversation

In 0.1.0-r.14 and earlier, merging, deleting worktrees, and other operations could lose files (B58 to B63 in the [known issues](KNOWN_ISSUES.md#english)). Please update to 0.1.0-r.16 first.

A Git worktree is a second checkout of the same repository in another folder, on its own branch. In a worktree conversation, the model edits that checkout. The folder you normally use (the “main checkout” below) stays as it is until you merge the changes back.

**Starting a worktree conversation**

- For a new conversation in a Git repository, the bar above the composer shows a Worktree toggle beside the folder. It starts off. The selected folder must be the repository root containing a `.git` directory. A subdirectory does not qualify. Git must be installed. On Windows, use Git for Windows 2.56.1 or later: earlier versions have security issues that the Git project published in November 2026.
- The first time you turn it on for a repository, StarBench asks “Allow Git to run in this repository?” (允许在这个仓库里运行 git 吗？). Manage approvals in Settings → General under Repositories where Git may run (可以运行 git 的仓库). Removing an approval prevents further Git operations there. Existing worktrees stay on disk. To check status, merge, or delete one, select **Allow Git…** (允许运行 git…) in the bar above its conversation's composer. Trying to delete the conversation tells you where to re-enable it.
- After enabling the toggle, select the suggested name (for example `1125-1`, a date and sequence number) to edit it. Names can contain lowercase letters, digits, and hyphens. Sending the first message creates the worktree and starts the conversation in it. A warning appears if another worktree or branch already has the name. If you send the message, StarBench selects the next free name and reports it at the upper right.
- There are seven cases in which a worktree cannot be created. The message explains the reason and what to do:
  - Git may distrust a repository owned by another user or stored on a drive that does not record ownership (such as exFAT or a network drive). If it is genuinely your repository, run the suggested `git config --global --add safe.directory "path-to-repository"` once and retry. That one command is enough. Git treats the nested worktree as another folder and would otherwise ask again. Once Git trusts the repository itself, StarBench also tells Git about the worktree it created there. It does this only for a repository Git already trusts. If a repository with an existing worktree later becomes untrusted, for example after moving to exFAT, status, merge, and deletion show the same guidance.
  - The worktree sits inside the repository, so each path in it is about 30 characters longer than in the main checkout. Creation fails if a path exceeds the 260-character Windows limit. Try a shorter worktree name or repository path, or configure Git for long paths (`git config --global core.longpaths true`). StarBench cleans up a partially created worktree.
  - `.starbench` in the repository, or `worktrees` inside it, is a link: the worktree would be created where the link leads instead of inside the repository. The message names the link and where it leads. Rename the link, or delete only the link itself (not what it points to), and try again. With `core.symlinks=true` set in Git, cloning or pulling someone else's repository can bring in such links.
  - Git still remembers an earlier worktree at the same location whose folder no longer exists: StarBench does not clear that record for you. Choose another name, or, if you are sure you no longer need the earlier one, make Git forget it with the `git worktree remove "path"` command shown in the message, and try again.
  - The repository's `.git` folder contains something StarBench does not recognize or considers unsafe (see “How StarBench runs Git” below): the message states which item, where it is, and what to do. Until that is resolved, existing worktrees in this repository cannot show their status, be merged, or be deleted either.
  - StarBench cannot make Git ignore the folder that holds worktrees: `.git\info\exclude` cannot be read or written (for example, because it is read-only), or it is a link and the file it leads to does not have the line `/.starbench/` yet. Fix that, or add the line yourself, and try again.
  - The Git on this computer is too old (earlier than Git 2.35) for StarBench to check first. Install a newer Git, restart StarBench, and try again.

**Location and contents**

- Worktrees live under `.starbench\worktrees\name` in the repository, on branches named `starbench/name` starting at the main checkout's current commit. StarBench adds a line at the end of `.git\info\exclude` (the existing content stays unchanged, whatever its encoding) so `git status` and `git add` in the main checkout ignore `.starbench`. File searches in main-checkout conversations skip it as well.
- Uncommitted changes and ignored files such as dependencies and local `.env` files are absent from the worktree. Programs running in it can still resolve `node_modules` in the main checkout, so most JavaScript projects do not need a second dependency installation.
- Line endings follow your Git `core.autocrlf` setting. With `true` (the default installer option in Git for Windows), worktree files use CRLF. Files touched in the main checkout by a merge also use CRLF. Git still considers those line endings equivalent.
- The sidebar lists the conversation under its repository, with a branch marker to the right of the title. Folder trust and workspace memory belong to that same repository.

**During a conversation**

- The bar above the composer shows “Repository › worktree,” a changed-file count, and a **Merge into …** (合并到 …) button. The branch name on the button is the current branch of the main checkout.
- The model gains five tools. It can check status without asking. Committing worktree changes, merging new commits from the main checkout into the worktree, and choosing a side for a conflicted file are treated like file edits under Workspace write (工作区内修改), because they change only the worktree. Merging the worktree into the main checkout writes outside the conversation's folder and requires approval in every mode except Full access.

**Merging**

- Select Merge into… or ask the model to merge. StarBench first commits any uncommitted worktree changes using the conversation title as the commit message.
- The main checkout can only fast-forward to the worktree commit. It is never left half-merged. If the main checkout has new commits, StarBench first tries to merge them into the worktree. If there is a conflict, the merge into the main checkout stops, leaving both sides in place. Conflicts can be resolved in the worktree before trying again.
- Conflicted text files can be resolved by editing out the conflict markers, which StarBench checks even in large files. Binary files and modify/delete conflicts have no markers. If such a file is still in its conflicted state, StarBench declines to commit or merge and asks the model to use the side-selection tool to keep the worktree or main-checkout version, including deletion if that side deleted it. Choosing one side discards the other side's changes to that file. You choose which version to keep. The model is instructed to ask when you have not specified a side, but it may not always do so. Workspace write and Full access do not prompt for the side-selection step. Workspace write still prompts before merging into the main checkout. The tool handles one file at a time. Passing a directory does not modify its contents. To help explain what is at stake, conflict details list the last two commits touching each side (short hashes and subjects) for up to 12 files. Merge commits are excluded so an earlier merge from the main checkout does not count as a worktree change. For a renamed or moved file, both names are considered and the other name is shown. Invisible characters in subjects, including control, bidirectional, and zero-width characters, become spaces. Long subjects are truncated at character boundaries. StarBench runs this inspection with its own Git integration rather than asking the model to invoke Git through the shell, where repository-configured programs such as filters could run. Files with a repository-specified merge driver use the same side-selection handling because StarBench does not run that driver.
- StarBench also stops a merge if it would overwrite uncommitted files in the main checkout and identifies the files involved. This includes an existing file in the path of a new tracked file, even when the existing file is ignored. For example, the main checkout could have a local `.env` where the worktree added a tracked file of the same name. Git itself would silently overwrite the ignored file. StarBench prevents that. It also does not merge when a submodule would be replaced with different content while its folder has something in it, or when a folder in which files would be deleted is actually a link, because Git would delete them. Unrelated uncommitted changes are left alone.
- The same applies when bringing new commits from the main checkout into a worktree: if a place the merge needs already holds content that is not committed to this repository (including files and folders Git ignores), or there is a link on the way, StarBench does not bring the commits in and tells you which ones. Move or rename them, then try again. The same applies when a submodule would be replaced with different content while its folder has something in it. When both sides have new commits, this needs Git 2.38 or later.
- A committed folder may actually be a link, with the files stored elsewhere. A merge that only changes files in it is not affected. When files would be added or deleted in it, StarBench does not bring the commits in, because Git might delete the link as well. Replace the link with a real folder, then try again.
- When you choose which side to keep for a conflicted file, StarBench does not apply the choice if something else (such as a folder or a link) is already at its place, or if the folder it is in is actually a link, and tells you which one, because Git might delete it together with its contents.
- Commits skip submodules, because a submodule has its own settings, which StarBench has not checked. If a submodule moved to another commit or has a conflict, handle it yourself with Git in a terminal; anything you staged yourself goes into the next commit.
- A completed merge is recorded in the conversation and in a notification at the upper right. Select **View** (查看) to see the changed files or **Undo** (撤回) to return the main checkout to its pre-merge state. Undo is available only while the main checkout is on the same branch and commit as immediately after the merge. Switching branches, even to one at the same commit, disables it to avoid moving the wrong branch. Worktree commits remain available for a later merge. Undo is also refused, with the items named, when a place it needs already holds content that is not committed to this repository, or when a folder in which it would restore or delete files is actually a link.

**Deleting a worktree**

- Deleting its conversation also deletes the worktree and its branch. If it has unmerged changes, StarBench asks for confirmation. Confirming discards those changes irreversibly. Archiving keeps the worktree.
- Some files may be marked so that Git does not check them for changes: marked by you with `git update-index --assume-unchanged` or `--skip-worktree`, or left by a `core.ignoreStat` setting, even one that was later turned off. Changes to these files show neither in Git's status nor in StarBench's, and StarBench does not commit them. StarBench leaves the marks alone, because you may have set them on purpose (for example, for a local configuration that holds a password). Before deleting a worktree, StarBench checks these files separately and asks you first about any that changed or whose state cannot be determined. It also checks them before bringing new commits from the main checkout into a worktree: files marked with `--assume-unchanged`, or left by `core.ignoreStat`, that changed or cannot be checked stop it, and the message explains what to do. This is because Git restores them to their committed content when a merge fails.
- Some things are invisible to Git: files whose paths are too long; files in folders whose names end with a dot or a space or contain broken characters; folders that cannot be opened; and files or folders named `.git` in subfolders. They are not in StarBench's status, and StarBench neither commits nor merges them. Before deleting a worktree, StarBench looks for them separately, asks you first if it finds any, and names where one of them is (folders ignored by rules are not searched). The name problems and `.git` are looked for only on Windows.
- StarBench also asks first when the worktree has submodule content: a submodule's folder has something in it, Git keeps the submodule's repository for this worktree, or submodule changes are already staged. StarBench does not check submodules, which may hold changes that have not been committed or pushed. Confirming deletes them along with the submodules' own changes and commits, and this cannot be undone.
- If another conversation (archived ones included) also uses the worktree, StarBench deletes only the conversation, leaves the worktree and its Git branch alone, and tells you at the top right which conversation uses it. The worktree is deleted only after every conversation that uses it has been deleted. If an old conversation's worktree is already gone (for example, because the repository was deleted and recreated, or you deleted the worktree and its Git branch yourself with Git), a new conversation may get the same name: then two conversations remember the same location, and StarBench cannot tell which conversation the current worktree was created for. A conversation saved by an older version of StarBench may lack the note that it is in a worktree and remember only the folder: it still counts as using the worktree, but deleting it does not delete the worktree, and the message explains how to delete it yourself.
- When StarBench cannot tell whether another conversation uses the same worktree, it deletes nothing, and the message explains why and what to do. There are two such cases: that conversation's worktree has the same name and the way to its repository goes through a link whose destination cannot be determined, or a conversation's file cannot be read.
- Git forgets only the worktree being deleted. Other worktrees whose folders cannot be found stay in Git's records, for example ones you created on an external drive that is not connected now. When StarBench cannot make Git forget just this one, its record and Git branch remain and the name cannot be reused for now, for example when a file of the same name now sits at its location. To clean up, move that file away, open a terminal in the repository folder, and run `git worktree remove ".starbench/worktrees/name"` and then `git branch -D starbench/name`.
- When a worktree contains a junction to another folder, such as a linked `node_modules`, removal deletes only the junction and leaves its target intact.
- Windows can block removal while a program is running in that folder, such as a development server, or another process has a file open. StarBench keeps the conversation and reports the path. Close the program or file and retry. Some files may already have been deleted at that point (committed content can still be recovered from Git). When you delete again, the missing files count as unmerged changes, and StarBench asks you first.
- For a worktree you locked with `git worktree lock`, deleting the conversation asks whether to unlock and delete it and shows the reason recorded when you locked it. If there are unmerged changes, the prompt asks whether to discard them. Confirming with **Unlock and delete** (解锁并删除) also unlocks and deletes the worktree.
- If a worktree folder lacks the `.git` file written by Git, or the file points outside this repository, StarBench stops treating the folder as a worktree and does not run Git in it. Git there could otherwise find the main checkout or another repository. Deleting the conversation cleans up the folder, with confirmation if files remain.
- If any of the three folder levels leading to the worktree in the repository (`.starbench`, `worktrees`, and the worktree's own folder) is a link, StarBench does not treat that place as a worktree either: it does not run Git there; this conversation's file tools, Run command, and plugin tools no longer read or write files there or run commands there; and deleting the conversation deletes nothing, because what the link leads to may not belong to this worktree. The message shown when deleting names the link and where it leads. Rename the link, or delete only the link itself (not what it points to), then delete the conversation.
- When the repository cannot be found (it was deleted, renamed, or moved, or its drive or network location is not connected), the repository folder no longer holds the original Git repository, or the way to the repository goes through a link you have not trusted yet, StarBench does not look at the worktree and does not run Git there: when the folder is no longer a repository, Git would find another repository further out and act on that one. When you delete such a conversation, StarBench first asks **Delete only this conversation?** (只删除这个会话吗？) and states the reason. After you confirm, it deletes only the conversation and touches no files on disk. If the worktree still exists, it stays in `.starbench/worktrees` in the repository for you to handle with Git later. If only the drive or network location is not connected, you can cancel and delete after it is connected again. When you delete a whole workspace, StarBench asks about all such conversations at once.
- **Commit the changes in a worktree before you pull or switch branches with Git.** Git treats ignored folders such as `.starbench` as content it may overwrite: if the commit you pull or switch to happens to contain something with the same name, Git replaces it without notice, and uncommitted changes in it are lost. StarBench's own merges check first, so they do not do this, but StarBench cannot stop Git run by you or by the model through a command. Committed content is kept in the repository's Git and is not lost. Ignored files (such as `.env`) are not committed with it, so back them up separately.
- After you remove repository approval in Settings → General, StarBench cannot delete a conversation whose worktree still exists because removal requires Git. Deleting from a conversation's menu shows a notification with **Open conversation** (打开会话). Removing an entire workspace stops before deleting any of its conversations, and a red box below the sidebar names the one blocking removal. Open it and select **Allow Git…** (允许运行 git…) in the bar above the composer before retrying. A conversation whose worktree folder and branch are both gone can be deleted without Git.

**How StarBench runs Git**

- StarBench runs Git only in repositories you have approved, and does not push or pull.
- **Before every Git run, StarBench checks the repository's `.git` folder.** Git acts on what it finds there, so StarBench first checks it as plain data and does not run Git if it differs from what Git itself creates. The message states which item, where it is, and what to do. Until that is resolved, do not run Git in that repository yourself either (not even `git status`). Common cases:
  - **Unrecognized settings.** For `.git/config` and each worktree's own settings, the allowed settings are listed one by one. Anything Git recognizes that is not on the list is refused, including settings that future versions of Git add. Common ones are hooks written in settings (`hook.*`), references to other settings files (`include`, `includeIf`), pointing the working directory elsewhere (`core.worktree`), and Git LFS extensions and custom transfers. Parts that Git does not recognize at all work as usual (for example, gitflow), and so do settings that other tools add for branches and remotes (for example, those written by VS Code and GitHub CLI).
  - **Unsuitable values.** A file named in the settings (an ignore file, an attributes file, or the key for SSH signing) is on another computer or its location cannot be determined; it is written as a relative path, lies inside the repository, or can only be reached through the repository (use a file outside the repository, written as a full path or a path starting with `~/`); or a value is written in an unusual way.
  - **Settings files that cannot be read:** something in them is malformed, or they are larger than 4 MB. If one cannot be read for the moment (for example, because another program is using it), the message asks you to try again later.
  - **Content from another repository would be used.** A repository cloned with `git clone --shared` or `--reference`; an incomplete `.git`; or worktree records that do not belong to this repository.
  - **Links.** A link in `.git` at a place where Git itself never creates one, or a link that leads to another computer, including folders in the repository that hold files tracked by Git. Some tools create `hooks`, `objects`, or `refs` as links; that is fine as long as they do not lead to another computer.
  - **Filters that come with the repository** (for example, git-crypt). The repository's settings name a filter, and your own global settings have no filter of the same name, or lack part of it. StarBench does not run programs named by the repository; but without the filter, the files it should process would be committed as they are, which means in plain text if the filter is for encryption. So StarBench does not run Git in such a repository, and worktrees cannot be used there. If your own settings have all of it, yours is used.
  - **Folders whose names end with a dot or a space** (Windows only). The repository's path must not contain them, because Windows takes such a folder for another one.
  - **Folders whose names are not UTF-8** (Windows only). In some old repositories, folder names were written in GBK. Git turns them into other names, so StarBench cannot tell which folder it would go to. If only file names are like this, the repository works as usual.
- Repository hooks are not run. Merge drivers and programs for diffs and signing named in the repository's settings are not run either: if your own global settings have one of the same name, yours is used; otherwise none is. After replacing them, StarBench also has Git confirm the result itself. Filters come only from your own global settings (see above); if either you or the repository requires a filter not to fail (`required`), it is treated as required. File monitors are never used.
- Neither the Git nor the Git LFS that StarBench runs downloads anything. When a partial clone (`git clone --filter`) lacks content that is needed, StarBench stops and tells you. Git LFS files that are already downloaded are used as usual; ones that are not stay as pointer files.
- For a few settings, Git run by StarBench always uses fixed values, even if your global settings differ. For example: untracked files are always visible; merges do not stash uncommitted changes first (`merge.autoStash`); and conflict resolutions remembered by `rerere` are not used. Git you run in a terminal is not affected.
- Git looks at where each worktree in its records is. If the way to one of them goes through a link that leads to another computer, or whose destination cannot be determined, StarBench does not run Git in this repository, and the message names the worktree. The same applies when a record directly names a location on another computer (not the one the repository is on) or a location that cannot be determined; the message names the record.
- Git itself decides trust from ownership and `safe.directory`, and StarBench follows that decision. It performs no Git operations in a repository Git distrusts. The only exception is the nested worktree described above. Once the repository itself is trusted, StarBench also tells Git about the worktree it created inside it.
- StarBench uses UTF-8 for its Git operations. Even if your configuration uses another encoding for output or commit messages (`i18n.logOutputEncoding` or `i18n.commitEncoding`, commonly `gbk` on Chinese Windows systems), StarBench reads subjects correctly and does not label its own commits with that encoding. This does not affect Git in your terminal.
- **These are additional precautions, not guarantees.** They cannot cover the following:
  - If another program changes `.git` after StarBench checks it and before Git reads it, StarBench cannot notice. The same goes for links that appear only while Git is running.
  - A few places are not checked. When a repository has Git LFS files, Git LFS may still access other computers, as it also does when you clone such a repository with Git yourself.
  - Which files go through a filter (for example, for encryption) is decided by attributes files such as `.gitattributes` and `.git/info/attributes`, and the repository's settings can also replace your own global attributes file. StarBench does not check the content of attributes files, just as when you use Git in a terminal.
  - Programs named in your own global settings run as usual.
  - When an operation is cancelled or times out, programs started by Git cannot always be stopped, for example ones started with `sh`; the step ends only when they finish.
  - This has been tested only on Windows, not yet on macOS or Linux.
- These conventions apply to Git operations launched by StarBench itself. When the model uses the Run command tool to invoke Git, the normal command permission rules apply; on Windows, one of the fixed settings above is also given to it. StarBench also gives that setting to the local MCP servers it starts.

### Links and code in replies

**Confirming before opening a web page**

- Clicking a web link in a reply, a source of a Claude answer, or a web-search result opens a dialog with the complete URL and the site highlighted. Cancel has focus by default. Select Open to launch it in your browser, or Copy URL to copy the address.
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
- Some Anthropic models may decline a request for safety reasons. On supported models, StarBench asks the service to switch automatically to another model to answer, using its beta `fallbacks` feature. Some refusals cannot be handed to another model; those are still displayed. What the first model was thinking and the tools it wanted to call are not sent back with the conversation, and those tools are not run.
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
- Some providers repeat the API key they received in their error messages. Before an error is shown, saved, or passed to plugins, keys in it (including the token used for ChatGPT sign-in) are replaced with `[API Key]`, and user names and passwords in addresses with `***`.
  - If the key entered for a local provider is an ordinary word (for example, `ollama`), it is replaced only when the error is about the key; otherwise the error would become unreadable.
  - If an address contains a user name or password, or a key contains line breaks, Chinese characters, or full-width characters, the request is not sent, and the error states why.
  - Errors already saved in conversations earlier are not changed. If one contains your key, disable that key at the provider.
- When an OpenAI-compatible (Chat Completions) provider returns something other than an answer (for example, a web page because the address is wrong), the conversation shows an error, with the provider's own words when it gives a reason. Chunks without `choices` in an answer (for example, ones with only usage) are skipped without affecting the answer. When StarBench asks for a streamed answer but a provider on the internet returns the whole answer at once, it is shown as usual without a second request. These cases were verified with local mock providers.
- When files for settings, conversations, plugins, memory, or usage are in use by another program (for example, antivirus, backup, or sync software), StarBench waits a moment and tries again. It neither treats them as missing nor overwrites them with defaults.
  - If they stay unreadable: if the settings cannot be read at startup, the window shows only the reason, and while running StarBench keeps using what it read before; if the plugin settings cannot be read, plugins do not start yet; if the memory settings cannot be read, memory is treated as off; a memory that cannot be read is not sent to the model in this turn; usage is kept in memory for now; a conversation that cannot be opened cannot receive messages either, and what you wrote goes back into the composer. Everything recovers by itself once the files can be read.
  - If a change made at such a time cannot be saved, a notice at the top right of the window says so, and the original content stays unchanged.
  - When a file is damaged (for example, by a sudden power failure), StarBench first saves the original content beside it, with `.broken-` and the time in the file name, and then says so at the top right. Settings go back to the defaults and no folder is trusted; all plugins are disabled, memory is turned off, and usage starts over. If the settings file is damaged or disappears while the app is open, StarBench writes back the settings it read earlier. Damaged conversations and `mcp.json` are not changed.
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

- **The installer is not signed yet.** On the first launch after downloading it, Windows shows “Windows protected your PC.” Select More info → Run anyway to continue. On Windows 11 with Smart App Control turned on, StarBench may be blocked outright, with no Run anyway option. Windows currently does not let you make an exception for a single app. Code signing is being prepared. No version is signed so far, and the release notes will say which version is the first to be signed.
- The packaged build enables Electron safety fuses. It cannot run as Node.js, ignores `NODE_OPTIONS` and `--inspect`, and checks `app.asar` for tampering at startup.
- The installed, portable, and source versions share one data directory (`%APPDATA%\StarBench` on Windows) so conversations, settings, plugins, and Skills are available across all three. Conversation images are stored separately in `attachments` within that directory. Copy it together with `sessions` when backing up or moving. Uninstalling the app leaves this directory in place.
- Local MCP servers launched with `npx` or `uvx` still need Node.js or Python installed on the machine. StarBench does not bundle these runtimes for them.
- Packages have been built and verified only on Windows. On macOS and Linux, the same build command must run on the respective operating system. Those builds have not been tested.

## Security notes

**Please use the latest version.** Known security issues in older versions have been fixed in later ones, apart from S91 below. Expand the list below to see which version fixed what. If you still use 0.1.0-r.14 or earlier, do not select a folder of unknown origin, such as an extracted download or someone else's repository, as your workspace, and do not use worktrees in repositories someone gave you or that others can modify. On newer versions, keep Ask every time enabled when handling such folders and avoid Workspace write and Full access.

<details>
<summary><b>Security issues and fixes by version</b></summary>

- **0.1.0-r.8 and earlier:** nine security issues, fixed in 0.1.0-r.9.
- **0.1.0-r.11 and earlier:** another nine security and privacy issues, fixed in 0.1.0-r.12.
- **0.1.0-r.14 and earlier:** another twenty-six security and privacy issues, most of them related to worktrees, as well as several issues that could delete or empty files (see B58 to B63). Editing a file that was not UTF-8 corrupted it (B79). All of these are fixed starting with 0.1.0-r.16. 0.1.0-r.15 was not released separately; please update directly to 0.1.0-r.16 or later.
- **0.1.0-r.16:** another seven security and privacy issues (S93 to S99), including invisible characters in replies that were not marked, arguments of local MCP servers that could run other commands, and a few environment variables that could be sent as request headers, fixed starting with 0.1.0-r.17.
- **0.1.0-r.17:** another six security and privacy issues (S100 to S103, S113, and S114), including Cancel not stopping the connection after the GitHub read token was submitted, the global memory notice saying that only new conversations would use a global memory while ongoing conversations in other workspaces did too, and the Full access confirmation applying to another conversation after a switch. Fixed starting with 0.1.0-r.18.

</details>

One issue remains, and no change is planned for it: S91 occurs only when you have entered request headers for a remote MCP server and the server redirects requests to another path on the same host (redirects to another host are not followed). See the [known issues](KNOWN_ISSUES.md#english).

Report a new security issue privately to the author using the repository's [private vulnerability reporting form](https://github.com/Longying-2403/StarBench/security/advisories/new). Do not open a public issue for it.

The [known issues list](KNOWN_ISSUES.md#english) covers security issues and bugs, including resolved ones, with severity, the version where each was found, impact, workarounds, and fixes.

### Other precautions

- **Commands can operate outside the workspace.** Path checks apply only to the file tools. Once allowed, a command can do anything your user account can do. Read it before approving. Commands use the accounts signed in on this computer (gh or git, for example) and may also write to GitHub or merge pull requests, whatever the connector allows. Full access allows every command without prompting, and that mode persists with the conversation across app restarts until you change it.
- **On Windows, programs that commands start by name are looked up only on PATH, not in the workspace folder first**, including those started by `cmd.exe`, batch files, and npm scripts. StarBench sets the environment variable `NoDefaultCurrentDirectoryInExePath` for this. It applies only to commands the model runs and MCP servers StarBench starts, and does not change the settings of your computer or terminals. This way, a program of the same name in the workspace folder (for example, `node.cmd`) cannot run in place of the real one. The cost: a script that starts another script in the same folder must write it as `.\name` (for example, `call .\helper.bat`); writing just `helper.bat` reports that it cannot be found. If the project's scripts are hard to change, you can have the model put `Remove-Item Env:NoDefaultCurrentDirectoryInExePath;` before that command; it applies only to that command.
- **File tools do not follow links to other computers.** When a link in the workspace folder leads to a network share (`\\computer\…`), reading, writing, listing, searching, and images and file links in replies are refused outright, without connecting to that computer, unless the workspace folder itself is on that computer. One more kind of link is refused: a path that first goes through a link written with a full path (all junctions are like this) and then through a link that uses `..` to climb out of the folder the first one points to. Windows and StarBench may take it for two different places; use the real path instead. On Windows, relative links (ones not written from a drive letter) are also refused in three forms: with two separators in a row, with `/` as the separator, or with `..` climbing above the root of the drive. Windows might lead elsewhere, or nowhere. Links with characters that cannot be recognized (shown as diamond-shaped question marks) are refused on every system. On Windows, names in a path also cannot contain a colon (the NTFS stream notation, such as `a.txt:note`). Run command is not subject to these limits.
- **On Windows, StarBench neither opens nor shows a file when the system might find a different one.** StarBench reads and writes files by their full names, but when a file is handed to the system to open, Windows might find another file or folder, or even connect to another computer. So in the following three cases, clicking a file link or image in a reply neither opens nor shows it: a name in the path ends with a dot or a space, which Windows removes; a folder name ends with `.{…}` with a GUID in the braces; or a folder's `desktop.ini` somewhere on the path sets an entry to a GUID, or is a link, larger than 1 MB, or fails to read (GUIDs only in `[…]` section names, such as folder notes, do not count). Short names (for example, `DOCS~1`) are expanded to full names before the check, and the file type is judged by the full name too. The model's file tools can read and write existing files but do not create names that end with a dot or a space, and commands do not run when the workspace folder's path has such a name. Renaming the file or folder makes it usable. For `desktop.ini`, the link states which one it is (it is usually hidden); you can delete it once you are sure it is not needed.
- **In Workspace write mode, project scripts can change without a prompt.** From 0.1.0-r.12 onward, writes inside `.git`, `.vscode`, and `.idea` still need approval. Project scripts, such as the scripts in `package.json`, are treated as ordinary files in this mode. They can be changed without a prompt, and the changes take effect when you later run the corresponding script. Review the changes before running it. Keep Ask every time enabled for folders of unknown origin. [Known issue S10](KNOWN_ISSUES.md#s10-workspace-edits-could-allow-indirect-command-execution)
- “Don't ask again in this conversation” applies to the tool type. Selecting it for Run command allows all subsequent commands in that conversation without asking until StarBench restarts or the conversation is moved to another workspace.
- **Edit file changes only UTF-8 text files.** Starting with 0.1.0-r.16, files that are not UTF-8 (for example, Chinese files encoded in GBK or Big5) are refused and left as they are, and Read file first tells the model that a file is not UTF-8. Write file can still be used; what it writes is UTF-8, and the original encoding is not kept. Earlier versions corrupted the characters in such files (see B79 in the [known issues](KNOWN_ISSUES.md#b79-when-the-model-edited-a-file-that-was-not-utf-8-it-corrupted-the-text-in-the-file)).
- **Trusting a folder is not a security boundary.** It only confirms that you know the model will read the folder and that its contents will be sent to the model provider. Folders of unknown origin, such as downloaded archives or other people's repositories, can contain instructions aimed at the model. After trusting such a folder, keep Ask every time (每次询问) enabled and read each command before allowing it.
- Attachments are not limited to the workspace. Choosing a file for a message can send its contents to the model provider as described under “Attaching files to a message.”
- **Old content that the model overwrites stays in the conversation.** While Track usage and context (统计用量和上下文) is on, the lines that the model removes and adds when it writes or edits a file, with a few unchanged lines above and below them, are saved in the conversation's record on this computer, so that you can see them on the Changes page (改动). This record is not sent to any model provider; what the model itself has read or written is sent to it in any case. If a file holds a key or something similar, what was overwritten stays there too: turning the statistics off, editing a message, or sending it again does not remove it. Only deleting the conversation does.
- **Allow Git only in repositories whose origin you understand and that others cannot modify.** Git acts on what is in the repository's `.git` folder, which can name programs to run and can make Git use files elsewhere. A downloaded, extracted, or shared folder can carry such content. StarBench checks it every time before running Git (see “Using a Git worktree for a conversation”), but this is an additional precaution and cannot guarantee safety.
- **Plugins have full access.** They run in the app's process and can read or write any file accessible to it, run commands, and access your API keys and ChatGPT sign-in credentials. A plugin with a UI also runs its UI code in the app window. Enable only plugins you trust. New plugins start disabled. If a plugin prevents StarBench from opening or makes its window unresponsive, start it once with `--no-plugins`, then disable the plugin on the Plugins page.
- Skill files contain instructions for the model. MCP servers are either programs running on your machine or remote services receiving your data. Check what an unfamiliar Skill or server does before installing it.
- **Text that a connector reads may have been written by others.** Repositories, issues, and pull requests can contain instructions for the model, and in **Full access** the model does not ask you before following them. When the model reads repositories that others can also write to, keep **Ask every time** and check what the model is about to do before you allow it.
- **Writing through a connector cannot hold back a repository's own automation.** If a repository's automation, such as GitHub Actions, runs on pushes to any branch or on pull requests, it runs the code the model pushed, and the secrets that automation can use may be taken out with it. After a merge, any automation on the target branch runs too. Turn on writing only for repositories whose automation you know, and give the write token only the repositories the model should write to. See [Connectors](docs/connectors.md#english).
- **Credential encryption cannot stop programs running as you.** It keeps another computer or Windows account from reading the stored secrets, but a program running under your own identity can decrypt them. Avoid running software from unknown sources on this machine.
- Your code and conversation content are sent to the model provider you configure. The system prompt includes the full workspace path, which often contains your Windows username. Loading a Skill also includes its folder path.

## Project layout

```
StarBench/
├── src/
│   ├── main/         Electron main process
│   ├── preload/      Bridge between the renderer and main process
│   ├── renderer/     React UI
│   └── shared/       Shared types, folder paths, plugin UI URLs, notifications and
│                     shortcuts, usage totals, model context lengths and compaction
│                     settings, permission rules, attachment types and limits, themes,
│                     relative timestamps, memory formats and lists, version formatting
│                     and comparison, worktree names and paths, turn-error records,
│                     Unicode-safe text truncation, sources of answers, counting
│                     changed lines, and where a bare web address ends
├── test/             Tests (node:test)
├── docs/             Documentation for plugin backends and UIs, Skills, MCP, and memory
├── types/            Type definitions for plugin authors, also used to
│                     check the app's code
├── plugins/          Plugins shipped with the app (Debug Panel)
├── memory-commands/  The four memory commands (memory, memory-add,
│                     memory-edit, memory-del)
├── examples/         Sample plugins and a sample Skill
└── electron-builder.yml   Packaging configuration
```

<details>
<summary>Main files in <code>src/main/</code></summary>

```
src/main/
├── agent.ts            Agent loop: request a model response, execute
│                       tools, return results
├── repeats.ts          Counts calls repeated within a turn: when to tell the model,
│                       and when to stop
├── tools.ts            Tool registry and built-in tools
├── providers/          API adapters (chat.ts, responses.ts, anthropic.ts, gemini.ts)
│                       provider search record parsing (web-search.ts), and removal of
│                       API keys and passwords from errors (secrets.ts)
├── chatgpt/            ChatGPT sign-in protocol (oauth.ts) and end-to-end
│                       sign-in flow (login.ts)
├── models.ts           Model lists, names, and reasoning levels from
│                       OpenAI-compatible providers
├── service-problem.ts  One-sentence explanations when a provider gives no
│                       model list or answer
├── try-provider.ts     The Test button when adding or editing a provider: fetch the
│                       model list, then ask the model for one sentence
├── settings-model.ts   Settings schema and migration of earlier formats
├── workspaces.ts       Previously used workspace folders
├── workspace-files.ts  Workspace file links in replies, image previews,
│                       and open behavior
├── attachments.ts      Read attachments and determine whether they are images,
│                       text, or unsupported
├── language.ts         Detect the user's language for the model's reasoning instruction
├── kernel.ts           Cordis plugin kernel and services exposed to plugins
├── plugins.ts          Discover, enable, disable, and reload plugins
├── plugin-channel.ts   Communication between plugin UIs and their backends
├── sampling.ts         Plugin-controlled sampling parameters and
│                       per-message plain chat mode
├── plain.ts            Represent historical tool calls as text in
│                       requests without tools
├── trace.ts            Request and response records for observer plugins
├── meter.ts            Request timings and usage for the meters below the composer
├── compaction.ts       Trim or clear tool results, summarize earlier turns, and
│                       construct post-compaction requests
├── skills.ts           Discover and load Skills
├── mcp.ts              MCP client
├── memory.ts           Memory files, per-conversation snapshots, and memory
│                       tools for each turn
├── session-search.ts   Find conversations by title and message content
├── title.ts            Generate conversation titles, choose request content, and
│                       clean up the result
├── update-check.ts     Query GitHub releases and store the last update
│                       check time and result
├── github.ts           Identify the GitHub repository from the origin URL in
│                       .git/config without running Git
├── git.ts              The only entry point for Git run by the app. Only approved
│                       repositories, checked before every run, with hooks and network
│                       access off and repository-configured programs disabled
├── git-folder.ts       Checks the `.git` folder before running Git: whether it is
│                       complete, whether it has links, and whether it would use
│                       another repository
├── git-settings.ts     Which repository settings are allowed, which are replaced, and
│                       refusal of everything else
├── git-refusals.ts     Messages shown when StarBench does not run Git
├── worktrees.ts        Worktree creation, status, commits, merges, undo, and deletion
├── worktree-users.ts   Before deleting a worktree, checks whether other
│                       conversations still use it
├── worktree-tools.ts   Model instructions and five tools for worktree conversations
├── worktree-ipc.ts     Interface for querying and operating on worktrees from the UI
├── window-look.ts      Window background and the color and height of Windows
│                       caption controls
├── store.ts            Local settings and conversation storage
└── index.ts            App windows, IPC, and which files a page may load
```

</details>

Every `src/main` module except `index.ts` and `store.ts` is independent of Electron and can run and be tested separately in Node.js.

## Not yet implemented

For what is planned next, see the [roadmap](ROADMAP.md#english).

- StarBench uses its own context compaction. Native compaction from Anthropic and OpenAI's Responses API is not integrated. There is no separate summarization model, summary editing, or compaction undo.
- Diff previews before file edits.
- Plugins can add UI in only two places so far, at the right end of the bar above the composer and in the panel to the right of the conversation. There is no shared plugin settings page, and code changes require selecting **Reload** (重新加载) manually.
- The content of Office documents attached to a message is not yet sent directly to the model. The model receives only the file's location and must use tools to read it. Direct PDF input is limited to the official Claude, Gemini, and GPT APIs. Folders cannot be attached. Trusted folders have no separate management page (removing a workspace revokes trust). There is no automatic-review permission mode.
- MCP OAuth sign-in, resources, and prompts.
- Subagents that split one conversation's work among several background agents have not been implemented yet. Worktrees currently apply only when starting a new conversation. Local files ignored by Git, such as `.env`, are not carried into the worktree. There is no view listing all worktrees. A repository subdirectory or a pre-existing worktree created elsewhere cannot serve as the starting workspace for this feature.
- macOS and Linux installers, code signing, and automatic updates.

## License

The StarBench desktop app (`src/`, including the plugin loader and the host implementation of the plugin API) is licensed under [GPL-3.0-only](LICENSES/GPL-3.0-only.txt) with the [StarBench Plugin Exception 1.0](LICENSES/StarBench-Plugin-Exception-1.0.txt).

Authors of qualifying third-party plugins may choose their own license, including a proprietary license, and distribute their plugins with the app. A plugin must be a distinct, optional extension that interacts with the app only through the public [backend](docs/plugins.md#english) or [UI](docs/plugin-ui.md#english) APIs. It must not copy, adapt, patch or replace the implementation of the app. GPLv3 still applies when you distribute the app or a modified version of it.

Unless otherwise marked, first-party files outside `src/` use the [MIT License](LICENSES/MIT.txt), including plugin type declarations, documentation, examples, skills and the bundled debug panel. Material released under MIT in 0.1.0-r.19 and earlier versions remains available under those terms. See [LICENSE](LICENSE) for the scope of each license.
