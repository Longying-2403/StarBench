# StarBench · Rust 可行性验证

**简体中文** · [English](README.en.md) · [桌面版下载与使用](https://github.com/Longying-2403/StarBench/blob/main/README.md)

StarBench 是一款桌面 AI 编程助手。`rust` 分支用来验证哪些功能适合用 Rust 实现。这里收录了 GPUI 对话阅读器和 Bridge 的实验结果，原型代码会分批加入。

## GPUI · 对话界面

我们用 Rust 和 GPUI 做了一个独立的 Windows 对话阅读器。原型在本地模拟回答和工具请求，不连接模型，也不执行工具。

- **流式阅读**　回答还在生成时，你可以向上回看，跨正文、代码块和表格选取文字。新内容不会把你拉回底部，点击「回到最新」就能继续跟随。
- **双窗同步**　一个窗口可以停在代码中间，另一个继续显示最新回答。两窗各自保留字号、选区和阅读位置。对同一项工具请求，两窗只接受第一次有效选择，重连后也会显示相同的结果。
- **键盘与读屏**　用 `F6` 和 `Shift+F6` 在标题间跳转，用 `Tab` 切换待确认的操作，按回车提交选择。读屏软件可以通过 Windows UI Automation 读取屏幕外的正文。

第 21 轮在固定的 2,000 行代码样本上测试往返滚动。改进缓存后，回看时需要重新排版的代码从 220 行降至 **0 行**，6 次测试结果一致。第 22 轮对静态代码启用增量更新后，读屏接口每次接收的节点平均从 108 个降至 35 个。全文读取偶尔仍需重试，CPU 占用能否稳定低于一个逻辑核心的 50% 还需复测。

[性能简报](docs/rust/gpui/ROUND20-SUMMARY.md) · [第 1–20 轮完整评测](docs/rust/gpui/ROUND20-FULL.md) · [第 21 轮缓存实验](docs/rust/gpui/ROUND21.md) · [第 22 轮读屏与绘制](docs/rust/gpui/ROUND22.md)

## Bridge · 手机与桌面端通信

Bridge 让手机通过桌面端发起对话。桌面端用 Rust 处理连接、校验请求，并把对话和附件保存在本机。

- **断线续读**　手机没收到发送回执时，重连后会查询原来那一轮。同一轮的相同内容重复提交也只计一次，停止生成后仍能回看已保存的文字。
- **设备隔离**　即使两台手机使用相同的对话编号，各自的记录也互不影响。在电脑上撤销某台手机的权限后，重启桌面端也不会恢复授权。
- **附件与恢复**　附件分块上传。测试在五个时点中断桌面工作进程，确认重开后能找回已保存的回答和附件，未传完的文件会被清理。

Windows 离线测试中，Debug 和 Release 各通过 **647 项存储测试、88 项监听测试、51 项 Android 回归与双端测试**。监听测试使用本机回环，双端联测使用进程间通信和模拟模型。真机联网仍待验证。

[Bridge 离线测试报告](docs/rust/bridge/REPORT.md)

---

**桌面版文档** ·
<a name="权限模式和信任文件夹" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#权限模式和信任文件夹">权限与信任</a> ·
<a name="安全须知" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#安全须知">安全须知</a> ·
<a name="其他须知" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#其他须知">其他须知</a> ·
<a name="开发" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#开发">开发</a> ·
<a name="打包成独立应用" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#打包成独立应用">打包</a> ·
<a name="尚未实现" href="https://github.com/Longying-2403/StarBench/blob/main/README.md#尚未实现">当前限制</a> ·
[许可证](LICENSE)
