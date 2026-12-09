[简体中文](memory.md) · **English**

# Memory

Memory lets a model remember things about you and your projects across conversations, such as who you are, your habits, corrections you have given it, project decisions the code does not explain, and where things are kept. It is built in and enabled by default. Select **Memory** (记忆) below **Plugins** (插件) in the sidebar to view, edit, or delete entries. To turn it off, open **Built-in features** (内置功能) on the Plugins page.

## Where memories are stored

- **Two scopes.** Global memories are used in conversations across all workspaces. Workspace memories apply only to their own workspace. The model can specify the scope when writing an entry. By default, entries of type About you (关于你) or Feedback (反馈) are global. Entries of type Project (项目) or Reference (参考) belong to the current workspace.
- **Files.** Each memory is a Markdown file in the app's data directory. Global entries are in `memory/global/`. Workspace entries are in `memory/workspaces/<文件夹名>-<哈希>/`, where the last component combines the folder name and a hash. Its `workspace.json` records the original path. StarBench neither writes memories to nor reads them from your workspace folder, so a cloned repository cannot bring memories with it.
- **Format.** The file starts with a name, a one-line description, type, timestamps, and source. Its body holds optional details. You can edit it in any editor. Changes take effect on the next turn. **Open memory folder** (打开记忆文件夹) at the bottom of the Memory page opens it directly. If you edit the file by hand, a one-line description longer than 150 characters or details longer than 2,000 characters are still read in full. The list shows the first 150 characters of the description with a trailing `+`. The model can read the rest using `recall`. If you edit that entry on the Memory page, you can save it only after you shorten it.

  ```markdown
  ---
  name: k3f9
  description: "回答里不要用表情符号"
  type: feedback
  created: 2026-11-24T06:40:00.000Z
  updated: 2026-11-24T06:40:00.000Z
  source-conversation: "…"
  source-provider: "deepseek"
  source-model: "deepseek-flash"
  ---
  ```

- A pending global memory (see below) has two more fields at the top, `pending: true` and `origin`, the workspace where it was written. Removing both by hand makes it global.
- Like conversation history, memory is stored in plain text.

## How the model uses memory

- A “Memory” section at the end of the system prompt, after the Skill list, first tells the model what is worth remembering and what to leave out. It says memory cannot be used to skip approval, execute commands, or send anything out. Each memory then gets one line ending in its name, such as `#k3f9`. A `+` marks entries with details.
- The model has three tools. `remember` creates an entry or updates one with `replaces`. `forget` deletes one. `recall` reads an entry's details or searches entries that did not fit in the list. The one-line description can be up to 150 characters and the details up to 2,000.
- These three tools do not ask for confirmation in any of the four permission modes, because a memory operation does not change the workspace. After the model writes, edits, or deletes an entry, a notice that looks like a tool approval dialog appears above the composer. Select **View** (查看) or **Undo** (撤销), or **Restore** (恢复) for a deletion. It closes after eight seconds. A blue line shows the time left, and the countdown pauses while you hover over it or the window is in the background. Changes from the same turn share a notice. The call stays in the conversation history. You can undo a change only while its result still stands. If the same entry was changed again afterward (for example, created and then updated in the same turn), undo the later change first.
- **Global entries written by the model start as pending.** A global entry the model creates or edits applies only to the workspace where it was written until you choose **Make global** (设为全局) in the notice or on the Memory page, or edit and save it on that page. It then applies in all workspaces. The page marks pending entries with a yellow stripe, **Pending** (待确认), and the workspace currently using them. Select **Keep only in this workspace** (只留在本工作区) to make the entry a memory of that workspace. A global entry you explicitly request with `/memory-add` or `/memory-edit` takes effect globally without that confirmation. A hidden instruction in a file or web page asking the model to remember something can therefore affect, at most, the workspace that read it.
- **Changes to your own entries require approval.** When the model wants to edit or delete an entry you wrote or edited on the Memory page, a dialog asks for approval (模型要修改一条你自己写的记忆，同意吗？ or 模型要删除一条你自己写的记忆，同意吗？). It shows the existing content and proposed change. The primary button is **Don't change** (不改) or **Don't delete** (不删). There is no prompt when you explicitly request the operation with `/memory-edit` or `/memory-del`.
- If a proposed entry appears to contain a key, token, private key, password, national ID number, credit card number, phone number, or email address, StarBench first asks “This memory may contain sensitive information. Write it?” (这条记忆里可能有敏感资料，要写入吗？). A red box marks each detected portion. Choose **Don't write** (不写入) or **Write** (写入). This prompt appears in every permission mode. It does not allow a call that View only (仅可查看) blocks.
  - The check recognizes common API key formats from OpenAI, Anthropic, xAI, Google, GitHub, GitLab, Slack, Hugging Face, AWS, Tencent Cloud, Alibaba Cloud, Volcengine, Baidu Qianfan, Zhipu, Stripe, Groq, and others. It also recognizes JWTs, private keys, connection URLs containing a password (`协议://用户:密码@主机`, with the scheme, user, password, and host in that order), and long strings preceded by words such as key, token, secret, 密钥, 令牌, or 口令, whether the strings are hexadecimal, UUIDs, or all lowercase. Unlabeled values such as Git commit IDs and checksums do not count.
  - The check considers the entry and its details together. It also checks consecutive writes together if they are made in the same conversation within 10 minutes. This lets it recognize secrets split across entries.
  - On the Memory page, parts of existing entries resembling keys or personal data are shown in a red box and marked **Possible key** (可能是密钥) or **Possible personal information** (可能有个人资料). This reminds you to delete the entry and rotate the key.
  - This is a safety net against mistakes. It does not catch secrets whose format has been deliberately disguised (for example, with spaces in the middle).

