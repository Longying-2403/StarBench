# StarBench · Rust Experiments

[简体中文](README.md) · **English** · [Desktop downloads and user guide](https://github.com/Longying-2403/StarBench/blob/main/README.en.md)

StarBench is a desktop AI coding assistant. The `rust` branch explores where Rust fits in StarBench. It includes results from the GPUI chat reader and Bridge experiments. We'll add prototype code in stages.

## GPUI chat interface

We built a standalone Windows chat reader with Rust and GPUI. The prototype simulates responses and tool requests locally without connecting to a model or running tools.

- **Streaming responses** — Scroll back and select text across paragraphs, code blocks, and tables as a response streams in. New text won’t pull you to the bottom. Select “Back to latest” to follow the response again.
- **Two windows** — Keep one window on a section of code while the other follows the latest text. Each window keeps its own font size, selection, and reading position. The first valid decision on a tool request applies to both windows, even after a reconnect.
- **Keyboard and screen readers** — Use `F6` and `Shift+F6` to jump between headings, `Tab` to move between actions on pending requests, and `Enter` to submit a choice. Screen readers can access offscreen text through Windows UI Automation.

Round 21 used a fixed 2,000-line code sample. After a cache change, the number of lines needing a second layout pass when scrolling back and forth fell from 220 to **0** in all six runs. In round 22, incremental updates for static code reduced the average number of nodes sent to Windows UI Automation from 108 to 35 per update. Full-text reads still occasionally required a retry. Further tests will check whether CPU usage stays below 50% of one logical core.

[Performance brief](docs/rust/gpui/ROUND20-SUMMARY.md) · [Rounds 1–20](docs/rust/gpui/ROUND20-FULL.md) · [Round 21 · Caching](docs/rust/gpui/ROUND21.md) · [Round 22 · Accessibility and rendering](docs/rust/gpui/ROUND22.md) (reports in Chinese)

## Bridge · Phone and desktop

Bridge lets a phone start a chat through the desktop app. Rust handles connections, validates requests, and stores conversations and attachments on the computer.

- **Reconnect and resume** — If a receipt goes missing, the phone can reconnect and read the original turn. Resubmitting the same request counts as one turn. Stopping generation preserves the text already saved.
- **Device isolation** — Two phones can use the same conversation ID without affecting each other’s records. Revoking access on the desktop stays in effect after a restart.
- **Uploads and recovery** — Attachments upload in chunks. Tests interrupted the desktop worker at five points and verified that saved answers and attachments survived a restart while incomplete uploads were cleared.

On Windows, the Debug and Release builds each passed **647 storage tests, 88 listener tests, and 51 Android regression and interoperability tests**. Listener tests ran over loopback. The Android and desktop test processes exchanged messages over standard input and output using a mock model. Testing with a physical phone over a live network is still pending.

[Bridge offline test report (Chinese)](docs/rust/bridge/REPORT.md)

---

**Desktop documentation** ·
<a name="permission-modes-and-trusted-folders" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#permission-modes-and-trusted-folders">Permissions</a> ·
<a name="security-notes" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#security-notes">Security notes</a> ·
<a name="other-precautions" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#other-precautions">Other precautions</a> ·
<a name="development" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#development">Development</a> ·
<a name="packaging-a-standalone-app" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#packaging-a-standalone-app">Packaging</a> ·
<a name="not-yet-implemented" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#not-yet-implemented">Limitations</a> ·
[License](LICENSE)
