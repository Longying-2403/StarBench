[简体中文](KNOWN_ISSUES.md) · **English**

# Known issues

Known security issues and bugs in StarBench are recorded here, including fixed issues. Last updated on 2026-11-27 for 0.1.0-r.14.

- To tell the author about a newly discovered security issue, use [private vulnerability reporting](https://github.com/Longying-2403/StarBench/security/advisories/new). Only the author can see the report. Please do not open a public issue.
- For an ordinary bug, [open an issue](https://github.com/Longying-2403/StarBench/issues/new/choose).

## Overview

| ID | Severity | Category | Found in | Issue | Resolved |
|:---:|:---:|:---:|:---:|---|:---:|
| S1 | **High** | Security | 0.1.0-r.8 | [A same-named program in the workspace could run in place of system PowerShell](#s1-a-same-named-program-in-the-workspace-could-run-in-place-of-system-powershell) | ✓ 0.1.0-r.9 |
| S2 | **Medium** | Security | 0.1.0-r.8 | [Links could cross the workspace boundary](#s2-links-could-cross-the-workspace-boundary) | ✓ 0.1.0-r.9 |
| S3 | **Medium** | Security | 0.1.0-r.8 | [Invisible characters could misrepresent a command in the approval dialog](#s3-invisible-characters-could-misrepresent-a-command-in-the-approval-dialog) | ✓ 0.1.0-r.9 |
| S4 | Low | Security | 0.1.0-r.8 | [The packaged app did not block navigation to other pages](#s4-the-packaged-app-did-not-block-navigation-to-other-pages) | ✓ 0.1.0-r.9 |
| S5 | Low | Security | 0.1.0-r.8 | [Changing a provider address sent the saved API key to the new address](#s5-changing-a-provider-address-sent-the-saved-api-key-to-the-new-address) | ✓ 0.1.0-r.9 |
| S6 | Low | Security | 0.1.0-r.8 | [File links opened web pages, SVGs, Office documents, and RTF files directly](#s6-file-links-opened-web-pages-svgs-office-documents-and-rtf-files-directly) | ✓ 0.1.0-r.9 |
| S7 | Low | Security | 0.1.0-r.8 | [Remote MCP servers with request headers could use public `http://` addresses](#s7-remote-mcp-servers-with-request-headers-could-use-public-http-addresses) | ✓ 0.1.0-r.9 |
| S8 | Low | Security | 0.1.0-r.8 | [Links in replies did not show the actual URL](#s8-links-in-replies-did-not-show-the-actual-url) | ✓ 0.1.0-r.9 |
| S9 | Low | Security | 0.1.0-r.8 | [MCP configuration tokens were stored in plain text](#s9-mcp-configuration-tokens-were-stored-in-plain-text) | ✓ 0.1.0-r.9 |
| S10 | **Medium** | Security | 0.1.0-r.11 | [Workspace edits could allow indirect command execution](#s10-workspace-edits-could-allow-indirect-command-execution) | ✓ 0.1.0-r.12 |
| S11 | **Medium** | Security | 0.1.0-r.11 | [Instructions hidden in files or web pages could create global memories](#s11-instructions-hidden-in-files-or-web-pages-could-create-global-memories) | ✓ 0.1.0-r.12 |
| S12 | Low | Security | 0.1.0-r.11 | [The model could change or delete memories you wrote](#s12-the-model-could-change-or-delete-memories-you-wrote) | ✓ 0.1.0-r.12 |
| S13 | Low | Security | 0.1.0-r.11 | [Sensitive information could go undetected before a memory was saved](#s13-sensitive-information-could-go-undetected-before-a-memory-was-saved) | ✓ 0.1.0-r.12 |
| S14 | Low | Security | 0.1.0-r.11 | [Gemini format: API keys could follow a redirect to another address](#s14-gemini-format-api-keys-could-follow-a-redirect-to-another-address) | ✓ 0.1.0-r.12 |
| S15 | Low | Security | 0.1.0-r.11 | [Gemini search suggestions loaded remote images automatically](#s15-gemini-search-suggestions-loaded-remote-images-automatically) | ✓ 0.1.0-r.12 |
| S16 | Low | Security | 0.1.0-r.11 | [Search result titles were treated as the model's own words](#s16-search-result-titles-were-treated-as-the-models-own-words) | ✓ 0.1.0-r.12 |
| S17 | Low | Security | 0.1.0-r.11 | [Changes to the permission mode sometimes did not take effect](#s17-changes-to-the-permission-mode-sometimes-did-not-take-effect) | ✓ 0.1.0-r.12 |
| S18 | Low | Privacy | 0.1.0-r.11 | [Deleting a running conversation could write it back to disk](#s18-deleting-a-running-conversation-could-write-it-back-to-disk) | ✓ 0.1.0-r.12 |
| B19 | Low | Bug | 0.1.0-r.11 | [Deleting a conversation or signing out of ChatGPT during an approval prompt left the turn running](#b19-deleting-a-conversation-or-signing-out-of-chatgpt-during-an-approval-prompt-left-the-turn-running) | ✓ 0.1.0-r.12 |
| B20 | Low | Bug | 0.1.0-r.11 | [Each step rewrote the entire conversation file when it contained images](#b20-each-step-rewrote-the-entire-conversation-file-when-it-contained-images) | ✓ 0.1.0-r.12 |
| B21 | Low | Bug | 0.1.0-r.11 | [Undoing two changes to one memory in the wrong order restored the wrong result](#b21-undoing-two-changes-to-one-memory-in-the-wrong-order-restored-the-wrong-result) | ✓ 0.1.0-r.12 |
| B22 | Low | Bug | 0.1.0-r.11 | [Long memories edited by hand were truncated](#b22-long-memories-edited-by-hand-were-truncated) | ✓ 0.1.0-r.12 |
| B23 | Low | Bug | 0.1.0-r.11 | [Default Electron shortcuts remained active (Ctrl+R and Ctrl+Shift+I)](#b23-default-electron-shortcuts-remained-active-ctrlr-and-ctrlshifti) | ✓ 0.1.0-r.12 |
| B24 | Low | Bug | 0.1.0-r.11 | [The folder trust dialog had Trust folder selected by default](#b24-the-folder-trust-dialog-had-trust-folder-selected-by-default) | ✓ 0.1.0-r.12 |
| N25 | — | Note | 0.1.0-r.11 | [The provider visits URLs requested by web search](#n25-the-provider-visits-urls-requested-by-web-search) | — |
| B26 | **Medium** | Bug | 0.1.0-r.13 | [Truncation left half a character and every later turn failed](#b26-truncation-left-half-a-character-and-every-later-turn-failed) | ✓ 0.1.0-r.14 |

- **ID.** S means security, including privacy. B means ordinary bug. N means note. The letter identifies the category only. Numbers follow the order in which entries were added and are never reused.
- **Severity.** In descending order the levels are Critical, High, Medium, and Low. Security issues are rated by the consequences of exploitation. Ordinary bugs are rated by their impact on use.
- **Category.** Security, Privacy, Bug, or Note. A note covers non-bug behavior you should know about before use.
- **Found in.** The version in use when the issue was discovered. Earlier versions are often affected too. Each entry below says from which version it applies.
- **Resolved.** A ✓ is followed by the version containing the fix. “Fixed, awaiting release” means a fix exists but is not in a released version. ✗ means the issue has not been fixed.

## Details

### S1. A same-named program in the workspace could run in place of system PowerShell

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Commands launched `powershell.exe` by name, and Windows looked in the workspace folder first. For an MCP server with a working directory (`cwd`) configured, the program was also looked up in that directory first.
- **Impact.** If the folder contained a program of the same name, any command you approved, even `git log`, ran that program. The approval dialog did not show this.
- **Workaround for affected versions.** Do not use folders of unknown origin.
- **Fix (0.1.0-r.9).** StarBench starts system PowerShell by its full path (`%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`). For an MCP server, it resolves the startup command on PATH first. It uses the previous startup behavior only if the command is absent from PATH.

### S2. Links could cross the workspace boundary

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** File tools followed symbolic links and directory junctions outside the workspace. Extraction tools, pnpm, approved commands, and Git clones made with Windows Developer Mode enabled can all create such links.
- **Impact.** When reading files, listing directories, or searching through such a link, StarBench read files outside the workspace without asking and sent their contents to the model provider. For writes, the approval dialog showed a path inside the folder while the actual write went outside. The same issue affected file links and images in replies.
- **Workaround for affected versions.** Do not use folders of unknown origin.
- **Fix (0.1.0-r.9).** StarBench resolves the actual location first and rejects links to targets outside the workspace or to targets that no longer exist.

### S3. Invisible characters could misrepresent a command in the approval dialog

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Characters such as the control characters that reverse text direction were not marked. The command shown in the approval dialog could differ from the command that actually ran.
- **Impact.** Content the model read could induce it to propose a command that appeared harmless while doing something else. If approved, the command ran under your account.
- **Workaround for affected versions.** Do not approve a command you do not understand or that looks unusual. Take particular care with files and web content of unknown origin.
- **Fix (0.1.0-r.9).** StarBench marks such characters with a red box and warns that the displayed command may differ from the one executed.

### S4. The packaged app did not block navigation to other pages

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** The packaged window could navigate to another page and granted every page permission request, including camera and microphone access. Both behaviors were Electron defaults.
- **Impact.** If the window navigated away, the new page could use the app's internal interfaces. This included saving MCP server settings, which meant it could start arbitrary programs, or answering approval prompts on your behalf. No way to make the window navigate away was found.
- **Workaround for affected versions.** No way to trigger it is known.
- **Fix (0.1.0-r.9).** The packaged app allows no navigation at all and denies every page permission request. The only exception is writing to the clipboard, which the Copy button (复制) needs.

### S5. Changing a provider address sent the saved API key to the new address

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Editing a provider with a blank key field kept its saved key even if the address changed. A public `http://` address was also accepted.
- **Impact.** The key went to the new address. With `http://` it traveled over the network without encryption.
- **Workaround for affected versions.** Re-enter the key when changing the address. Do not use `http://` on the public internet.
- **Fix (0.1.0-r.9).** Changing the host (hostname or port) clears the saved key unless you enter a new key at the same time. StarBench warns before the address change. A key can be saved and sent only with `https://`, or with `http://` on the local computer or a LAN IP. A request to a previously saved public `http://` service with a key now fails and tells you to switch to `https://`.
- **Note.** Here and in S7, local and LAN mean `localhost` or a LAN IP address (private ranges, `100.64.0.0/10`, or link-local addresses). For a LAN server reached by name, such as a name without a dot or one ending in `.local` or `.lan`, use its IP address or `https://` when sending a key or headers. On a shared network such as public Wi-Fi, another computer could impersonate the name.

### S6. File links opened web pages, SVGs, Office documents, and RTF files directly

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Clicking a file link in a reply opened these file types directly.
- **Impact.** Web pages and SVGs can run scripts in a browser. Files cloned with Git have no mark of the web, so Office did not open them in Protected View.
- **Workaround for affected versions.** Do not open documents from untrusted repositories directly from a reply.
- **Fix (0.1.0-r.9).** StarBench shows these file types in their containing folder without opening them.

### S7. Remote MCP servers with request headers could use public `http://` addresses

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** A remote MCP server could use a public `http://` address, even with request headers configured.
- **Impact.** Headers usually contain tokens, which would travel over the network without encryption.
- **Workaround for affected versions.** Use only `https://` for remote MCP servers.
- **Fix (0.1.0-r.9).** With headers configured, StarBench connects only over `https://` or to this computer or a LAN IP address. See the note under [S5](#s5-changing-a-provider-address-sent-the-saved-api-key-to-the-new-address).

### S8. Links in replies did not show the actual URL

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Hovering over a link in a reply did not show its actual URL.
- **Impact.** A manipulated reply could hide a URL carrying data behind text such as “official documentation”. Clicking the link sent the data to its destination.
- **Workaround for affected versions.** Do not casually click links in replies of unknown origin.
- **Fix (0.1.0-r.9).** Hovering over a link displays its full URL.

### S9. MCP configuration tokens were stored in plain text

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Values in env and headers, usually tokens, were stored in plain text in `mcp.json` in the data directory (`%APPDATA%\StarBench`). Settings and `docs/mcp.md` documented that behavior at the time. Other MCP clients also stored them that way.
- **Impact.** Syncing the data directory to cloud storage, giving someone a copy, or including it in a shared backup also shared the tokens.
- **Workaround for affected versions.** Do not sync, share, or put the data directory in a shared backup. If you have done so, rotate the tokens with their providers.
- **Fix (0.1.0-r.9).** StarBench encrypts the values using the operating system credentials. On the first startup after upgrading it encrypts existing plain text automatically. The Settings editor still shows the original values. Re-enter them after moving to a different computer or Windows account or after downgrading to an older version.

### S10. Workspace edits could allow indirect command execution

- **Affected versions.** Starting with 0.1.0-r.10, which introduced permission modes.
- **What happened.** Development tools such as version control, editors, and project scripts run some workspace files as commands. In Workspace edits (工作区内修改), the model could edit those files without asking. The mode menu's claim that commands still required approval therefore did not fully hold.
- **Impact.** Instructions hidden in a web page or file could induce the model to write a command. When one of those tools was later used in the folder, the command ran under your account without further approval. You might use the tool yourself, your editor might use it automatically in the background, or you might have approved an apparently routine command.
- **Workaround for affected versions.** Keep Ask every time (每次询问) enabled for folders of unknown origin, including downloaded archives and other people's repositories. Do not use Workspace edits or Full access (完全权限) for them.
- **Fix (0.1.0-r.12).** In Workspace edits, writing files under `.git`, `.vscode`, or `.idea` still requires approval, including writes through links, short filenames, or hard links. The approval dialog explains why. Project scripts such as scripts in `package.json` are still treated as ordinary files. They execute only when you run the corresponding script. Review the changes before running it.
- **Verification.** Reproduced in testing.

### S11. Instructions hidden in files or web pages could create global memories

- **Affected versions.** 0.1.0-r.11, which introduced memory.
- **What happened.** The model can write memories without approval by design. The [memory guide](docs/memory.en.md) describes this risk. Instructions to remember something may be hidden in a file or web page the model reads, or in MCP tool output. The model may follow them. About you (关于你) and Feedback (反馈) entries default to global scope.
- **Impact.** From the next conversation, an entry written this way would be included across all workspaces, with greater impact in conversations using Full access. The app still enforced approval dialogs, and the model's instructions stated that memories cannot be used to skip approval.
- **Workaround for affected versions.**
  - Watch the notice above the composer after a write. You can undo the change there. The notice closes after eight seconds, and the countdown pauses when the window is in the background.
  - Periodically review global entries on the **Memory** (记忆) page. Each records the conversation and provider it came from.
  - When working in a folder of unknown origin, you can set the current provider to **Read only** (只读) or **Off** (不用) on the Memory page.
- **Fix (0.1.0-r.12).** When the model creates or edits a global memory, it is marked **Pending** (待确认) and initially applies only in the originating workspace. It becomes available in all workspaces only after you choose **Make global** (设为全局) in the notice or on the Memory page, or edit and save the entry on the Memory page. The page marks pending entries with a yellow stripe. You can choose **Keep only in this workspace** (只留在本工作区). Global entries explicitly requested with `/memory-add` or `/memory-edit` take effect globally right away.
- **Verification.** Reproduced in testing. A global entry written in one model call appeared right away in a new conversation in another workspace.

### S12. The model could change or delete memories you wrote

- **Affected versions.** 0.1.0-r.11.
- **What happened.** The model could change or delete a memory you wrote on the Memory page without asking. Only a notice appeared.
- **Impact.** Instructions hidden in files or web pages could change or remove a rule you had written, such as a request to avoid a particular action. Deletions took effect from the next turn of an ongoing conversation.
- **Workaround for affected versions.** Follow the workarounds for [S11](#s11-instructions-hidden-in-files-or-web-pages-could-create-global-memories). The source field on the Memory page shows who last changed the entry.
- **Fix (0.1.0-r.12).** Before the model changes or deletes an entry that you wrote or edited on the Memory page, an approval dialog appears first, listing the original content and the proposed change. The primary action is **Don't change** (不改) or **Don't delete** (不删). StarBench does not ask when you explicitly request the operation with `/memory-edit` or `/memory-del`.
- **Verification.** Reproduced in testing.

### S13. Sensitive information could go undetected before a memory was saved

- **Affected versions.** 0.1.0-r.11.
- **What happened.** StarBench asked before writing memory content that looked like keys, passwords, national ID numbers, or similar data. The kinds of keys it failed to recognize were all-hexadecimal keys (such as Azure keys), keys in UUID format (such as Volcengine Ark keys), keys in the form “hexadecimal.string” (such as Zhipu keys), long all-lowercase strings, and keys split into pieces written separately.
- **Impact.** Credentials the check did not recognize were written without approval, stored locally in plain text, and sent to the model provider with every subsequent request.
- **Workaround for affected versions.** Do not let the model remember keys. If you find a key in memory, delete the entry and rotate the key with the corresponding service.
- **Fix (0.1.0-r.12).**
  - StarBench asks before saving long strings preceded by words such as key, token, secret, 密钥, 令牌, or 口令. This lets it recognize hexadecimal, UUID, and all-lowercase keys.
  - The check now covers Tencent Cloud, Alibaba Cloud, Volcengine, Baidu Qianfan, Zhipu, Stripe, Google OAuth, and Groq formats, as well as connection URLs containing passwords.
  - Detection covers split entries. It checks the body and details together. It also checks consecutive writes together if they are made in the same conversation within 10 minutes.
  - On the Memory page, a red box marks text in previously saved entries that resembles a key, with a reminder to delete it and rotate the key.
  - The check still cannot catch secrets whose format has been deliberately disguised (for example, with spaces inserted in the middle), so still do not let the model remember keys.
- **Verification.** Reproduced in testing. The affected formats were tested individually.

### S14. Gemini format: API keys could follow a redirect to another address

- **Affected versions.** Starting with 0.1.0-r.10, which introduced the Gemini format.
- **What happened.** For a Gemini-format service, if the configured address redirected the request to another host, the API key and conversation were sent there together. This included redirects from `https://` to unencrypted `http://`. Google's official address does not do this. Only addresses such as relays, gateways, and corporate proxies that themselves issue such a redirect are affected. The OpenAI and Anthropic formats and ChatGPT sign-in are unaffected. This is related to [S5](#s5-changing-a-provider-address-sent-the-saved-api-key-to-the-new-address), which concerns the address you enter. This issue concerns the address after a redirect.
- **Impact.** The key and conversation could reach an unintended host or travel over the network without encryption.
- **Workaround for affected versions.** For the Gemini format, use only Google's official address or an intermediary you trust.
- **Fix (0.1.0-r.12).** Gemini-format requests no longer follow redirects. If an address redirects, the error names the destination host. If you have verified it is correct, enter that address in Settings.
- **Verification.** Reproduced between two local mock services with a fake key.

### S15. Gemini search suggestions loaded remote images automatically

- **Affected versions.** Starting with 0.1.0-r.10.
- **What happened.** A Gemini-format reply could include Search Suggestions, an HTML fragment Google requires to be displayed as supplied. StarBench displayed the fragment without checking its origin. Displaying it automatically loaded remote images, bypassing the click-to-load rule, including each time the conversation was reopened. Links in the fragment opened in the browser on click without first showing their destination. At Google's official address, Google supplies the fragment itself.
- **Impact.** With an unofficial address, remote images could disclose your IP address and when you opened the conversation. The suggestions could also include links whose actual destination was not visible.
- **Workaround for affected versions.** Follow the workaround for [S14](#s14-gemini-format-api-keys-could-follow-a-redirect-to-another-address).
- **Fix (0.1.0-r.12).** StarBench displays suggestions only from Google's official address. The suggestions frame no longer loads any remote content, including in previously saved conversations.
- **Verification.** Loaded in a hidden window using the app's security policy.

### S16. Search result titles were treated as the model's own words

- **Affected versions.** Starting with 0.1.0-r.10, which introduced web search.
- **What happened.** The titles and URLs of pages found by web search were included verbatim as part of the model's own reply in subsequent requests.
- **Impact.** Instructions supplied by a web page's author through a title could appear more credible to the model because it tends to trust its own words. This made manipulation through web pages more effective without directly bypassing approval dialogs.
- **Workaround for affected versions.** Turn off web search when working with sensitive material or using Full access.
- **Fix (0.1.0-r.12).** StarBench cleans titles before including them, removing line breaks, square brackets, and invisible characters, and limiting their length. URLs are escaped as a browser would escape them.
- **Verification.** Inferred from code review.

### S17. Changes to the permission mode sometimes did not take effect

- **Affected versions.** Starting with 0.1.0-r.10.
- **What happened.** There were two cases. If you switched modes after pressing Send (发送) in a new conversation but before the turn actually started (usually one or two seconds), the button showed the new mode, but the turn still used the mode selected when you pressed Send. A mode selected during manual context compaction was not saved. Reopening the conversation restored the old mode.
- **Impact.** If the previous mode was more permissive, operations that should have prompted you ran without asking.
- **Workaround for affected versions.** Wait until the turn starts before switching modes, or stop the turn, select the mode, and resend.
- **Fix (0.1.0-r.12).** Mode changes during sending or compaction are now applied and saved. The button shows the mode actually in effect.
- **Verification.** Inferred from code review.

### S18. Deleting a running conversation could write it back to disk

- **Affected versions.** 0.1.0-r.11 and earlier, back to the first version.
- **What happened.** If a running conversation was deleted, the end of the turn wrote the whole conversation back to disk and it reappeared in the sidebar. Normally the sidebar's delete button is disabled during a turn. This happened only after a page reload (Ctrl+R, see [B23](#b23-default-electron-shortcuts-remained-active-ctrlr-and-ctrlshifti)) or if the turn had been started outside the composer.
- **Impact.** A conversation you believed you had deleted remained on your computer.
- **Workaround for affected versions.** Stop the turn before deleting the conversation. If a deleted conversation reappears, delete it again.
- **Fix (0.1.0-r.12).** A late save no longer writes a deleted conversation back to disk.
- **Verification.** Independently inferred in two code reviews.

### B19. Deleting a conversation or signing out of ChatGPT during an approval prompt left the turn running

- **Affected versions.** 0.1.0-r.11 and earlier. The deletion issue dates back to the first version. The sign-out issue dates back to the introduction of ChatGPT sign-in.
- **What happened.** Deleting a conversation or signing out of ChatGPT in Settings while the model was waiting for you to allow or deny a call left the turn waiting indefinitely.
- **Impact.** After signing out, you could end the turn by returning to the conversation and selecting **Stop** (停止) or answering the prompt. After a page reload, only restarting the app would clear the conversation's running state.
- **Workaround for affected versions.** Answer the approval prompt or select Stop before deleting the conversation or signing out.
- **Fix (0.1.0-r.12).** Deleting a conversation or signing out automatically treats pending approvals as denied, and the turn ends right away.
- **Verification.** Inferred from code review.

### B20. Each step rewrote the entire conversation file when it contained images

- **Affected versions.** Starting with 0.1.0-r.10, which introduced attachments.
- **What happened.** Images in messages were stored as base64 text in the conversation file. Every model step copied the entire conversation, including all its images, and wrote it to disk twice.
- **Impact.** A 4 MB image over a full 50 steps resulted in about 560 MB of disk writes. Each later turn continued to rewrite the image. Long conversations slowed down and produced more disk wear.
- **Workaround for affected versions.** In an image-heavy conversation, start a new one when you reach a natural stopping point.
- **Fix (0.1.0-r.12).** Images are written once, when sent, to `attachments\<会话>\` in the data directory. The conversation file records only the filename, and each step no longer rewrites the entire file. StarBench reads the images when you reopen the conversation and removes them when you delete it. Images in older conversations are moved out the next time you continue them.
- **Verification.** Inferred from code review. The figures were calculated from the code.

### B21. Undoing two changes to one memory in the wrong order restored the wrong result

- **Affected versions.** 0.1.0-r.11.
- **What happened.** When the model created and then updated the same memory in one turn, the notice showed two Undo (撤销) actions. Undoing creation before undoing the update restored the first version of the entry.
- **Impact.** A memory you believed you had undone was still there.
- **Workaround for affected versions.** Undo actions from bottom to top, or delete the entry on the Memory page.
- **Fix (0.1.0-r.12).** If the same entry has changed again, StarBench declines to undo the earlier action. The notice asks you to undo the later change first and no longer restores the old version.
- **Verification.** Reproduced in testing.

### B22. Long memories edited by hand were truncated

- **Affected versions.** 0.1.0-r.11.
- **What happened.** For a memory file edited by hand, StarBench read only the first 150 characters of the single-line entry and the first 2000 characters of the details.
- **Impact.** A later undo of a deletion, or a move on the Memory page, rewrote the file and permanently lost the remaining text.
- **Workaround for affected versions.** Stay within both length limits when editing files by hand.
- **Fix (0.1.0-r.12).** StarBench reads a manually edited long memory in full and writes it back in full after an undo or move. The list includes only the first 150 characters of the entry, with a trailing +. The model can use recall to read the full text. To edit that entry on the Memory page, shorten it before saving.
- **Verification.** Reproduced in testing.

### B23. Default Electron shortcuts remained active (Ctrl+R and Ctrl+Shift+I)

- **Affected versions.** All versions.
- **What happened.** The app did not define its own menu. Electron's default menu was hidden, but its shortcuts were still active.
- **Impact.** Reloading with Ctrl+R lost pending approval prompts and the running state, which triggered [S18](#s18-deleting-a-running-conversation-could-write-it-back-to-disk) and [B19](#b19-deleting-a-conversation-or-signing-out-of-chatgpt-during-an-approval-prompt-left-the-turn-running). Ctrl+Shift+I opened developer tools.
- **Workaround for affected versions.** Avoid pressing Ctrl+R.
- **Fix (0.1.0-r.12).** The packaged app uses its own menu and removes the reload and developer tools shortcuts. Editing, zoom, full-screen, and close-window shortcuts still work. The unpackaged development build is unchanged.
- **Verification.** The default menu was inspected in the Electron runtime. The packaged app was not tested separately.

### B24. The folder trust dialog had Trust folder selected by default

- **Affected versions.** Starting with 0.1.0-r.10, which introduced folder trust.
- **What happened.** The **Trust folder** (信任文件夹) button initially had focus when the dialog appeared.
- **Impact.** If you happened to press Enter as the dialog opened, the folder was immediately trusted.
- **Workaround for affected versions.** Read the dialog before pressing a key.
- **Fix (0.1.0-r.12).** Focus starts on **Cancel** (取消) when the trust dialog opens. Pressing Enter does not trust the folder.
- **Verification.** Inferred from code review.

### N25. The provider visits URLs requested by web search

- **Affected versions.** Starting with 0.1.0-r.10, which introduced web search.
- **What happened.** The app sends the search terms and URLs to the model provider. The provider then searches and visits those URLs. The README previously described only the first step, saying that the data was sent only to that model provider.
- **Impact.** A model influenced by instructions hidden in a page or file may include conversation content in the URL it requests. The destination website then receives that content.
- **Workaround.** Turn off web search when working with sensitive material.
- **Resolution.** This is how web search itself works. The app cannot block it. The README wording has been corrected.

### B26. Truncation left half a character and every later turn failed

- **Affected versions.** 0.1.0-r.13 and earlier, back to the first version.
- **What happened.** StarBench truncates oversized content. It used to cut at a fixed length. Emoji and some less common Chinese characters occupy two code units. Cutting between the two left half a character. This affected three kinds of content.
  - The conversation kept tool results over 30,000 characters (file reads, command output, search, MCP tools, and so on), search-result lines over 300 characters, long page titles and URLs in web search records, and excerpts used during context compaction.
  - The affected content sent with every request consisted of overlong MCP tool descriptions, Skill descriptions, and custom prompts, along with manually edited memories over 150 characters.
  - The beginning of a message used to generate a conversation title.
- **Impact.** The model provider rejected requests containing half a character. DeepSeek returned 400 and said the request was not valid JSON. Other providers were not tested individually.
  - If the incomplete character was saved in a conversation, every later turn in that conversation failed and it could not continue.
  - If it was in content sent with every request, conversations using that content failed until the text was changed.
  - If the title-generation request failed, the only effect was that the title stayed unchanged.
- **Workaround for affected versions.** If just one conversation is stuck, continue in a new one. Have the model read large files in sections, such as a few hundred lines at a time, to avoid truncation. If every conversation fails, check for long tool descriptions, Skill descriptions, custom prompts, or memories. Shorten the text or remove the emoji at the cutoff.
- **Fix (0.1.0-r.14).** All truncation now occurs between complete characters. Before sending the request to the model provider, StarBench checks the whole request once more and replaces any unpaired code units with the Unicode replacement character (U+FFFD). Affected conversations can continue immediately after updating, without editing the conversation file.
- **Verification.** The tool-result case was reproduced with the real DeepSeek service. For the other cases, local mock services confirmed the outgoing request contained half a character.
