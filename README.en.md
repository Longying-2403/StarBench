# StarBench · Rust Experiments

[简体中文](README.md) · **English** · [Desktop downloads and user guide](https://github.com/Longying-2403/StarBench/blob/main/README.en.md)

StarBench is a desktop AI coding assistant. The `rust` branch explores where Rust fits in StarBench. We'll add prototypes and test reports as we go.

## GPUI chat interface

We built a standalone Windows chat reader with Rust and GPUI. The prototype simulates responses and tool requests locally without connecting to a model or running tools.

- **Streaming responses** — Scroll back and select text across paragraphs, code blocks, and tables as a response streams in. New text won’t pull you to the bottom. Select “Back to latest” to follow the response again.
- **Two windows** — Keep one window on a section of code while the other follows the latest text. Each window keeps its own font size, selection, and reading position. The first valid decision on a tool request applies to both windows, even after a reconnect.
- **Keyboard and screen readers** — Use `F6` and `Shift+F6` to jump between headings, `Tab` to move between actions on pending requests, and `Enter` to submit a choice. Screen readers can access offscreen text through Windows UI Automation.

Round 21 used a fixed 2,000-line code sample. With the old cache, scrolling up and back down triggered a second layout pass for 220 lines. With the new cache, **0 lines** needed a second pass in all six runs. With Windows UI Automation active, the reader still averaged 53.55% of one logical CPU core while scrolling, above the 50% target.

## Bridge · Phone and desktop

Bridge uses Rust to handle requests from phones and store conversations locally. In offline tests with a mock model, the Android client could resume reading a saved response after reconnecting. Resubmitting the same request counted as one turn. Tests with a physical phone over a live network are still pending.

---

**Desktop documentation** ·
<a name="permission-modes-and-trusted-folders" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#permission-modes-and-trusted-folders">Permissions</a> ·
<a name="security-notes" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#security-notes">Security notes</a> ·
<a name="other-precautions" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#other-precautions">Other precautions</a> ·
<a name="development" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#development">Development</a> ·
<a name="packaging-a-standalone-app" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#packaging-a-standalone-app">Packaging</a> ·
<a name="not-yet-implemented" href="https://github.com/Longying-2403/StarBench/blob/main/README.en.md#not-yet-implemented">Limitations</a> ·
[License](LICENSE)
