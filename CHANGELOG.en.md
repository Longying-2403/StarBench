[简体中文](CHANGELOG.md) · **English**

# Changelog

Changes to StarBench, newest first. Versions are written as `0.1.0-r.N`. The `0.1.0` part stays the same until beta testing ends. `r.N` is the revision number. Before 2026-11-24 the format was `0.1.0-rN`, without a dot between r and the number. This log uses the current notation. Revisions before r.8 (r.1 through r.7) are listed by date because their individual commits were not recorded.

## 0.1.0-r.14（2026-11-27）

### Security

- **StarBench now runs Git itself, only in approved repositories.** Worktree conversations use Git (see “Added” below). On first use in a repository, StarBench asks “Allow Git to run in this repository?” (允许在这个仓库里运行 git 吗？). You can remove approvals under **Repositories where Git may run** (可以运行 git 的仓库) in **Settings → General** (设置 → 通用).
  - Git operations are local and do not push or pull. StarBench does not run the repository's hooks or the programs specified in its own `.git/config` (filters, merge drivers, signing programs, and file monitors). Your global configuration still applies, so globally installed Git LFS is unaffected. Repositories with `core.worktree` configured are not used. All Git operations initiated by StarBench read and write UTF-8.
  - StarBench runs nothing in a repository Git distrusts (the folder belongs to another user of this computer or is on a drive that does not record ownership). The message gives Git's own `safe.directory` command.
  - These rules do not cover Git run by the model through **Run command** (执行命令). StarBench still asks according to the permission mode. Allow Git only in repositories whose origin you know. Downloaded or extracted folders can contain configuration that runs programs.

### Added

- **Conversations in worktrees (first phase).** In a new conversation whose workspace is a Git repository, you can turn on **Worktree** in the bar above the composer. The model edits a copy of the repository (`.starbench\worktrees\名字`) on its own branch (`starbench/名字`). The main checkout stays as it is until you merge the changes back, and the merge can be undone. As a result, two conversations changing the same repository at the same time do not overwrite one another's files.
  - The bar shows the repository and worktree names separated by ›, the number of changed files, and a **Merge into …** (合并到 …) button. The model gains five tools to check status, commit, merge new commits from the main checkout into the worktree, choose which side of a conflicted file to keep, and merge back into the main checkout. Merges follow the permission mode.
  - Merging can only fast-forward the main checkout. It is never left half-merged. Resolve conflicts in the worktree. You choose the side to keep, and the model asks first. StarBench refuses a merge that would overwrite uncommitted files in the main checkout or files in the path of a new file, and names the files involved. A completed merge leaves a conversation record and an upper-right notification with **View** (查看) to see which files changed and **Undo** (撤回) to reverse it.
  - When a worktree becomes invalid, StarBench tells you which of two cases applies. Either the folder is missing, or the folder remains but the `.git` file written inside it by Git is missing.
  - Deleting a worktree conversation also deletes its worktree and Git branch. StarBench asks first about unmerged changes, remaining files (with a count), or a lock set with `git worktree lock`. After confirmation it unlocks a locked worktree before deletion, including an invalid one. If it cannot determine whether the worktree is locked or cannot unlock it, it deletes nothing and gives a Chinese explanation and a command you can run to unlock it yourself. When you delete the entire workspace, either all of its conversations are deleted or none are.
  - If Git refuses to run or returns an error, the explanation is in Chinese. After you revoke a repository's Git approval in Settings, trying to delete a conversation or workspace shows which conversation is blocking deletion and where you can grant approval again. Nothing is deleted.
  - Three things are not yet implemented. Subagents would let a conversation divide work among branches running in the background. Local files ignored by Git, such as `.env`, are not carried into the worktree. There is no page listing all worktrees.
  - Tested only on Windows. Merge conflicts and invalid worktrees were tested with the real DeepSeek, Claude, Gemini, Grok, and GPT APIs.
- **Attach files of any type.** Any file can be dragged, selected, or pasted into the composer.
  - Text files and images still send their content. For other files, a description accompanies the message with the filename, size, and full local path. The model provider receives the full path, which often includes your Windows account name.
  - Adding text or an image over the limit shows **File too large** (文件过大) immediately and sends only the description. Folders cannot be attached.
