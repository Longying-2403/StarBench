# StarBench · Rust 可行性验证

**简体中文** · [English](README.en.md) · [桌面版下载与使用](https://github.com/Longying-2403/StarBench/blob/main/README.md)

StarBench 是一款桌面 AI 编程助手。`rust` 分支用来验证哪些功能适合用 Rust 实现。原型代码和测试报告会分批加入。

## GPUI · 对话界面

在 Windows 阅读器原型中，两个窗口可以同时显示一条模拟回答。回答还在生成时，你可以在一个窗口回看代码，让另一个窗口跟随最新内容。性能测试关注长代码块的重复排版和启用读屏接口后的 CPU 占用。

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
