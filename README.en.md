# StarBench · Rust Experiments

[简体中文](README.md) · **English** · [Desktop downloads and user guide](https://github.com/Longying-2403/StarBench/blob/main/README.en.md)

StarBench is a desktop AI coding assistant. The `rust` branch explores where Rust fits in StarBench. We'll add prototypes and test reports as we go.

## GPUI chat interface

In the Windows reader prototype, two windows can show the same simulated response as it streams in. You can scroll back to read code in one window while the other follows the latest text. Performance tests track repeated layout of long code blocks and CPU usage with Windows UI Automation active.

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
