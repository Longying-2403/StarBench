[简体中文](SECURITY.md) · **English**

# Security policy

## Supported versions

StarBench is in beta. Security fixes go into the latest revision only. The author pushes the fix to `main` with the next revision. Older revisions do not receive separate patches. Find your revision number in Settings → About (设置 → 关于), for example 0.1.0-r.14.

[KNOWN_ISSUES.en.md](KNOWN_ISSUES.en.md) lists known security issues, including those already fixed. Each entry gives the affected versions and the version containing the fix.

## Reporting a security issue

Use [private vulnerability reporting](https://github.com/Longying-2403/StarBench/security/advisories/new) to contact the author. Only the author can see your report. Please do not open a public issue or post details anywhere else in public.

Please include as much of the following as you can.

- Your version (the revision number in Settings → About), how you installed it (installer, portable build, or source), and your operating system.
- What went wrong and the minimum steps needed to reproduce it. If necessary, attach a file or folder that demonstrates the problem.
- The impact. For example, describe what instructions hidden in a file or web page could make the model do and which step proceeded without your approval.
- Any workaround you know of.

Please do not attach real API keys, sign-in tokens, or other people's data. Use obviously fictitious values when you need an example.

## What happens next

The author maintains StarBench individually and has no fixed response time. Once an issue is confirmed, the author takes the following steps.

- Assign it an ID in [KNOWN_ISSUES.en.md](KNOWN_ISSUES.en.md) and record its severity, the version in which it was found, its impact, and its workaround. For an unfixed issue, the entry describes only its impact and workaround, not how to exploit it.
- After fixing it, mark the entry with the revision that contains the fix and update the notice at the top of the README.

## What counts as a security issue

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
