# StarBench 路线图 · Roadmap

[简体中文](#简体中文) · [English](#english)

<a name="路线图"></a>

## 简体中文

StarBench 接下来打算做什么，先做哪些。

这里只写方向，不写日期。顺序可能会变，有的最后也可能不做。做好并发布的功能会从这里拿掉，写进[更新日志](CHANGELOG.md)。

最后更新：2026-12-26

### 正在做

- **Windows 代码签名。** 现有的版本都还没有签名，所以第一次运行时 Windows 会提醒，见 README 的[打包成独立应用](README.md#打包成独立应用)。
- **手机版。** 让界面适合手机屏幕，在手机上也能看对话、发消息。仓库是 [StarBench-Mobile](https://github.com/Longying-2403/StarBench-Mobile)，目前还没有可以下载的版本。

### 接下来

- **对话之间互相沟通。** 现在每个对话各做各的。以后一个对话可以把消息或结果交给另一个对话。
- **子代理。** 一个对话当主管，把任务分给几个在后台工作的子代理，做完再把结果收回来。
- **自动下载新版本。** 等代码签名做好以后再做，默认关闭。打开以后，应用会在后台下载新版本，下载好了提醒你，什么时候安装由你决定。

### 以后再看

这些还没有排时间，有的还没想好怎么做。

- 远程操控：用手机或另一台电脑，操作自己电脑上的 StarBench。这等于让别的设备在你的电脑上执行命令，要先想好怎么保证安全
- 手机提醒：一轮做完，或者有操作在等你允许时，在手机上通知你
- 让只能收到文件位置的模型，也能读到 Word 和 PDF 里的文字和图片（[Issue #5](https://github.com/Longying-2403/StarBench/issues/5)）
- 让插件触发一轮回答（[Issue #3](https://github.com/Longying-2403/StarBench/issues/3)），要先想好怎么限制
- 多带几个内置 Skill，例如写提交说明、审查代码、排查错误
- MCP 服务器的 OAuth 登录
- macOS 和 Linux 的安装包

现在还有哪些限制，见 README 的[尚未实现](README.md#尚未实现)。

### 提建议

想要别的功能，或者觉得哪一项该先做，可以[新建一个 Issue](https://github.com/Longying-2403/StarBench/issues/new/choose)，选"功能建议"。

<a name="roadmap"></a>

## English

What StarBench plans to do next, and what comes first.

This page gives direction, not dates. The order may change, and some items may never be built. Once a feature is finished and released, it moves from here to the [changelog](CHANGELOG.md#english).

Last updated: 2026-12-26

### In progress

- **Code signing for Windows.** No version is signed so far, so Windows shows a warning on first launch. See [Packaging a standalone app](README.en.md#packaging-a-standalone-app) in the README.
- **A phone version.** An interface that fits phone screens, for reading conversations and sending messages. Its repository is [StarBench-Mobile](https://github.com/Longying-2403/StarBench-Mobile). There is nothing to download yet.

### Next

- **Conversations that can talk to each other.** Today each conversation works on its own. Later, one conversation will be able to pass messages or results to another.
- **Subagents.** One conversation acts as a supervisor. It hands tasks to several subagents working in the background and collects their results.
- **Automatic download of new versions.** This comes after code signing and will be off by default. When you turn it on, StarBench downloads new versions in the background and tells you when one is ready. You decide when to install it.

### Later

Nothing here is scheduled. For some items, how to do them is still open.

- Remote control: use a phone or another computer to operate StarBench on your own computer. This lets another device run commands on your computer, so security has to be worked out first.
- Phone notifications when a turn ends or an action is waiting for your approval.
- Let models that receive only a file's location read the text and pictures in Word and PDF files ([issue #5](https://github.com/Longying-2403/StarBench/issues/5)).
- Let plugins start a reply ([issue #3](https://github.com/Longying-2403/StarBench/issues/3)). The limits need to be worked out first.
- More built-in Skills, such as writing commit messages, reviewing code, and debugging.
- OAuth sign-in for MCP servers.
- Installers for macOS and Linux.

For current limitations, see [Not yet implemented](README.en.md#not-yet-implemented) in the README.

### Suggestions

To ask for another feature or say which item should come first, [open an issue](https://github.com/Longying-2403/StarBench/issues/new/choose) and choose “功能建议 / Feature request”.
