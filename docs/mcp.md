# 使用 MCP 服务器 · Using MCP servers

[简体中文](#简体中文) · [English](#english)

<a name="使用-mcp-服务器"></a>

## 简体中文

MCP（Model Context Protocol）是给模型接入外部工具的通用协议。已经有大量现成的 MCP 服务器，配置好就能用，不需要写代码。

### 配置

打开侧栏的"插件"页，切到"MCP"标签，点"添加 MCP 服务器"：可以填"用一条命令在这台电脑上启动"或"填网址，连到别处的服务器"这两种表单，也可以选"粘贴 JSON 配置"或"直接编辑 mcp.json"。格式是各家应用通用的 `mcpServers`，其他应用里的配置可以直接粘贴过来：

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "D:/some/folder"]
    },
    "remote-example": {
      "url": "https://example.com/mcp",
      "headers": { "Authorization": "Bearer <你的令牌>" }
    }
  }
}
```

每个服务器要么有 `command`（在本机启动一个进程），要么有 `url`（连接远程服务）。

**本地进程**

- `command` — 要运行的程序：能在 PATH 里找到的名字，或者带文件夹的路径（不是完整路径的，例如 `.\start.cmd`，从 `cwd` 算起）。在 Windows 上，只写名字而 PATH 里找不到时就不启动，也不会到 `cwd` 里找同名程序；应用打开之后才装的程序，要重新启动应用才找得到。PATH 里同时有微软商店的别名（例如商店版 Python 的 `python.exe`）和同名的普通程序时，不管谁在前面，都用普通程序；要用商店版，就写完整路径。
- `args` — 命令行参数，字符串数组。
- `env` — 额外的环境变量。
- `cwd` — 工作目录。不要设成来源不明的文件夹：`npx` 会直接运行那里 `node_modules\.bin` 里的同名程序，这是它自己的做法，应用拦不住。在 Windows 上，经过 `cmd.exe` 启动的程序（包括 `npx` 这类 `.cmd` 脚本）再按名字启动别的程序时，也只在 PATH 里找，不先看这个文件夹。所以用 `cmd` 启动这个文件夹里的脚本时，要写成 `.\名字`，例如 `"command": "cmd", "args": ["/c", ".\\start.cmd"]`；只写 `start.cmd` 会说找不到，脚本里启动同一个文件夹里的另一个脚本也一样。

**远程服务**

- `url` — 以 `https://` 或 `http://` 开头的地址。带 `headers` 时，地址必须是 `https://`，或者指向本机（`localhost`）、局域网 IP 的 `http://`：请求头里通常有令牌，否则会明文经过网络，按名字找到的电脑也可能被冒充，这样的服务器不会被连接。
- `headers` — 每个请求附带的请求头，通常用来放令牌。
- `type` — 填 `"sse"` 使用旧式的 SSE 传输。省略时先尝试 Streamable HTTP，失败再退回 SSE。

**两类服务器通用**

- `disabled` — 设为 `true` 暂时停用，不必删掉配置。

配置保存在数据目录的 `mcp.json` 里。`env` 和 `headers` 里的值会像 API Key 一样用系统凭据加密后再写进去，换电脑或换 Windows 账户后需要重新填写；设置页里编辑时看到的是原文。直接改 `mcp.json` 时也可以写原文，应用下次启动或在设置页保存时会把它加密。

`mcp.json` 不是有效的 JSON 时，MCP 页只写明第几行第几列附近有错，不显示文件的内容，也不能从这一页保存，免得你手写在里面的令牌露出来；用别的编辑器改好保存以后，这一页会自己读到。

### 工具

服务器提供的工具以 `mcp__服务器名__工具名` 的形式出现，名字里不合规的字符会被替换成下划线。

工具列表可以分很多页返回，应用全部读完才使用。一个服务器最多 1000 个工具、100 页，读完整个列表最多 2 分钟；超过其中一项，或者服务器两次给出同一页作为下一页，这个服务器就算出错，它的工具一个都不使用，原因写在状态下面。

工具的说明和参数格式也有大小上限，按 token 估算：一个工具最多 16,000，一个服务器的工具加起来最多 128,000，所有 MCP 服务器加起来最多 256,000。超出的工具不提供给模型，状态下面写明是哪些。

除了"完全权限"（直接执行）和"仅可查看"（不执行），每次调用 MCP 工具前都会征求你的同意，因为工具的说明是服务器自己写的，无法据此判断它是否安全。确认框里可以选"本次会话不再询问「工具名」"，它只对这一个工具生效，重启应用后恢复询问。

插件页"连接器"标签里的连接器，底层也是 MCP 服务器，由应用代管：不在这里列出，也不能在这里改（见[连接器](connectors.md)）。这里如果有叫 `github` 的服务器（不分大小写），这个服务器照旧，GitHub 连接器不连接。

### 状态

| 状态 | 含义 |
|---|---|
| 连接中 | 正在启动进程或建立连接。第一次用 `npx` 启动时要下载，可能需要几十秒；超过 60 秒算失败。 |
| 已连接 | 可以使用，下方列出它提供的工具。 |
| 出错 | 没连上或中途断开。下方显示原因，本地进程还会附上它退出前打印的内容。 |
| 已停用 | 配置里写了 `"disabled": true`。 |

服务器断开后不会自动重连，修好问题后点"重新连接"。

### 目前的限制

- 不支持需要 OAuth 登录的远程服务器，只能用 `headers` 传令牌。
- 只使用服务器的工具，不支持 resources 和 prompts。
- 工具返回的图片和音频会被省略，只把文字交给模型。
- 服务器在运行期间增减工具时不会自动刷新，需要点"重新连接"。

<a name="using-mcp-servers"></a>

