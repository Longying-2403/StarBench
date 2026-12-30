# StarBench · Rust 可行性验证

**简体中文** · [English](README.en.md) · [桌面版下载与使用](https://github.com/Longying-2403/StarBench/blob/main/README.md)

StarBench 是一款桌面 AI 编程助手。`rust` 分支用来验证哪些功能适合用 Rust 实现。原型代码和测试报告会分批加入。

## GPUI · 对话界面

我们用 Rust 和 GPUI 做了一个独立的 Windows 对话阅读器。原型在本地模拟回答和工具请求，不连接模型，也不执行工具。

- **流式阅读**　回答还在生成时，你可以向上回看，跨正文、代码块和表格选取文字。新内容不会把你拉回底部，点击「回到最新」就能继续跟随。
- **双窗同步**　一个窗口可以停在代码中间，另一个继续显示最新回答。两窗各自保留字号、选区和阅读位置。对同一项工具请求，两窗只接受第一次有效选择，重连后也会显示相同的结果。
- **键盘与读屏**　用 `F6` 和 `Shift+F6` 在标题间跳转，用 `Tab` 切换待确认的操作，按回车提交选择。读屏软件可以通过 Windows UI Automation 读取屏幕外的正文。

第 21 轮测试使用固定的 2,000 行代码样本。向上回看再向下滚动时，阅读器原本每次都要重新排版 220 行代码。改进缓存后，6 次测试中需要重新排版的代码均为 **0 行**。启用读屏接口后，滚动期间阅读器进程的平均 CPU 占用仍达一个逻辑核心的 53.55%，高于 50% 的目标。

## Bridge · 手机与桌面端通信

Bridge 用 Rust 处理手机请求和本地存储。在使用模拟模型的离线联测中，Android 客户端断线后能续读已保存的回答，重复提交同一请求也只计一轮。真机联网仍待验证。

---

**桌面版文档** ·
<a name="权限模式和信任文件夹" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#权限模式和信任文件夹">权限与信任</a> ·
<a name="安全须知" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#安全须知">安全须知</a> ·
<a name="其他须知" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#其他须知">其他须知</a> ·
<a name="开发" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#开发">开发</a> ·
<a name="打包成独立应用" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#打包成独立应用">打包</a> ·
<a name="尚未实现" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#尚未实现">当前限制</a> ·
[许可证](LICENSE)