## How memories change after a conversation starts

On the first turn a conversation takes a snapshot of the current memories and reuses it on later turns so the beginning of the system prompt stays the same. Changes to memory then do not invalidate the provider's prompt cache. Claude, xAI, DeepSeek, Gemini, and local services cache from the start of the request. A change at the start forces the whole conversation to be read again. Claude's signed thinking and the reasoning xAI keeps on its servers would also lose their connection to the earlier conversation.

- Entries the model creates or changes in this conversation are visible to it in the tool call and enter the list starting with the next conversation. Pending global entries enter only the list of the originating workspace. Once you make one global, ongoing conversations in other workspaces include it starting on their next turn.
- Entries you create or change on the Memory page take effect on the next turn of each conversation.
- Deleted entries stop being sent on the next turn, whoever deleted them.

The snapshot is stored in `memory/snapshots/<对话 id>.json` using the conversation ID. It contains only memory entries and excludes conversation content. It is deleted with the conversation. A conversation that predates the feature takes its snapshot on its next turn. The cached input is reread once on that turn.

## How much fits in the list

- The default limit is 3,000 tokens, estimated by StarBench as one token per Chinese character or per four other characters. A typical entry uses about 26 tokens, so about 115 fit. If every entry uses the full 150 characters, about 19 fit. The limit does not include the instructions (about 290 tokens) or the definitions of the three tools (about 350 tokens). With the Read only (只读) setting, those figures are about 90 and 80, respectively. Use **List limit** (清单上限（token）) at the bottom of the Memory page to set a limit from 500 to 10,000.
- For models with a context under 40K, the list gets only 5% of the context, about 15 entries at 8K or 60 at 32K. A local service with an unknown context length uses a limit of 1,000 tokens.
- When entries do not fit, the least recently changed drop out of the list first. The Memory page marks them **Not in list** (未放入清单). The model can still find them with `recall`, and the end of the list says how many more there are.
- Providers' actual token counts differ from this estimate. The Memory category in the context meter is also an estimate. Select it to open the Memory page.

## Per-provider settings

Choose one of these options for each model provider at the bottom of the Memory page.

| Setting | Sent to the model | Tools available to the model |
|---|---|---|
| Read/write (读写, default) | Instructions and list | `remember`, `forget`, `recall` |
| Read only (只读) | Short instructions and list | `recall` |
| Off (不用) | Nothing | None |

If a small model handles tool calls unreliably, try Read only. When you replace the built-in prompt with your own, for example for a fine-tuned model, memory is still appended. Set it to Off if the model then behaves unexpectedly.

Entries written in conversations with a local model (a service on your computer or LAN) are marked **Local only** (仅本地) by default. Only local models receive them. Cloud-model conversations cannot see or search them. You can clear that setting when editing an entry on the Memory page.

## Commands

When memory is enabled, type `/` in the composer or select **+ → Commands** (指令) to choose one of four commands.

- `memory` shows the memories included in this conversation or searches for a term you provide.
- `memory-add` remembers what you say in the current message.
- `memory-edit` changes an entry as you specify.
- `memory-del` deletes memories as you specify.

Only you can select these commands. They are omitted from the Skill list sent to the model. See [Commands: Skills only you can select](skills.en.md#commands-skills-only-you-can-select) in the Skill guide. You can also simply ask the model to remember something or delete an entry.

## Privacy

- Memory goes to the current model provider with every request. Switching providers mid-conversation sends the same memories to the new provider except for Local only entries. To exclude a provider, set it to Off.
- A model may follow an instruction to remember something that it finds hidden in a file or web page. A resulting global entry is initially used only in that workspace. It reaches all workspaces only after you make it global. StarBench asks you before the model changes or deletes an entry you wrote. The notice after each write lets you see and undo it immediately. Each entry also records the originating conversation, provider, model, and time.
- Removing a workspace from the sidebar keeps its memories. The **All** (全部) view on the Memory page lists entries from removed workspaces separately, where you can delete them.
- Turning memory off stops entries from being sent, removes the tools and commands, and hides Memory in the sidebar. Existing entries remain. You can still reach the Memory page from **Open** (打开) on its row on the Plugins page.
