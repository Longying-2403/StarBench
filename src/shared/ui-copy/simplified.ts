// 简体中文 for texts whose original wording is English. The other tables give every text in
// 繁體中文 and in English; a text first written in English is its own key there, so a reader of
// 简体中文 was shown the English sentence. A row here gives such a text its 简体中文 wording.
// Only a person gets these (ui-text.ts): what goes to a model, into a log or into a file is the
// original wording, to the letter. Each key is one of the other tables', written in English, and
// its wording here takes the same values ({0}, {1}) and means the same as the other two do.
import type { UiKey } from '../ui-text.ts'

export const simplified: readonly (readonly [UiKey, string])[] = [
  // Why an MCP server does not work (mcp.ts).
  [
    "Headers are only sent over https://, or over http:// to this computer or to a local-network IP address: they usually carry a token, and a name could be answered for by another machine. Change the address to https://, or write the server's IP address.",
    '请求头里通常带着令牌，所以只通过 https:// 发送，或者通过 http:// 发往这台电脑或局域网里的 IP 地址；写的是名字时，别的机器可能冒名应答。请把网址改成 https://，或者直接写服务器的 IP 地址。'
  ],
  [
    '"{0}" was not found in PATH. Install it, or write its full path as "command". If it was installed while StarBench was open, start StarBench again.',
    '在 PATH 里找不到“{0}”。请先安装它，或者在 "command" 里写它的完整路径。如果是在 StarBench 开着的时候安装的，请重新启动 StarBench。'
  ],
  ['{0} must be an object whose values are strings', '{0} 必须是一个对象，里面的每个值都必须是字符串'],
  ['The configuration must be an object with an "mcpServers" object', '配置必须是一个对象，里面要有 "mcpServers" 对象'],
  ['Server names must not be empty', '服务器的名字不能是空的'],
  ['{0} must be an object', '{0} 必须是一个对象'],
  ['{0} needs either "command" or "url"', '{0} 需要 "command" 或 "url"，两样只写一样'],
  ['{0}: "url" must start with http:// or https://', '{0} 的 "url" 必须以 http:// 或 https:// 开头'],
  ['{0}: "args" must be an array of strings', '{0} 的 "args" 必须是字符串数组'],
  ['{0}: "cwd" must be a string', '{0} 的 "cwd" 必须是字符串'],
  ['The server did not finish its list of tools within {0} seconds.', '服务器没有在 {0} 秒内列完它的工具。'],
  ['The server lists more than {0} tools.', '服务器列出的工具超过 {0} 个。'],
  ["The server's list of tools does not end: it named the same next page twice.", '服务器列工具列不完：它两次说了同一个下一页。'],
  ["The server's list of tools has more than {0} pages.", '服务器列出的工具超过 {0} 页。'],
  ['Nothing was given to open sealed values with', '没有提供用来解开已加密的值的办法'],
  [
    'The value of "{0}" was saved on another computer or by another Windows user and cannot be read here. Enter it again on the MCP tab of the Plugins page.',
    '“{0}”的值是在另一台电脑上，或者由另一个 Windows 用户保存的，在这里读不出来。请在“插件”页的 MCP 里重新填写。'
  ],
  ['Connection closed', '连接已关闭'],
  ['Skipped tools: {0}', '跳过了这些工具：{0}'],
  // A service sent the request on elsewhere (providers/redirect.ts, chatgpt/oauth.ts).
  [
    'The service sent the request on to {0} (HTTP {1}). StarBench does not follow it there with the API key; if that is the right address, enter it in Settings.',
    '服务把请求转到了 {0}（HTTP {1}）。StarBench 不会带着 API Key 跟过去；如果那才是正确的地址，请在设置里填写它。'
  ],
  [
    'The service sent the request on elsewhere (HTTP {0}). StarBench does not follow it there with the API key; if that is the right address, enter it in Settings.',
    '服务把请求转到了别的地方（HTTP {0}）。StarBench 不会带着 API Key 跟过去；如果那才是正确的地址，请在设置里填写它。'
  ],
  ['The sign-in service sent the request on to {0}. StarBench does not follow it there.', '登录服务把请求转到了 {0}。StarBench 不会跟过去。'],
  ['The sign-in service sent the request on elsewhere. StarBench does not follow it there.', '登录服务把请求转到了别的地方。StarBench 不会跟过去。'],
  // Why the models of a service cannot be listed (index.ts).
  ['This provider has no API key or sign-in yet.', '这个服务还没有填写 API Key，也没有登录。']
]
