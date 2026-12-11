# 安全策略 · Security policy

[简体中文](#简体中文) · [English](#english)

<a name="安全策略"></a>

## 简体中文

### 支持的版本

StarBench 还在 Beta 阶段。安全问题只在最新的修订版里修复：修好的代码随下一个修订版推送到 `main`，旧的修订版不单独打补丁。你用的修订号在"设置 → 关于"里（例如 0.1.0-r.16）。

已知的安全问题，包括已经修好的，都列在 [KNOWN_ISSUES.md](KNOWN_ISSUES.md) 里：每一条影响哪些版本、在哪个版本修好。

### 报告安全问题

请用[私密漏洞报告](https://github.com/Longying-2403/StarBench/security/advisories/new)告诉作者，只有作者看得到。请不要开公开的 issue，也不要在别的公开地方贴出细节。

报告里请尽量写上：

- 版本（"设置 → 关于"里的修订号）、安装方式（安装版、免安装版或从源码运行）和系统
- 问题是什么，怎么重现：最少的步骤，需要的话附上能重现问题的文件或文件夹
- 会造成什么影响：例如文件或网页里藏的指令能让模型做到什么，哪一步没有经过你的确认
- 你知道的临时解决办法

请不要附上真实的 API Key、登录令牌或别人的数据。需要示例时用假的，写成一看就不是真的样子。

### 之后会怎样

StarBench 由作者个人维护，没有固定的回复时间。确认是问题之后：

- 在 [KNOWN_ISSUES.md](KNOWN_ISSUES.md) 里登记一个编号，写明等级、发现的版本、影响和临时解决方案。还没修好的问题只写影响和临时解决方案，不写怎么利用。
- 修好之后，在那一条标上修复它的版本，README 顶部的提示也跟着改。

### 哪些算安全问题

算：

- 没有经过你确认就执行了命令或写了文件，或者权限模式没有按 README 写的那样起作用
- 文件工具读写到了工作文件夹以外
- API Key、ChatGPT 登录信息或对话内容被发到了你没有配置的地方
- 文件、网页或搜索结果里藏的指令（提示注入）绕过了确认框和权限模式，或者不经确认就让应用打开网页、加载网络图片
- Google 搜索建议这类放在隔离框里显示的内容跑出了隔离框

不算，这些是设计如此，写在 README 的[其他须知](README.md#其他须知)里：

- 模型照着文件或网页里的指令去做，但每一步都按权限模式问过你
- 你允许执行的命令能做你的账户能做的任何事；"完全权限"下所有命令都不再询问；"工作区内修改"不会为项目脚本（例如 `package.json` 的 scripts）先问
- 插件拥有完整权限；Skill 和 MCP 服务器做什么由它们自己决定
- 以你的身份运行的程序能解密保存的密钥
- 你配置的模型服务能看到你发给它的内容，包括工作文件夹的完整路径

<a name="security-policy"></a>

## English

### Supported versions

StarBench is in beta. Security fixes go into the latest revision only. The author pushes the fix to `main` with the next revision. Older revisions do not receive separate patches. Find your revision number in Settings → About (设置 → 关于), for example 0.1.0-r.16.

[KNOWN_ISSUES.md](KNOWN_ISSUES.md#english) lists known security issues, including those already fixed. Each entry gives the affected versions and the version containing the fix.

### Reporting a security issue

Use [private vulnerability reporting](https://github.com/Longying-2403/StarBench/security/advisories/new) to contact the author. Only the author can see your report. Please do not open a public issue or post details anywhere else in public.

Please include as much of the following as you can.

- Your version (the revision number in Settings → About), how you installed it (installer, portable build, or source), and your operating system.
- What went wrong and the minimum steps needed to reproduce it. If necessary, attach a file or folder that demonstrates the problem.
- The impact. For example, describe what instructions hidden in a file or web page could make the model do and which step proceeded without your approval.
- Any workaround you know of.

Please do not attach real API keys, sign-in tokens, or other people's data. Use obviously fictitious values when you need an example.

### What happens next

The author maintains StarBench individually and has no fixed response time. Once an issue is confirmed, the author takes the following steps.

- Assign it an ID in [KNOWN_ISSUES.md](KNOWN_ISSUES.md#english) and record its severity, the version in which it was found, its impact, and its workaround. For an unfixed issue, the entry describes only its impact and workaround, not how to exploit it.
- After fixing it, mark the entry with the revision that contains the fix and update the notice at the top of the README.

### What counts as a security issue

The following count as security issues.

- A command runs or a file is written without your approval, or a permission mode behaves differently from its description in the README.
- A file tool reads or writes outside the workspace folder.
- An API key, ChatGPT sign-in information, or conversation content is sent to a destination you did not configure.
- Instructions hidden in a file, web page, or search result (prompt injection) bypass approval dialogs and permission modes, or make the app open a web page or load a remote image without approval.
- Content displayed in an isolated frame, such as Google Search suggestions, escapes that frame.

The following behaviors are by design and are documented under [Other precautions](README.en.md#other-precautions).

- The model follows instructions from a file or web page, and asks you at each step as required by your permission mode.
- A command you allow can do anything your account can do. Full access (完全权限) runs every command without asking. Workspace edits (工作区内修改) allows project scripts, such as scripts in `package.json`, to be edited without asking first.
- Plugins have full permissions. What Skills and MCP servers do is up to them.
- A program running as you can decrypt the stored keys.
- The model provider you configure can see what you send it, including the full path of the workspace folder.