- **Send PDFs directly to the model.** For the official Claude, Gemini, and GPT APIs (including GPT through ChatGPT sign-in), StarBench sends PDFs up to 20 MB as their original files. The model reads the text and layout directly. If the provider rejects a PDF or it is too long for the context window, StarBench sends only the description and shows a notice in the conversation.
- **Enter key setting** (按 Enter 键). In Settings → General, choose whether Enter sends the message (the default, with Shift+Enter for a new line) or inserts a new line (send with Ctrl+Enter, ⌘Enter on Mac, or the Send button). Changes apply immediately and update the composer hint. Pressing Enter to confirm unfinished input in an input method does not count.
- **Right-click menus** (GitHub Issue #1, “No menu on right-click”).
  - In the composer or another editable field, the menu offers undo, redo, cut, copy, paste, and select all. Unavailable actions are dimmed. For a misspelled English word, spelling suggestions appear at the top. Select one to replace the word.
  - Elsewhere (replies, code blocks, links, or empty space), **Copy** (复制) is available with a text selection. **Paste into the composer** (粘贴到输入框) pastes the clipboard just like Ctrl+V in the composer, turning images and files into attachments. It is dimmed when Settings or a dialog covers the composer.
  - Sidebar conversations and workspaces keep their own menus. The menus have no items such as Open link or Inspect element. Clicking a link still asks for confirmation before opening it.

### Improved

- When a turn ends in an error, the red error message is saved locally with the conversation and is not sent to the model provider. It remains at the end of the failed turn after switching conversations or restarting StarBench.
- The colored stripe on a yellow warning or red error notification flashes five times and then stays steady. It does not flash when animations are disabled in system settings.
- If the Gemini API rejects a reasoning level, StarBench retries once without it and clears the selected level for that model, as it does with other APIs. In r.13 this applied only to the OpenAI-compatible and Responses APIs.
- Two API key notices are now in Chinese. Keys are neither sent nor saved for public `http://` addresses, and a notice explains when a saved key cannot be decrypted on this computer. In Settings, **Save** (保存) is dimmed and an explanation appears when a public `http://` address has a key.
- If a provider cannot be used because a key or selected model is missing, **Compact now** (立即压缩) gives the same Chinese explanation as sending a message.
- Truncated tool results state the number of omitted characters at the end. Previously a second truncation removed that notice.
- Reworded the introduction in **Settings → About** (设置 → 关于) and at the start of the README.

### Fixed

- **Truncating a character could make every later turn fail** ([known issue B26](KNOWN_ISSUES.en.md#b26-truncation-left-half-a-character-and-every-later-turn-failed)). Oversized content is now truncated between complete characters. Before sending to the provider, StarBench checks the entire request and replaces any unpaired code unit with the Unicode replacement character (U+FFFD). Affected conversations can continue immediately after upgrading.

### Development and releases

- StarBench runs Git only through `src/main/git.ts`. Worktree code is in `src/main/worktrees.ts`, `worktree-tools.ts`, `worktree-ipc.ts`, and `src/shared/worktree.ts`. Right-click menus are in `src/main/context-menu.ts` and truncation in `src/shared/well-formed.ts`.
- Added tests using real Git in temporary repositories for worktree creation, merging, conflicts, undo, invalid worktrees, and deletion, including locks, indeterminate lock status, and failed unlocks. Tests also cover right-click menus, Enter, attachments and PDFs, and truncation. All 615 tests passed on LF and CRLF checkouts.
- Tested only on Windows. Linux and macOS have not been tested.

## 0.1.0-r.13（2026-11-25）

### Security

- **Confirm before opening a web page.** When you click a web link in a reply, including a page listed by web search, StarBench no longer opens the browser directly. It first shows a confirmation dialog with the full URL and highlights the site. **Cancel** (取消) has initial focus. Select **Open** (打开) to open the browser.
  - The model writes the link text, which can differ from the destination. Malicious instructions in a file or web page can also induce the model to include information in a URL. The dialog shows where the request will actually go before the browser sends it.
  - You can choose **Don't ask again** (不再询问) for a site. Future clicks open that site's links directly. An exception records the scheme, hostname, and port if present. `https://github.com` does not include `http://github.com` or `docs.github.com`. Saved sites, up to 200, appear in Settings → General (设置 → 通用), where you can remove them.
  - If a URL contains a name before the actual site (`https://github.com@另一个网站/`), the dialog shows an additional yellow warning. This is a common trick for making one site look like another.
  - Ctrl-clicking and middle-clicking also ask first. **Copy URL** (复制网址) copies the address without opening it.
  - There are two exceptions to the prompt. Google Search suggestion buttons go straight to the search page as Google's terms require. StarBench's own links, such as its repository link in Settings → About (设置 → 关于), also open directly.

### Added

- **Conversation markers.** Markers along the left edge of the conversation correspond to your messages. The visible turn's marker is the longest and brightest. On hover, the marker under the pointer becomes the longest and nearby markers taper away. A card shows the opening of the message and reply. Click to jump to that message.
  - Conversation markers appear from the second turn. They move closer together in long conversations. If there are too many, only the markers around the current position appear.
  - For keyboard navigation, Tab to a mark, use the up and down arrow keys to move, and press Enter to jump.
- **GitHub links.** Links to github.com show a GitHub icon. A commit hash used as link text appears as a small badge.
  - References such as `owner/name#12` become links wherever they appear.
  - In a workspace cloned from GitHub, references in replies also become links without an explicit URL. Recognized forms include “PR #5”, “pull request #5”, “拉取请求 #5”, “Issue #7”, “议题 #7”, and a hash following “提交” or “commit”. The hash must be 7 to 40 characters long and contain both letters and digits. Inline code is recognized too.
  - StarBench reads the origin URL in the folder's `.git/config` without running Git. It extracts only the owner and repository name. Tokens in the URL are not used.
  - StarBench does not check references with GitHub. An incorrect number or hash leads to a missing page.
- **Code blocks.** Code in a reply appears in a small panel with the language name at the top, a **Copy** (复制) button on the right, and syntax highlighting that follows the app theme. Long lines scroll horizontally.
  - The highlighter recognizes more than 30 common languages, plus PowerShell, Dockerfile, and batch files. An unlabeled block is titled **Code** (代码), with no highlighting or language guessing.
- **Run multiple conversations at once.** While one conversation is working, you can open another, start a new one, and send messages. Each continues independently.
  - In the sidebar, a spinning ring beside a conversation name marks work in progress. A raised hand means it needs approval. A blue dot marks a conversation that finished while you were elsewhere and disappears when you open it.
  - Switch back to a running conversation to see everything produced so far. Stop affects only the conversation on screen.
  - A running conversation and its workspace can be renamed, archived, or deleted only after the turn ends.
  - Two conversations can work in the same folder at the same time. StarBench does not prevent them from editing the same file.
- **Sign in to multiple ChatGPT accounts.** Under **Add model** (添加模型), select **Sign in to an OpenAI account** (登录 OpenAI 账户) again. Existing accounts stay signed in.
  - Each account has its own entry in Settings and its own group in the model list, labeled with its name and email address. Additional accounts are named ChatGPT 2, ChatGPT 3, and so on. You can rename them on the **Manage** (管理) page.
  - An account here is one person in one workspace. A personal plan and a Team workspace under the same email count separately. Select the workspace on OpenAI's sign-in page. Signing into the same workspace again updates its existing entry.
  - If OpenAI rejects credentials just issued by the sign-in page (`invalid_grant`), StarBench automatically retries the request once, as OpenAI's documentation directs.
  - Usage-limit and sign-in-expiration notices identify the affected account.
  - Most of this was tested with a local mock sign-in service. An `invalid_grant` occurred while signing into a second workspace with a real account. The automatic retry was added afterward. On 2026-11-25 two real accounts were used simultaneously. A Team workspace and a personal plan under the same email each sent one message, ran concurrently, received a reply under the correct account, and stayed signed in. Independent renewal after token expiration has not yet been observed.
- **Usage page.** The new **Usage** (用量) page in Settings can display your DeepSeek balance. **Query DeepSeek balance** (查询 DeepSeek 余额) is off by default. Only after you turn it on does StarBench use the saved API key to query DeepSeek. You can set a balance threshold for a one-time notification at the upper right when the balance falls below it. Requests sent by StarBench are counted by provider and model for today, this month, and the past 30 days. Counts include title-generation and compaction requests and are retained for 12 months. Other providers have links to their usage dashboards.
- With balance queries enabled, the meters below the composer also show the balance when using DeepSeek. It turns yellow below the threshold and red when DeepSeek stops accepting calls.

### Fixed

- Gemini no longer displays the same search twice when the model searches and calls a tool in the same step. Pages reported in a later reply are merged with the earlier search in the turn. It still appears as one row after reopening the conversation.
- A rejected reasoning level no longer causes an error on every message. Previously, choosing a level for a model such as xAI's `grok-4.20-0309-non-reasoning` caused every request to return 400 until you moved the slider back to Default (默认). StarBench now retries the message once without a level, clears the selected level for that model, and includes the provider's own explanation in the conversation.
  - This applies to OpenAI-compatible and Responses providers (DeepSeek, xAI, OpenAI, local models, and other compatible services). The same handling applies to title requests.
  - Tested with the real xAI API on 2026-11-25. The Responses path has been tested only with local mocks.

### Development and releases

- Added `rehype-highlight`, which brings in `lowlight` and `highlight.js`, for syntax highlighting.
- Added tests for independent conversation progress, including event routing, background completion marks, new conversations before and after receiving IDs, and assigning a sign-in to the right account.
- Added tests for parsing URLs, saved site exceptions, recognizing GitHub numbers and hashes, reading the repository identity from `.git/config`, and positioning and sizing conversation markers.
- Added tests for retrying after a rejected reasoning level across both APIs, streamed and non-streamed replies, a failed retry, no retry when no level was selected, and clearing only the affected model's level.

## 0.1.0-r.12（2026-11-24）

### Security

Fixed 15 entries in the [known issues list](KNOWN_ISSUES.en.md). The IDs in parentheses refer to that list.

- In Workspace edits (工作区内修改), writing under `.git`, `.vscode`, or `.idea` still requires approval, including paths reached through links, short filenames, or hard links. The dialog explains why. (S10)
- Gemini-format requests no longer follow redirects, so they do not forward the API key to another host. (S14)
- Only search suggestions from Google's official endpoint are displayed. The suggestions frame no longer loads any network content. (S15)
- Titles of pages found by web search are cleaned before being written back into the conversation. Line breaks, square brackets, and invisible characters are removed, and length is limited. (S16)
- Permission-mode changes during sending or compaction now take effect and are saved. (S17)
- When a conversation is deleted, the running turn can no longer write it back to disk. (S18)
- Deleting a conversation or signing out treats pending approval prompts as denied and ends the turn. (B19)
- In memory, undo applies only to an entry that still reflects the change in question. Long entries edited by hand are no longer truncated. (B21, B22)
- The packaged app no longer has shortcuts for reloading the page or opening developer tools. (B23)
- The folder trust dialog initially focuses **Cancel** (取消). (B24)
- Global memories written by the model start as **Pending** (待确认) and apply only in the originating workspace. Select **Make global** (设为全局) in the notice or on the Memory page to use one across workspaces. A yellow stripe identifies pending entries, which can also be marked **Keep only in this workspace** (只留在本工作区). An explicit /memory-add or /memory-edit request needs no confirmation. (S11)
- When the model tries to change or delete an entry you wrote or edited on the Memory page, StarBench first shows a confirmation dialog listing the original content and the proposed change. An explicit /memory-edit or /memory-del request needs no prompt. (S12)
- Memory checks recognize more keys before writing, including long strings preceded by words such as key, token, or 密钥, Tencent Cloud, Alibaba Cloud, Volcengine, Baidu Qianfan, Zhipu, Stripe, Google OAuth, and Groq formats, connection URLs with passwords, and keys written in several pieces. On the Memory page, a red box marks text in saved entries that looks like a key. (S13)
- Images in messages are saved separately when sent and written only once. Saving each step no longer rewrites the entire conversation. Images in existing conversations are moved out the next time you continue them. (B20)
- Hardening. The main process starts a new conversation only in an existing, trusted folder specified by an absolute path. It accepts only three responses to an approval prompt — Allow (允许), Don't ask again in this conversation, and Deny (拒绝). Names such as `__proto__` returned by a provider no longer fail the turn or leave the window blank.

### Added

- **Check for updates (Beta).** Next to the version in Settings → About, select **Check for updates** (检查更新) to ask GitHub for a newer published release. The line below shows the result. For a new release it shows the version, publication date, and a link to the download page in your browser. The app does not download or install the update itself.
  - The feature is marked Beta. It is still being tried and may not work in beta versions. Until GitHub had a published release, the result was always “No published releases yet” (还没有已发布的版本).
  - While a newer release is available, a cloud-and-arrow button appears beside Settings at the bottom of the sidebar, or above Settings when the sidebar is collapsed. It opens Settings → About directly and disappears after you install the new version.
  - **Automatic update checks** (自动检查更新) is at the bottom of About and off by default. If enabled, it checks at startup, at most once per day, and shows a notification at the upper right once per new version. Failures during automatic checks appear only on the About page.
  - Each update check sends only one request, asking `https://api.github.com/repos/Longying-2403/StarBench/releases` for the list of published releases. It sends no API keys, sign-in details, or anything about you. GitHub sees this computer's network address and that StarBench sent the request. The request does not follow redirects and is abandoned after 10 seconds without a reply or if the response exceeds 1 MB.
  - The checker recognizes only releases with tags of the form `v0.1.0-r.N` and `v0.2.0`. Prereleases count, and drafts are not visible. For the same version number, a final release without a revision suffix is newer than any numbered revision. StarBench builds the download-page URL from the tag itself. It does not use a URL from the response or display the release-note body.
  - Clicking Check for updates again within one minute sends no new request. GitHub allows 60 unauthenticated requests per network address per hour. If the limit is reached, StarBench suggests trying again in an hour.
  - The time and result of the last check are saved in `updates.json` in the app data directory.
- **Plain chat (no tools)** (纯对话（不带工具）). A new Debug Panel switch sends only the conversation text, to show how a model responds without additions.
  - The request omits built-in, plugin, and MCP tools, the provider's web search, and prompt-based tool definitions. The only system prompt is the one you wrote under **Prompt** (提示词) for the provider, or none if you wrote nothing. The built-in prompt, workspace path, date, Skill list, and memory are omitted. No memory is read or written for that turn.
  - Attached files, manually selected Skills, reasoning level, and sampling parameters from the Debug Panel are sent as usual.
  - Earlier tool calls are represented as text. A line in the model's reply names the call. A following user-role message identifies each result as historical tool output, limits it to 2,000 characters, and prefixes each line with `| `. Reasoning is omitted. The saved conversation stays unchanged, and turning plain chat off restores the full tool record for subsequent requests.
  - Memory commands such as `/memory` need tools. A message containing one cannot be sent while plain chat is active. StarBench tells you to turn plain chat off.
  - If the model still returns a tool call, StarBench displays a notice and neither runs nor saves the call.
  - Messages sent this way have a **Plain chat** (纯对话) label underneath. When the switch applies to the current model, the same label appears next to **Debug** (调试).
  - By default it applies only to services on your computer or LAN. Turning off **Local models only** (只用于本地模型) applies it to all providers and API formats. That setting and **Restore defaults** (恢复默认) now appear under **Scope** (适用范围) at the top because they affect the whole panel.

### Improved

- **Version notation is now `0.1.0-r.N`.** A dot separates the r and the number, for example 0.1.0-r.12. Settings → About, the README, this changelog, subsequent tags (`v0.1.0-r.12`), and installer filenames (`StarBench-0.1.0-r.12-win-x64-setup.exe`) use this form. Existing commit titles remain as written.

### Development and releases

- Plain chat is implemented in `src/main/plain.ts` (turning earlier tool calls into text) and `src/main/agent.ts` (`TurnOptions.plain` omits tools and skips calls in replies). The plugin API adds `ctx.sampling.plain(source)`, which can remove tools but cannot add to a request. See the “纯对话” (Plain chat) section of `docs/plugins.md` and `types/starbench-plugin.d.ts`. Without a system prompt, Chat Completions omits the empty system message, and Anthropic and Responses omit `system` and `instructions`. During compaction, plain chat uses the size of each message actually sent (`plainWeight`). In `compact()`, estimated savings from clearing a tool result now use weights supplied by the caller. Added `test/plain.test.ts`.
- Update checks use `src/main/update-check.ts` for requests and stored results and `src/shared/update.ts` for parsing tags and comparing versions. The UI is in `src/renderer/src/UpdateCheck.tsx` and the sidebar button in `Sidebar.tsx`. A `focus` prop opens a specific Settings tab directly. Version formatting is centralized in `buildLabel` in `src/shared/about.ts`. Added `test/update.test.ts` to test redirects, rate limiting, oversized responses, timeouts, and non-list responses with a local mock service, as well as tags, version comparisons, and data kept between checks. Unpackaged builds accept the environment variable `STARBENCH_UPDATE_TEST_SERVER` for a test endpoint. Packaged builds ignore it.
- GitHub now offers two issue forms. Bug report requires the version, installation method, operating system, and provider, and reminds reporters to remove API keys. Feature request covers suggestions. Security vulnerabilities should be reported privately instead of in a public issue.
- Added KNOWN_ISSUES.md to record known security issues and bugs, including fixed ones. The security notes in the README now link to it.
- Added `src/main/app-menu.ts`, providing a packaged-app menu without Electron's default reload and developer tools shortcuts. Added `test/runs-on-its-own.test.ts` for writes under .git, .vscode, and .idea, including links, short filenames, and hard links, and for passing the decision from memory to the tool. Added `test/search-note.test.ts` for cleaning search notes written into a conversation. `test/gemini.test.ts` tests that redirects are not followed. Tests that retain search suggestions now direct Google's official address to a local mock. `test/memory.test.ts` covers undo order and long entries edited by hand. The old truncation test now expects the full entry to be read.
- Added `src/main/session-files.ts` to save conversation images separately, write only references when saving, and load the images on read. Added `test/session-files.test.ts` and `test/memory-guard.test.ts` (pending global memories, approval for changing your own entries, new key formats, and split writes). `json-file.ts` gained `writeJsonText`.

## 0.1.0-r.11（2026-11-24）

### Added

- **Appearance themes.** Settings gains an **Appearance** (外观) tab where you can select System (跟随系统), Light (浅色), or Dark (深色). The choice applies immediately and is saved. Without a selection the app follows the system as before. Plugin panels, Google Search suggestions, and the ChatGPT sign-in button follow the app theme.
- **Model-generated conversation titles.** A new conversation starts with the opening of your first message as its title. After the first completed reply, StarBench sends a small separate request to the current model for a short topic title. For example, “Find the Windows-MCP plugin on GitHub” becomes “Windows-MCP overview.”
  - This happens once per conversation, however many turns follow. A name you set yourself in the meantime is preserved. If the first turn stops or fails without leaving a reply, StarBench waits for the first available reply before naming it.
  - The request includes only the first message (up to 1500 characters, with attachment filenames only) and the start of the reply (up to 800 characters). It uses no tools, web search, or Fast Mode. Reasoning is set to the provider's lowest level, or remains unspecified for models such as local models with no selected level. The request is excluded from the conversation's turn and usage counts, but the provider bills it as usual. It appears in the request log while Debug Panel is enabled.
  - If the model returns an empty title, one longer than 40 characters, or fails to finish within 45 seconds, the original title stays without a notice.
  - You can disable **Automatically title conversations** (自动给对话起标题) in Settings → General (设置 → 通用).
- **Conversation timestamps.** Each of your messages shows the time sent at the lower right. The last reply in each turn shows when the model finished at the lower left.
  - Times appear as just now, N minutes ago, today or yesterday at HH:mm, or N days ago. After a month the date is shown, for example October 15, with the year if different from the current one. Hover to see the full date and time.
  - Even if the model calls tools several times, the completion time appears only once at the end. It stays hidden during generation. If an error or a compaction divider follows the reply, the timestamp is below the reply.
  - Timestamps are saved with the conversation and are not sent to the provider. Older messages have no stored timestamp and display none.
- **Update times in the sidebar.** The line below a conversation's name shows when it last changed, using the same formats. To reduce list height, turn off **Show conversation update times in the sidebar** (侧栏里显示每个对话的更新时间) in Settings → Appearance (设置 → 外观).
- **Memory.** Models can remember things about you and your projects across conversations. This built-in feature is on by default. Select **Memory** (记忆) below **Plugins** (插件) in the sidebar to view, add, edit, or delete entries in the main view. See the [memory guide](docs/memory.en.md).
  - Global entries apply across all workspaces. Workspace entries apply only to conversations in their workspace. Each is a Markdown file under `memory/` in the app data directory. StarBench does not read or write memories in the workspace folder.
  - The model has `remember` to add or update an entry, `forget` to delete it, and `recall` to read details or search entries that did not fit in the list. These tools require no approval in any of the four permission modes. After a write, edit, or deletion a notice above the composer resembles an approval dialog. Select **View** (查看) or **Undo** (撤销), or **Restore** (恢复) after a deletion. It closes after eight seconds. A blue line shows the time left. The countdown pauses while you hover or the window is in the background. Changes in the same turn share one notice.
  - If the content to be written appears to contain a key, token, private key, password, national ID number, credit card number, phone number, or email address, StarBench first asks “This memory may contain sensitive information. Write it?” (这条记忆里可能有敏感资料，要写入吗？). A red box marks the detected text. The primary action is **Don't write** (不写入).
  - The system prompt ends with the memory list, one entry per line, after the Skill list. Each conversation takes a snapshot on its first turn and reuses it throughout, keeping the prompt prefix stable for provider caches. Entries the model writes appear in the list from the next conversation. Your changes on the Memory page and any deletion take effect on each conversation's next turn.
  - The default list limit is 3,000 tokens, about 115 typical entries by the app's estimate. On the Memory page you can set it to 500–10,000. Models with less than 40K context use only 5% of context, and local services with an unknown length use 1,000 tokens. If entries do not fit, the least recently changed are set aside first and can still be found with `recall`. Select the new Memory category in the context meter to open the Memory page.
  - At the bottom of the Memory page, choose **Read/write** (读写), **Read only** (只读), or **Off** (不用) for each provider. Entries written in local-model conversations default to **Local only** (仅本地) and are sent only to local models.
  - Tests on 2026-11-24 used DeepSeek (deepseek-flash), Claude (claude-haiku-5-5), xAI (grok-4.7, Responses), and Gemini (gemini-3.5-flash-lite, Gemini API). All called `remember` on their own when the user asked them to remember something and chose the right type and scope. New conversations received the entries in their lists and used them to answer. After a new entry in the same conversation, later requests kept the system prompt identical and DeepSeek's cache reads continued to increase (2,176 → 4,992 tokens). When asked to remember a fake API key, DeepSeek refused in accordance with the memory instructions.
- **Commands.** Set `user-only: true` in a Skill's metadata (Claude Code's `disable-model-invocation: true` also works) to make a command only the user can select. It is excluded from the model's Skill list and the model cannot read it. The + menu gains **Commands** (指令), typing `/` shows Commands and Skills groups, and Settings → Skills (设置 → Skills) marks the entry as a command. Memory provides `memory` (view), `memory-add` (remember), `memory-edit` (edit), and `memory-del` (delete). They disappear when memory is off.

### Improved

- **Settings now opens in the main view.** Like Plugins, it occupies the main view. Tabs on the left (Models, Skills, MCP, General, Appearance, About) show their content on the right. Click Settings in the sidebar to open it. Click again or select **Back to conversation** (返回对话) to return with the conversation intact. It opens automatically when there is no usable provider. Model approval prompts still appear at the bottom while Settings is open.
- **Adding model providers.** **Add model** (添加模型) in the upper right of Settings → Models (设置 → 模型) opens a menu listing five API-key providers (DeepSeek, OpenAI, Anthropic, xAI, and Gemini), OpenAI account sign-in, local models, and other services. Select one to open its form. The former “Add…” row below the list has been removed.
  - Existing providers are marked **Already added** (已添加). You can add another, for example for a second key. It automatically gets a name such as “DeepSeek 2.”
  - An OpenAI account already signed in is marked **Signed in** (已登录) and opens its management page. Otherwise the sign-in page opens. Only one sign-in is active at a time.
  - The add and edit forms now have a title such as “Add OpenAI” or “Edit DeepSeek” and a back button.
- **System title bar removed on Windows.** The old bar with the icon and name is gone. Minimize, maximize, and close remain at the upper right and follow the theme. The sidebar now shows the StarBench icon and name at the upper left. Drag the empty top strip or the icon and name to move the window, or double-click to maximize. Notifications sit a little lower so the window buttons do not obscure them. macOS and Linux retain their system title bars.
- **Collapsible sidebar.** Use the button at the right of the top sidebar row or press `Ctrl+B`. The collapsed strip shows the StarBench icon, Expand (展开侧边栏), and New conversation (新对话), with Settings (设置) at the bottom. Buttons have hover hints.
  - The collapsed state persists across restarts. Expanding restores the sidebar width, search text, and list scroll position.
  - With the sidebar collapsed, `Ctrl+K` expands it and focuses the search box.
- **Home title.** `>StarBench_` appears as a monospace terminal prompt with a blinking underscore. The star from the app icon appears at the upper right, followed by the Beta mark. The composer sits a little farther below the title.
- **Working animation.** A slash rotates one frame at a time and an underscore blinks before “Working…” (工作中…) and “Compacting context…” (正在压缩上下文…). The animation and the home title's cursor stay still when system animations are disabled.
- **Bar above the composer.** Choose the workspace folder on the left before starting a conversation. Once started, the bar shows the conversation's folder. Hover to see the full path. The right end holds **Prompt** (提示词) and plugin buttons such as **Debug** (调试), previously below the composer on the left. Only the usage meters remain below. The description of `composer.actions` in the plugin docs has been updated.
- The + and Send buttons are now rounded squares.
- **App-styled tooltips.** Button and icon hints use a consistent dark box and also appear on keyboard focus. A hint stays hidden while its menu is open, and untruncated text is not repeated.
- A yellow raised hand replaces the spinning ring beside a conversation when a tool call is awaiting approval.
- On model cards, the web search globe moved to the upper right and the lightning bolt to the upper left, leaving the model name visible. The Restore preset button was removed. Models without a preset, such as local models, now have **Default** (默认) at the far left of the slider, meaning no reasoning level is sent.
- **Two groups on the Plugins page.** Plugins appear at the top, with the full-permissions notice applying to that group only. **Built-in features** (内置功能) below currently contains Memory, with a switch and an **Open** (打开) action. The Debug Panel badge changed from Built-in to **Built-in plugin** (内置插件), and Memory is labeled Built-in feature.
- The README opens with a contents list. Sections from “Model providers” through “Signing in with a ChatGPT plan” are grouped under “User guide.” The behavior notes and development commands that followed ChatGPT sign-in became “Other behavior” and “Development.”

### Development and releases

- Interface tooltips now use the `data-tip` attribute and are displayed by `src/renderer/src/Tips.tsx`. New buttons no longer use `title` for hints.
- Themes switch through Electron's `nativeTheme.themeSource`, so page styles using `prefers-color-scheme` need no changes. Added theme-setting tests and `test/theme.test.ts`, which compares the two Appearance previews and the window's pre-render background color with the stylesheet.
- Windows uses `titleBarStyle: 'hidden'` with `titleBarOverlay` (`src/main/window-look.ts`). The page reserves a strip for the system buttons using `env(titlebar-area-height)`. The strip and top of the sidebar are draggable, except for clickable buttons. Tests check the window-button colors against the stylesheet.
- Added `test/app-icon.test.ts` to compare the sidebar icon's shape and colors with `build/icon.svg`. The shortcut table now includes `Mod+B`. A test checks that no two shortcuts use the same key combination.
- Added `test/provider-choices.test.ts` for identifying existing providers in Add model by endpoint hostname regardless of name, generating names and IDs for additional entries, and limiting OpenAI account sign-in to one.
- `src/main/title.ts` contains the title prompt, content sent to the model, and response cleanup. `askAside` in `agent.ts` sends the request without tools or an entry in the conversation. Writing the title back handles conversations running their next turn in memory, being opened, or idle on disk. `store.ts` queues reads and writes to the same conversation file so a title and a later turn cannot overwrite one another. Added `test/title.test.ts`.
- Saved messages gained an optional `at` timestamp for the sending time of a user message or completion time of a reply. Requests for all four API formats are built field by field and exclude it. Relative time formatting is in `src/shared/when.ts`. Added `test/when.test.ts`, `test/items.test.ts` (timestamp placement and exclusion from requests), and the `test/kept-reply.ts` test helper.
- Memory lives in `src/main/memory.ts` (entry files, conversation snapshots, per-turn tools, and the UI interface) and `src/shared/memory.ts` (file formats, snapshot rules, list construction and limits, and sensitive-data detection). The page uses `src/renderer/src/MemoryPage.tsx`, `MemoryNotice.tsx`, and `MemoryPage.css`. It calls `window.memory` via `memory-api.ts`, independently of `window.harness`. The four commands are in the top-level `memory-commands/` folder, packaged like `skills/` in the installation directory via extraResources in electron-builder.yml.
- `TurnOptions` gained `memory`, appended to the system prompt and omitted from title-generation `askAside`. Tools gained optional `mustAsk`. When true it requires approval regardless of the permission mode and ignores “Don't ask again in this conversation” (本次会话不再询问). View only (仅可查看) denials still apply. Context breakdowns gained a `memory` category.
- Added `test/memory.test.ts` with 27 cases for memory files (including CRLF and manually edited files), snapshots, list lengths and truncation, sensitive-data detection and false positives, the three provider permissions, undo, `mustAsk` respecting View only, commands excluded from the model's list, and the `memory-commands/` format.
- Added `docs/memory.md` and a Commands section in `docs/skills.md`. `docs/plugins.md` and its copy in `skills/create-plugin/reference/` now use the Built-in plugin label.

## 0.1.0-r.10（2026-11-24）

### Added

- **Web search.** A globe button next to the lightning bolt on each model card turns search on for that model. The setting is saved separately for each model and is off by default. When enabled, the model searches and reads pages using its provider's own search. OpenAI (API key or ChatGPT sign-in) and xAI use the Responses format, Anthropic uses its own API, DeepSeek uses Chat Completions, and Gemini is covered under “Google Search” below. Each search appears in the conversation as a Search web (搜索网页) or Read web page (读取网页) row. Expand it to see the pages found. Hover over the button for each provider's pricing. Tests with DeepSeek, xAI, Claude and GPT through ChatGPT sign-in all returned search results with URLs.
  - Search records go back to the same provider with the reply for use on the next turn. In testing, xAI searched again when the record was left out. When you turn search off, a note replaces each earlier search-enabled reply in place and identifies the pages previously searched for and read. The model does not deny having searched and does not write citation markers into its answer as text.
  - For DeepSeek, StarBench's built-in prompt explicitly says the provider supplies search and the model has internet access. When it said only that the model could use the provider's tools to search, deepseek-flash said it had no web tools in 9 of 24 attempts at questions such as “What is the latest version of Electron?” With the explicit wording, it searched in all 16 attempts. At a low reasoning level the result still varies on DeepSeek's side (two hours later the same prompt produced one search in eight attempts). Results at a high reasoning level were consistent.
  - DeepSeek reserves `search`, `open`, `find` and `image_search` when its search is on, so StarBench sends its file search tool as `search_files`. DeepSeek rejects requests that combine its search and the app's tools with reasoning off (400). Setting the reasoning level to Off (关闭) disables the globe button and pauses search. Search works again when you turn reasoning back on.
  - With ChatGPT sign-in, StarBench also requests the list of pages found. The search record now shows those pages as well as the queries.
- **Native Gemini API.** The new Gemini (Gemini API) format uses Google's own format (`generateContent`), and the Gemini preset now uses it. The model list comes from the service and shows only models that support chat, with their names and context lengths. Reasoning levels depend on the model. Gemini 4 Neon and Hydrogen go up to xHigh, several Flash models offer Minimal, and Gemini 2.5 takes a reasoning token count. StarBench can display Gemini's reasoning summaries. Gemini entries previously added through the OpenAI-compatible interface still work. You can also switch the API format to Gemini API in settings and keep the same address.
  - Thought signatures. Replies from Gemini 3 and later are saved and sent back part by part in their original form. Signed parts are kept separate. When sending back a tool call written by another model, StarBench includes the substitute value specified in Google's documentation, so you can switch to Gemini partway through a conversation and continue.
  - If Google is busy (503) or the connection drops, StarBench automatically retries up to twice, provided nothing has been displayed yet. For a 429 that specifies a wait of 10 seconds or less, StarBench waits that long before retrying.
- **Google Search** (Gemini 3 and later). Turn on the globe button and Gemini can search and read pages with Google Search in the same turn as tools such as file reading and writing. The conversation shows Search web (搜索网页) and Read web page (读取网页) rows listing the pages found. Google redirect links that were read are displayed with the titles from the search results. If no page could be read, only the reason for failure is shown. The button gives the price. The first 5,000 searches per month are free, then searches cost $14 per thousand, plus tokens. A paid-tier API key is required. With search enabled on a free-tier key, Google returns 429 “You exceeded your current quota”, which looks as if the quota has run out. The error now explains that the free tier cannot use Google Search and asks you to turn search off and send again. Gemini 2.5 cannot use search and tools together, so its button is disabled.
- **Google Search suggestions.** As required by Google's terms, each search displays the row of suggestion buttons exactly as supplied by Google, in the system's light or dark appearance. Clicking a button opens the corresponding Google search in your browser. The HTML is in a separate frame where it cannot run scripts or access the app. Suggestions are saved with the conversation and displayed again when you reopen it.
- **Permission modes.** The button at the bottom left of the composer controls what the model may do without asking. Each conversation saves its own setting. The four modes are View only (仅可查看), Ask every time (每次询问, the default), Workspace edits (工作区内修改) and Full access (完全权限). You can change modes during a turn. The new mode applies from the next tool call, and an open confirmation still waits for your answer. The button is red in Full access.
- **Trusted folders.** Before the first conversation in a folder, StarBench asks whether you trust it. Trusting it means that the model can read that folder without asking and that its contents will be sent to the model provider. Edits and commands still follow the permission mode. Folders used before upgrading are treated as trusted. If you remove a workspace in the sidebar and choose it again, StarBench asks again.
- **Attaching files to messages.** Click the “+” at the bottom left of the composer, drag files onto the composer, or paste to add images and text files, up to 10 per message. Images are sent to the model as images, with oversized images scaled down first. Text file contents go before your own text. If the model does not accept images, StarBench retries with just the filename and displays a notice in the conversation. The live DeepSeek, Claude and xAI APIs were each tested once, and all three could see the image.
- **Workspace menu.** The “⋯” menu on a workspace row in the sidebar (also available by right-clicking) lets you change its display name, archive all of its conversations, or delete it together with the listed conversations. Changing the name affects only the name in the app. The folder and its files stay as they are.
- A spinning ring appears to the left of the name of a running conversation. An archived conversation shows the workspace it belongs to below it.

### Improved

- The composer has been rearranged. The “+” (attachments and Skills) and the permission button are at the bottom left. Prompt (提示词) and plugin buttons such as Debug (调试) are now on the left below the composer, each with an icon. The statistics stay in the middle. The Skill list opens beside the “+” menu, and you can still type `/` to select a Skill.
- A tool call you deny appears as a yellow-bordered card with a warning icon and Access denied (存取被拒) on the right. Calls blocked by View only (仅可查看) or interrupted when you press Stop look the same. Failures and timeouts still appear in red.
- The New conversation (新对话) button now uses a quill icon. Deleting a workspace takes two clicks, and the entire row turns red on the second.
- When the sidebar reads the conversation list, it rereads only the conversation files that have changed. Conversations with images have larger files, and this keeps the list responsive.
- Context usage includes attachments, estimating about 1,500 tokens per image. If compaction merges the summary into the following message, that message's images still go with it. Debug Panel records do not retain image data.
- When a conversation is compacted, the record given to the model for its summary includes its own web searches, the pages found and the pages it read. Previously this information survived only in the reply text, so searches that the reply did not mention were lost after compaction.
- The README has a new “Using Gemini” section. “Model providers”, “Web search”, “Context compaction”, “Usage and context” and “Attaching files to a message” now describe the test results and Google's display requirements for search suggestions.

### Fixed

- Claude's official API. When earlier context changes (for example, if you turn off search or edit the prompt), the old reasoning content is dropped and the answer continues. The API no longer returns a 400 saying the reasoning content belongs to another conversation.

### Development and releases

- Added `test/web-search.test.ts`, covering each provider's search request format, parsing and displaying search records, what is sent back after search is turned off, DeepSeek's reserved names and reasoning rules, and requesting the page list with ChatGPT sign-in.
- Added `test/gemini.test.ts` with a mock Gemini service to test stream parsing, thought signatures, tool call round trips, search and page reading, errors and retries, the model list, and context compaction (manual compaction, compacting and resending after the service reports the conversation is too long, and mid-turn compaction).
- Gemini tests against the live API on 2026-11-24 (figures are in the README under “Using Gemini”).
  - Gemini 3.5 Flash-Lite — tool calls, Google Search, continuing after turning search off, switching from DeepSeek and continuing the conversation, manual compaction, and automatic compaction at the start of a turn and in the middle of one.
  - Gemini 4 Hydrogen — xHigh reasoning with search and a reasoning summary.

  Gemini 3.8 Flash kept reporting high demand that evening and could not be tested. Google's real “conversation too long” error has also not been observed, and that case has been tested only with a mock service.
- Added 25 tests for permission modes, attachments and trusted folders. The sidebar tests in `test/folders.test.ts` and `test/settings-model.test.ts` now cover renaming and deleting a workspace.
- For plugin authors, the API formats in the type definitions now include `'gemini'`. Plugins that observe requests and responses see a note in place of image data (`[N characters of picture data, left out of this record]`).

## 0.1.0-r.9（2026-11-23）

### Security

Fixed nine security issues in 0.1.0-r.8 and earlier (1 High, 2 Medium and 6 Low). The README's [Security notes](README.en.md#security-notes) describe each issue and the workarounds for older versions.

- Commands now launch the system PowerShell by its full path, and `taskkill` and `chcp` are started the same way. A `powershell.exe` of the same name in the working folder is no longer run. StarBench looks up the command for starting an MCP server in PATH first.
- File tools, files and images linked from replies, and files bundled with a Skill all resolve links to their real locations first. Anything outside the working folder or pointing to a location that no longer exists is rejected.
- The confirmation shows the working folder, marks invisible characters in commands (such as controls that reverse text direction) with red boxes, and explains which type of tool the “Don't ask again in this conversation” (本次会话不再询问) option allows.
- The packaged app's window cannot navigate to other pages. Writing to the clipboard is the only permission granted to a page.
- A saved API key is sent only to its original host. Keys and request headers for remote MCP servers are sent only over `https://`, or over `http://` to a local or LAN IP address.
- MCP configuration now uses the system's credential encryption for environment variable values and request header values. Existing plaintext values are encrypted automatically the first time the app starts after upgrading.
- Web pages, SVG files, Office documents and RTF files are now revealed in their folder instead of being opened directly. Hovering over a link in a reply displays the full URL.
- The packaged app enables Electron security switches (fuses). It cannot run as Node.js, `NODE_OPTIONS` and `--inspect` have no effect, and `app.asar` is verified at startup.
- Updated minimatch in the packaging tools to 11.0.9. `npm audit` reported no issues.

### Added

- The app comes with two Skills, `create-skill` for writing Skills and `create-plugin` for writing StarBench plugins. A Skill of the same name from you or one of your plugins takes precedence.
- Settings → About (设置 → 关于) shows the revision beside the version (0.1.0-r.9).
- The ChatGPT sign-in button now has the ChatGPT icon, using the original asset OpenAI supplies for this type of button.
- The token usage card lists OpenAI cache writes and Claude reasoning separately. When it can distinguish the reasoning carried back with a reply, the context card gives it its own line.

### Improved

- Reasoning levels use the providers' own names, Low, Medium, High, xHigh and Max. For OpenAI, the level its products call Extra High is shown as Extra High.
- Models StarBench recognizes no longer have an Unselected (未选择) state. The control starts at the model's preset level and the app sends that level explicitly to the provider. Presets are the defaults documented by each provider. GPT-6 models without a documented default use Medium. For local models and models it does not recognize, the app continues to omit this parameter.
- Search now runs on a background thread and stops if it has not finished in 30 seconds. A slow regular expression written by the model can no longer freeze the app.
- Several parts of the README are shorter and all test data is retained. The model providers table uses ✓ △ ✗ to show test coverage. The security notes are now a table with severity levels.

### Development and releases

- The release workflow uses the part after the version in a tag as the revision in filenames. For example, `v0.1.0-r.9` produces `StarBench-0.1.0-r.9-win-x64-setup.exe`. You can also enter a revision when running the workflow manually.
- Each build produces `SHA256SUMS.txt` and a build provenance attestation. You can verify it with `gh attestation verify <文件> --repo Longying-2403/StarBench`.
- Actions in both workflows are pinned to commits, with their corresponding versions in comments.

## 0.1.0-r.8（2026-11-23）

### Added

- **Plugin UI.** Plugins can add buttons to the row below the composer and panels beside the conversation, and communicate with their background component through channels (see `docs/plugin-ui.md`, `types/starbench-plugin.d.ts` and the example `examples/plugins/hello-panel`). Plugins are now managed on a page in the main window. They can also add sampling parameters to requests and observe each request and response.
- **Debug Panel.** This built-in plugin adjusts temperature, Top-p, maximum output length, random seed, stop words and arbitrary request fields, and records usage and speed for each request. By default, it applies only to local models.
- **Usage and context.** The row below the composer shows turns, steps, elapsed time and speed, token usage and caching, and a breakdown of context by category. The figures come from the provider's own reports and are saved with the conversation. The context length comes from a value you enter, the provider's report or a built-in table of common models.
- **Context compaction.** As context approaches capacity, StarBench first trims tool results to fit, then clears older tool results. If it still needs space, it asks the model to summarize the earlier conversation. Records on screen and on disk stay complete. Compaction can be triggered by usage percentage, a token limit or manually. If the provider reports that the conversation is too long, StarBench compacts and resends once.
- **System prompts.** You can write a prompt for each model provider and append it to the built-in prompt or replace it. The built-in prompt names the model and asks it to reason in the language of your question.
- Images and files linked from replies inside the working folder can be displayed and opened. Remote images load only when clicked.
- The sidebar search box finds conversations by title and content (`Ctrl+K`).
- Notifications appear in the upper right of the window. Settings has an About (关于) page, and the app has its own icon.

### Improved

- **xAI.** Each conversation sends fixed identifiers (`x-grok-conv-id` and `prompt_cache_key`) to help its requests reach a server that has read it and improve the chance of a cache hit.
- **Local models.** If the server rejects tool definitions, StarBench describes the tools in plain text and recognizes calls that the model writes in its reply. It can also separate reasoning that lacks an opening tag from the answer.
- OpenAI was tested with both an API key and a ChatGPT plan. The README gives the observed counts and caching behavior.

### Development and releases

- GitHub Actions runs type checks, tests and builds on Windows with Node 22.18.0 and 26 for every push and PR.
- Pushing a tag that starts with `v` makes GitHub build the installer and zip and attach them to a draft Release. A manual run only builds them and leaves the files on the workflow run page.

## 2026-11-22

### Added

- **Multiple model providers.** DeepSeek, OpenAI, Anthropic, xAI and any OpenAI-compatible service can be configured side by side, each with its own key. They use three API formats, Chat Completions, Responses and Anthropic Messages. Choose models from the provider's list. You can switch models or providers partway through a conversation.
- **Sign in with a ChatGPT plan.** Sign in through OpenAI's Sign in with ChatGPT flow to use your plan's allowance for OpenAI models without an API key. Sign-in credentials are stored encrypted, just like keys.
- **Fast Mode.** The lightning button to the left of the slider is saved per model. For OpenAI, StarBench sends `service_tier: "priority"`. For Claude, it sends `speed: "fast"`. If the provider rejects it, StarBench automatically resends at normal speed and explains what happened in the conversation.
- **Provider-specific reasoning levels.** OpenAI and Anthropic have five levels, xAI goes up to xHigh, and DeepSeek offers Off (关闭), Low, High and Max.
- **Local models.** Connect to Ollama, LM Studio, llama.cpp, vLLM, LLaMA-Factory and other servers on your computer. Local and LAN addresses need no key. Settings includes common addresses under Local models (本地模型). Reasoning is displayed separately regardless of the field or `<think>` tag that carries it. LLaMA-Factory cannot stream with tools, so StarBench retrieves the whole answer at once and follows its strict alternating question-and-answer format.
- **Interface.** Drag to resize the sidebar, choose an icon for a conversation, and open pop-up menus that stay within the window. The reasoning level slider has animated feedback and notifications are more prominent.

### Improved

- Tool arguments are checked against their definitions before execution. Replies refused or truncated by the provider do not execute any tools. When a supported Claude model is refused by the safety policy, the provider switches to another model to answer.
- Errors returned in a provider's own format (such as `{"detail": ...}` from FastAPI) display the original wording. If a local server is not running, StarBench tells you it cannot connect.

### Fixed

- The system prompt now uses the local date. Previously it used the Greenwich date and was a day behind each morning in time zones farther east.

### Documentation

- The README lists the services tested against live APIs (xAI's grok-4.7 and Anthropic's Claude Opus 5.5 and Haiku 5.5), and how to allow access in a ChatGPT Business workspace.

## 2026-11-21

### Added

- The first version of the project, a coding assistant shell built with Electron. Choose a working folder and chat with the model to have it read and write files, search code and run commands. The project was renamed from Open Harness to StarBench.
- **Plugins.** A plugin is a folder in the data directory that adds tools for the model. Plugins are disabled by default and can be enabled in settings without restarting.
- **Skills.** A `SKILL.md` in the same format as Anthropic Agent Skills. The model sees each Skill's name and description and reads the body when needed. You can also select a Skill for a message with `/` or the button.
- **MCP client.** Reads `mcp.json` and connects to MCP servers over stdio or HTTP. It asks you before every call to one of their tools.
- **Packaging.** `npm run dist` builds the Windows installer and zip. Only one instance can use a given data directory. Starting a second instance brings the existing window to the front.
- **Reasoning level.** Adjust it in the composer. The model name and supported levels are read from the provider's model list.
- **Composer and sidebar.** In a new conversation the composer is centered in the window. After the first message it moves to the bottom, growing with the text up to eight lines. Choose a working folder from the ones you have used, or add another. Conversations are grouped by working folder and can be renamed, archived or deleted.

### Fixed

- Non-ASCII text such as Chinese characters in Windows command output is no longer garbled.
- Saving a conversation while reading the conversation list could fail on Windows and lose the last reply. Reads and writes to the same file are now queued.
- Pressing Stop while a confirmation is open now records the pending call as Cancelled (已取消). Previously it was recorded as Denied (已拒绝).
- API keys are now stored using Electron's asynchronous encryption API. Existing keys can still be decrypted.