## English

MCP (Model Context Protocol) is a standard way to give models access to external tools. Many ready-made MCP servers are available. Configure one to use it without writing code.

### Configuration

Open **Plugins** (插件) in the sidebar, switch to the **MCP** tab, and select **Add MCP server** (添加 MCP 服务器). You can fill in one of two forms, **Started by a command on this computer** (用一条命令在这台电脑上启动) or **A server elsewhere, reached by its URL** (填网址，连到别处的服务器), or choose **Paste JSON configuration** (粘贴 JSON 配置) or **Edit mcp.json directly** (直接编辑 mcp.json). StarBench uses the same `mcpServers` format as other apps, so you can paste a configuration from another app directly.

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "D:/some/folder"]
    },
    "remote-example": {
      "url": "https://example.com/mcp",
      "headers": { "Authorization": "Bearer <你的令牌>" }
    }
  }
}
```

Each server has either a `command` to start a process on your computer or a `url` to connect to a remote service.

**Local process**

- `command` — The program to run: a name that can be found on PATH, or a path with a folder (a path that is not complete, such as `.\start.cmd`, is taken from `cwd`). On Windows, a bare name that cannot be found on PATH is not started, and StarBench does not look for a program of that name in `cwd`. A program installed after StarBench was opened is found only after StarBench restarts. When PATH has both a Microsoft Store alias (such as `python.exe` of the Store version of Python) and an ordinary program of the same name, the ordinary program is used, whichever comes first. To use the Store version, write its full path.
- `args` — Command-line arguments as an array of strings.
- `env` — Additional environment variables.
- `cwd` — Working directory. Do not set it to a folder of unknown origin: `npx` runs a program of the same name in that folder's `node_modules\.bin` directly. This is how `npx` itself works, and StarBench cannot prevent it. On Windows, when a program started through `cmd.exe` (including `.cmd` scripts such as `npx`) starts another program by name, it also looks only on PATH, not in this folder first. So to start a script in this folder with `cmd`, write it as `.\name`, for example `"command": "cmd", "args": ["/c", ".\\start.cmd"]`. Writing just `start.cmd` reports that it cannot be found, and the same goes for a script that starts another script in the same folder.

**Remote service**

- `url` — An address starting with `https://` or `http://`. With `headers`, the address must use `https://`, or `http://` pointing to this computer (`localhost`) or a LAN IP address. Headers usually contain tokens, which would otherwise travel over the network in plain text, and a computer reached by name could be impersonated. StarBench does not connect to a server that breaks this rule.
- `headers` — Headers included with each request, usually to carry a token.
- `type` — Set it to `"sse"` for the older SSE transport. If omitted, StarBench tries Streamable HTTP first and falls back to SSE if that fails.

**Both server types**

- `disabled` — Set to `true` to turn the server off temporarily without deleting its configuration.

StarBench saves the configuration in `mcp.json` in the data directory. It encrypts `env` and `headers` values with your operating system credentials before saving them, just as it does API keys. Re-enter them if you change computers or Windows accounts. The editor in Settings shows them in plain text. If you edit `mcp.json` directly, you can enter plain text. StarBench encrypts it the next time it starts or you save in Settings.

When `mcp.json` is not valid JSON, the MCP tab says only near which line and column the error is. It does not show the file's contents and cannot save from that tab, so that tokens you wrote in the file are not shown. Once you fix it in another editor and save it, the tab reads it by itself.

### Tools

Tools provided by a server appear as `mcp__服务器名__工具名`, where the two components are the server and tool names. Unsupported characters in a name are replaced with underscores.

A server can return its tool list in many pages, and StarBench reads all of them before using any tool. A server can have at most 1,000 tools and 100 pages, and reading the whole list can take at most 2 minutes. If a server goes over any of these limits, or gives the same page as the next page twice, it counts as failed: none of its tools are used, and the reason is shown below its status.

Tool descriptions and parameter formats also have size limits, estimated in tokens: at most 16,000 for one tool, 128,000 for the tools of one server together, and 256,000 for the tools of all MCP servers together. Tools beyond that are not offered to the model, and their names are shown below the server's status.

Except in Full access (完全权限), where MCP tools run without asking, and View only (仅可查看), where they do not run, StarBench asks for your approval before each MCP tool call, because the server supplies its own tool descriptions and StarBench cannot use them to determine whether a tool is safe. In the approval dialog you can select **Don't ask again about this tool in this conversation** (本次会话不再询问「工具名」). That choice applies only to that tool. Restarting StarBench brings the prompts back.

Connectors on the **Connectors** (连接器) tab of the Plugins page are MCP servers underneath, managed by StarBench: they are not listed here and cannot be changed here (see [Connectors](connectors.md#english)). If a server here is called `github` (in any case), that server stays as it is and the GitHub connector does not connect.

### Status

| Status | Meaning |
|---|---|
| Connecting (连接中) | Starting the process or connecting to the server. On first use, `npx` has to download the program and may take tens of seconds. The connection times out after 60 seconds. |
| Connected (已连接) | Ready to use. The available tools are listed below the status. |
| Error (出错) | The connection failed or was lost. The reason appears below. For a local process, StarBench also shows what it printed before exiting. |
| Disabled (已停用) | The configuration contains `"disabled": true`. |

StarBench does not reconnect automatically after a server disconnects. Fix the problem and select **Reconnect** (重新连接).

### Current limitations

- Remote servers that require OAuth sign-in are not supported. Tokens can be supplied only through `headers`.
- Only tools are supported. Server resources and prompts are not available.
- Image and audio tool results are omitted. Only text is passed to the model.
- If a running server adds or removes tools, the list is not refreshed automatically. Select **Reconnect** (重新连接) to refresh it.
