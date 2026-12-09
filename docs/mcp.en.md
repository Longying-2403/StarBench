[简体中文](mcp.md) · **English**

# Using MCP servers

MCP (Model Context Protocol) is a standard way to give models access to external tools. Many ready-made MCP servers are available. Configure one to use it without writing code.

## Configuration

Open Settings → MCP (设置 → MCP), enter the configuration in the editor, and select **Save and connect** (保存并连接). StarBench uses the same `mcpServers` format as other apps, so you can paste a configuration from another app directly.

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

| Field | Used for | Description |
|---|---|---|
| `command` | Local process | The program to run. It must be available on PATH. |
| `args` | Local process | Command-line arguments as an array of strings. |
| `env` | Local process | Additional environment variables. |
| `cwd` | Local process | Working directory. |
| `url` | Remote service | An address starting with `https://` or `http://`. With `headers`, the address must use `https://`, or `http://` pointing to this computer (`localhost`) or a LAN IP address. Headers usually contain tokens, which would otherwise travel over the network in plain text, and a computer reached by name could be impersonated. StarBench does not connect to a server that breaks this rule. |
| `headers` | Remote service | Headers included with each request, usually to carry a token. |
| `type` | Remote service | Set it to `"sse"` for the older SSE transport. If omitted, StarBench tries Streamable HTTP first and falls back to SSE if that fails. |
| `disabled` | Both | Set to `true` to turn the server off temporarily without deleting its configuration. |

StarBench saves the configuration in `mcp.json` in the data directory. It encrypts `env` and `headers` values with your operating system credentials before saving them, just as it does API keys. Re-enter them if you change computers or Windows accounts. The editor in Settings shows them in plain text. If you edit `mcp.json` directly, you can enter plain text. StarBench encrypts it the next time it starts or you save in Settings.

## Tools

Tools provided by a server appear as `mcp__服务器名__工具名`, where the two components are the server and tool names. Unsupported characters in a name are replaced with underscores.

Except in Full access (完全权限), where MCP tools run without asking, and View only (仅可查看), where they do not run, StarBench asks for your approval before each MCP tool call, because the server supplies its own tool descriptions and StarBench cannot use them to determine whether a tool is safe. In the approval dialog you can select **Don't ask again about this tool in this conversation** (本次会话不再询问「工具名」). That choice applies only to that tool. Restarting StarBench brings the prompts back.

## Status

| Status | Meaning |
|---|---|
| Connecting (连接中) | Starting the process or connecting to the server. On first use, `npx` has to download the program and may take tens of seconds. The connection times out after 60 seconds. |
| Connected (已连接) | Ready to use. The available tools are listed below the status. |
| Error (出错) | The connection failed or was lost. The reason appears below. For a local process, StarBench also shows what it printed before exiting. |
| Disabled (已停用) | The configuration contains `"disabled": true`. |

StarBench does not reconnect automatically after a server disconnects. Fix the problem and select **Reconnect** (重新连接).

## Current limitations

- Remote servers that require OAuth sign-in are not supported. Tokens can be supplied only through `headers`.
- Only tools are supported. Server resources and prompts are not available.
- Image and audio tool results are omitted. Only text is passed to the model.
- If a running server adds or removes tools, the list is not refreshed automatically. Select **Reconnect** (重新连接) to refresh it.
