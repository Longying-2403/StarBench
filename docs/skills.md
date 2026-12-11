# 编写 Skill · Writing Skills

[简体中文](#简体中文) · [English](#english)

<a name="编写-skill"></a>

## 简体中文

Skill 用来教模型按某种流程或规范做事。它不是代码，而是一个文件夹加一份 `SKILL.md` 说明文档，格式与 Anthropic 的 Agent Skills 相同。

### 它是怎么起作用的

- 模型在每次对话里都能看到所有 Skill 的**名字和说明**。
- 当它判断某个请求用得上时，会调用 `load_skill` 读取**正文**，然后照着做。
- 你也可以手动指定：在输入框里输入 `/`，或点"Skills"按钮选择。这时正文会随消息一起发给模型，不依赖它自己判断。

所以说明决定 Skill 会不会被用到，正文决定用得好不好。

### 安装

1. 打开侧栏的"插件"页，切到"Skills"标签，点"打开 Skills 文件夹"。
2. 把 Skill 文件夹放进去。

放进去就生效，不需要重启。仓库里的 [`examples/skills/commit-message`](../examples/skills/commit-message) 是一个示例。

### 格式

```
my-skill/
  SKILL.md
  checklist.md        可选：补充资料
  scripts/check.py    可选：脚本
```

`SKILL.md` 以一段元信息开头，后面是给模型看的正文：

```markdown
---
name: code-review
description: 审查代码改动。用户要求 review、检查 diff 或在提交前把关时使用。
---

# 代码审查

1. 先运行 `git diff` 看完整的改动……
```

| 字段 | 说明 |
|---|---|
| `name` | Skill 的名字。只能用字母、数字、`_` 和 `-`，最长 64 个字符。省略或不合规时用文件夹名。 |
| `description` | 这个 Skill 做什么、什么时候该用。模型只凭这段话决定是否读取正文，所以要写出触发的场景。过长的部分会被截断（上限 600 个字符）。 |
| `user-only` | 可选。写 `true` 时它是"指令"：只由你选用，模型看不到它，见下文。 |

### 指令：只由你选用的 Skill

元信息里加一行 `user-only: true`，这个 Skill 就成了"指令"：

- 它不放进发给模型的 Skills 清单，模型不会自己读取它，`load_skill` 也读不了它。
- 你在输入框里输入 `/` 时，它列在"指令"一组里；"+"菜单里也多一项"指令"。选了之后，正文照常随消息发出。
- 适合只在你开口时才做的事，比如清理、发布这类步骤；"插件"页的"Skills"标签里，它带着"指令"标记。

Claude Code 的写法 `disable-model-invocation: true` 也认。[记忆](memory.md)自带的四个指令（`memory`、`memory-add`、`memory-edit`、`memory-del`）就是这样写的，只在记忆开着时出现。

### 附带文件

Skill 文件夹里的其他文件不会自动发给模型。读取正文时，模型会得到这个文件夹的路径和文件列表，需要时再用 `load_skill` 的 `file` 参数读取某个文件，或者用"执行命令"工具按绝对路径运行脚本。

在正文里说明每个文件的用途，模型才知道什么时候去读它。

### 重名

同名的 Skill 只有一个生效：你自己的 Skills 文件夹优先，其次是插件带的，最后是应用自带的。

### 随插件分发

插件可以在自己的文件夹里放一个 `skills/` 目录，里面的每个子文件夹都是一个 Skill，插件启用时生效、停用时消失。只有 Skill 没有代码的插件也可以：这时不需要 `index.js`，只要 `package.json` 和 `skills/`。

### 随应用安装的 Skill

StarBench 自带两个 Skill（[`skills/`](../skills)），不用安装，一直可用，在"插件"页的"Skills"标签里带着"内置"标记：

- `create-skill`：帮你写 Skill。
- `create-plugin`：帮你写 StarBench 插件。

它们知道 StarBench 读取的格式，会把写好的文件夹放在工作文件夹里，再告诉你放进哪里。想换一种做法，就在你自己的 Skills 文件夹里放一个同名的 Skill，用的会是你那一份。应用自带的那份在安装目录的 `resources\skills` 里，可以复制出来改。

### 安全须知

Skill 的正文是给模型的指令。来源不明的 Skill 可能让模型去做你不希望它做的事，附带的脚本也只是普通的程序。安装前请读一遍。Skill 不会给模型多出权限：模型执行命令和修改文件前要不要先问你，仍然看对话的权限模式（例如"工作区内修改"下写文件不问，"完全权限"下两样都不问，见 README 的[权限模式和信任文件夹](../README.md#权限模式和信任文件夹)）；如果在确认框里选了"本次会话不再询问"，这个对话里之后的同类操作就不再询问。

<a name="writing-skills"></a>

## English

A Skill teaches a model to follow a workflow or convention. The Skill itself is not code. It is a folder with a `SKILL.md` instruction file, in the same format as Anthropic's Agent Skills.

### How a Skill works

- In every conversation, the model sees the **name and description** of each Skill.
- When it decides that a Skill fits a request, it calls `load_skill` to read the **body** and follows the instructions.
- You can also select a Skill yourself. Type `/` in the composer or use the **Skills** button. The body is then sent with your message, even if the model would not have chosen the Skill on its own.

The description determines whether the model picks the Skill. The body determines how well it uses it.

### Installation

1. Open **Plugins** (插件) in the sidebar, switch to the **Skills** tab, and select **Open Skills folder** (打开 Skills 文件夹).
2. Put the Skill folder there.

The Skill is available immediately, without restarting. The repository includes an example at [`examples/skills/commit-message`](../examples/skills/commit-message).

### Format

```
my-skill/
  SKILL.md
  checklist.md        可选：补充资料
  scripts/check.py    可选：脚本
```

A `SKILL.md` file starts with metadata, followed by the body that the model reads.

```markdown
---
name: code-review
description: 审查代码改动。用户要求 review、检查 diff 或在提交前把关时使用。
---

# 代码审查

1. 先运行 `git diff` 看完整的改动……
```

| Field | Description |
|---|---|
| `name` | The Skill's name. Use only letters, numbers, `_` and `-`, up to 64 characters. If the name is omitted or invalid, StarBench uses the folder name. |
| `description` | What the Skill does and when to use it. The model uses only this text to decide whether to read the body, so describe the situations that call for it. Descriptions longer than 600 characters are truncated. |
| `user-only` | Optional. Set to `true` to make a command that only you can select. The model cannot see it. See below. |

### Commands: Skills only you can select

Add `user-only: true` to the metadata to turn a Skill into a command.

- It is omitted from the Skill list sent to the model. The model will not read it on its own, and `load_skill` cannot read it.
- Type `/` in the composer to find it in the **Commands** (指令) group. The **+** menu also gains a **Commands** entry. After you select one, the body is sent with the message as usual.
- Use a command for work that should happen only when you ask, such as cleanup or a release. It is marked **Instructions** (指令) on the **Skills** tab of the Plugins page.

StarBench also recognizes Claude Code's `disable-model-invocation: true`. The four built-in [memory](memory.md#english) commands (`memory`, `memory-add`, `memory-edit`, and `memory-del`) use this mechanism and appear only while memory is enabled.

### Supporting files

Other files in the Skill folder are not automatically sent to the model. When it reads the body, the model receives the folder path and file list. It can then read a particular file using the `file` parameter of `load_skill`, or run a script by absolute path with the **Run command** (执行命令) tool.

Explain what each file is for in the body so the model knows when to read it.

### Duplicate names

Only one Skill with a given name takes effect. Your own Skills folder takes precedence, followed by Skills supplied by plugins, then those bundled with the app.

### Distributing Skills with plugins

A plugin can include a `skills/` directory in its own folder. Each subfolder is a Skill, available when the plugin is enabled and gone when it is disabled. A plugin containing only Skills needs just `package.json` and `skills/`. It can omit `index.js`.

### Bundled Skills

StarBench comes with two built-in Skills ([`skills/`](../skills)). They are always available, require no installation, and are marked **Built-in** (内置) on the **Skills** tab of the Plugins page.

- `create-skill` helps you write a Skill.
- `create-plugin` helps you write a StarBench plugin.

Both know the format StarBench reads. They put the finished folder in your workspace and tell you where to install it. To change how one works, place a Skill of the same name in your own Skills folder. StarBench uses your copy. You can copy the bundled version from `resources\skills` in the installation directory and edit it.

### Security notes

The body of a Skill contains instructions for the model. A Skill of unknown origin could get the model to do things you do not want it to do, and its scripts are just ordinary programs. Read it before installing it. A Skill gives the model no extra permissions: whether StarBench asks before the model runs commands or changes files still depends on the conversation's permission mode. For example, Workspace write (工作区内修改) writes files without asking, and in Full access (完全权限) neither is asked about. See [Permission modes and trusted folders](../README.en.md#permission-modes-and-trusted-folders) in the README. If you choose “Don't ask again in this conversation” (本次会话不再询问) in an approval dialog, subsequent operations of that type in the conversation proceed without asking.
