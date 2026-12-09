[简体中文](skills.md) · **English**

# Writing Skills

A Skill teaches a model to follow a workflow or convention. The Skill itself is not code. It is a folder with a `SKILL.md` instruction file, in the same format as Anthropic's Agent Skills.

## How a Skill works

- In every conversation, the model sees the **name and description** of each Skill.
- When it decides that a Skill fits a request, it calls `load_skill` to read the **body** and follows the instructions.
- You can also select a Skill yourself. Type `/` in the composer or use the **Skills** button. The body is then sent with your message, even if the model would not have chosen the Skill on its own.

The description determines whether the model picks the Skill. The body determines how well it uses it.

## Installation

1. Open **Settings → Skills → Open Skills folder** (设置 → Skills → 打开 Skills 文件夹).
2. Put the Skill folder there.

The Skill is available immediately, without restarting. The repository includes an example at [`examples/skills/commit-message`](../examples/skills/commit-message).

## Format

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

## Commands: Skills only you can select

Add `user-only: true` to the metadata to turn a Skill into a command.

- It is omitted from the Skill list sent to the model. The model will not read it on its own, and `load_skill` cannot read it.
- Type `/` in the composer to find it in the **Commands** (指令) group. The **+** menu also gains a **Commands** entry. After you select one, the body is sent with the message as usual.
- Use a command for work that should happen only when you ask, such as cleanup or a release. It is marked **Command** (指令) in Settings → Skills (设置 → Skills).

StarBench also recognizes Claude Code's `disable-model-invocation: true`. The four built-in [memory](memory.en.md) commands (`memory`, `memory-add`, `memory-edit`, and `memory-del`) use this mechanism and appear only while memory is enabled.

## Supporting files

Other files in the Skill folder are not automatically sent to the model. When it reads the body, the model receives the folder path and file list. It can then read a particular file using the `file` parameter of `load_skill`, or run a script by absolute path with the **Run command** (执行命令) tool.

Explain what each file is for in the body so the model knows when to read it.

## Duplicate names

Only one Skill with a given name takes effect. Your own Skills folder takes precedence, followed by Skills supplied by plugins, then those bundled with the app.

## Distributing Skills with plugins

A plugin can include a `skills/` directory in its own folder. Each subfolder is a Skill, available when the plugin is enabled and gone when it is disabled. A plugin containing only Skills needs just `package.json` and `skills/`. It can omit `index.js`.

## Bundled Skills

StarBench comes with two built-in Skills ([`skills/`](../skills)). They are always available, require no installation, and are marked **Built-in** (内置) in Settings → Skills (设置 → Skills).

- `create-skill` helps you write a Skill.
- `create-plugin` helps you write a StarBench plugin.

Both know the format StarBench reads. They put the finished folder in your workspace and tell you where to install it. To change how one works, place a Skill of the same name in your own Skills folder. StarBench uses your copy. You can copy the bundled version from `resources\skills` in the installation directory and edit it.

## Security notes

The body of a Skill contains instructions for the model. A Skill of unknown origin could get the model to do things you do not want it to do, and its scripts are just ordinary programs. Read it before installing it. A Skill gives the model no extra permissions: whether StarBench asks before the model runs commands or changes files still depends on the conversation's permission mode. For example, Workspace edits (工作区内修改) writes files without asking, and in Full access (完全权限) neither is asked about. See [Permission modes and trusted folders](../README.en.md#permission-modes-and-trusted-folders) in the README. If you choose “Don't ask again in this conversation” (本次会话不再询问) in an approval dialog, subsequent operations of that type in the conversation proceed without asking.
