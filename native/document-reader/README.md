# Windows 本地文档读取试验 / Local document reader for Windows

[English](#english) · [Issue #5](https://github.com/Longying-2403/StarBench/issues/5)

仅供 Windows x64 的源码开发版试用。请先用随附的合成文件或你信任的文件测试。默认开发命令和发行包不启用读取程序。

## 试用

从仓库根目录安装应用依赖，使用 Rust MSVC 工具链。首次构建需要获取 Cargo.lock 里的依赖。

```powershell
npm.cmd install
npm.cmd run dev:documents
```

1. 在单独的测试配置中设置本地模型或 API 密钥服务，选择工作文件夹。这里不使用 ChatGPT 登录方案。
2. 用文件对话框、拖放或粘贴添加 [DOCX 或 PDF 测试文件](../../test/fixtures/documents/)。点“在本机提取”，核对目标服务、主机和模型。输入起始页或段，每次读取 1–20 个单元。扫描页可选系统已安装的简体中文、繁体中文或英文 OCR。
3. 点“读取选段”。原文或识别文字默认选中，图像需逐张勾选。换范围或点“从下一页继续”会替换当前预览和选择。点“加入选段”会在草稿中替换原附件，按发送才交给模型。保留原附件会恢复原来的发送方式，支持原生 PDF 的服务可能收到整个文件。
4. 涉及选段的对话限原服务、端点、模型和凭据版本使用。要改用别的服务，请新建对话。不能在模型回复期间插入选段。模型拒收选中的图片时，停止该次请求。
5. 关闭试验窗口，运行 `npm.cmd run dev` 即可回到正常开发版。测试数据留在 `%LOCALAPPDATA%\StarBench-Documents-Dev`。请勿用旧版本打开此目录，旧版不识别这些传送限制。

## 数据流与限制

- 主进程只保存所选文件的内存快照。单份 20 MiB，合计 64 MiB，最多 10 份，10 分钟过期。取消任务会终止本次子进程。移除或替换附件、重载窗口会释放快照。工作区读取工具不变。
- 每次请求启动一个 Rust 进程，参数只有格式、起点、数量和 OCR 语言。stdin 接收原始字节，stdout 返回 v1 JSON 和 base64 PNG。输出限制为 24 MiB。普通任务 30 秒，OCR 整批 90 秒、单次辨识 15 秒。解析器没有服务凭据，不请求外部图片。尚未实现系统级网络隔离、低权限沙箱和进程内存硬限制。
- DOCX 支持正文、表格行和内嵌 PNG/JPEG。按段关联图像，不能重建精确版面。ZIP 上限 2,000 项、展开 64 MiB，正文 XML 4 MiB。PDF 由系统按页渲染，文字层优先。只有没有文字层的页才做 OCR。暂不支持旧式 DOC、宏、加密文档、混合页局部识别和超长单元内续读。
- 每条消息沿用 10 个附件、20 万字符及每张图 4 MiB、长边 2,000 像素的上限。选段许可 10 分钟内有效。上下文预留约四分之一，未知窗口按 8,192 token 估计。选段随对话保存，发送、命名和压缩跳过请求追踪。模型工具和已启用的插件仍遵循应用原有的信任边界。

## English

This opt-in experiment runs from source on Windows x64. Use trusted files or the [synthetic fixtures](../../test/fixtures/documents/). From the repository root, install the application dependencies and run the commands above with a Rust MSVC toolchain. The first build may download dependencies pinned in Cargo.lock.

1. Choose a local model or an API key provider and a workspace in the separate test profile. ChatGPT sign-in is unsupported.
2. Pick, drop or paste a DOCX or PDF. Select **Extract locally** and check the provider, host and model. Choose a starting page or block and a count from 1 to 20. OCR uses locally installed Simplified Chinese, Traditional Chinese or English recognition languages.
3. Select **Read selection**. Text is checked by default. Images require explicit selection. Changing ranges replaces the preview and its selection. **Attach selection** replaces the original attachment in the draft. Sending delivers the chosen parts to the model. Keeping the original attachment may send the entire PDF to providers with native PDF support.
4. A chat containing excerpts is restricted to the original provider, endpoint, model and credential revision. Start a new chat to switch. Excerpts cannot be added mid-turn. A refusal of selected images stops the request.
5. Close the experimental window and use `npm run dev` for normal development. Data stays in `%LOCALAPPDATA%\StarBench-Documents-Dev`. Older builds do not enforce the destination restriction. Keep this profile separate.

### Data flow and limits

- The main process retains up to 10 in-memory snapshots, 20 MiB per source and 64 MiB total, for up to 10 minutes. Removing or replacing a file or reloading the window releases its snapshot. Cancelling stops the child process. Workspace tools are unchanged.
- One Rust process handles each request. It receives only format, starting index, count and language as arguments, raw bytes on stdin and returns v1 JSON with base64 PNGs on stdout, capped at 24 MiB. Regular jobs have 30 seconds, OCR batches 90 seconds and each recognition call 15 seconds. The reader receives no provider credentials and skips external image references. OS network isolation, a restricted process token and a hard process memory cap remain open.
- DOCX support covers body paragraphs, table rows and inline PNG/JPEG, associated by block. Layout fidelity is limited. Archives allow up to 2,000 entries, 64 MiB expanded and 4 MiB of main XML. Windows renders PDF pages. OCR runs on pages without text and on embedded images. Legacy DOC, macros, encrypted files, region OCR on mixed pages and splitting within an oversized block are unsupported.
- Messages retain the existing limits of 10 attachments, 200,000 characters per text attachment and 4 MiB and 2,000 pixels on the longest image side. Selection receipts expire in 10 minutes. The estimate reserves about a quarter of the context window and assumes 8,192 tokens when unknown. The chat saves selected parts and skips request tracing for turns, titles and compaction. The usual trust boundaries for tools and enabled plugins still apply.

## 验证 / Verification

从仓库根目录运行。第二个 Rust 测试命令需要三种 OCR 语言。没有构建 Windows 读取程序时，Node 会略过三项原生集成测试。

Run from the repository root. The second Rust test command requires all three OCR languages. Node skips three native integration tests if the Windows reader has not been built.

```powershell
npm.cmd run build:documents
cargo test --locked --release --manifest-path native/document-reader/Cargo.toml
cargo test --locked --release --manifest-path native/document-reader/Cargo.toml -- --ignored
cargo clippy --locked --release --manifest-path native/document-reader/Cargo.toml --all-targets -- -D warnings
npm.cmd run typecheck
node --test test/documents.test.ts test/attachments.test.ts test/agent.test.ts test/compaction.test.ts
npm.cmd test
npm.cmd run build
```

[DOCX 预览 / DOCX preview](../../docs/images/document-reader-docx.png) · [扫描页识别 / Scan OCR](../../docs/images/document-reader-ocr.png)
