# 已知问题 · Known issues

[简体中文](#简体中文) · [English](#english)

<a name="已知问题"></a>

## 简体中文

StarBench 已知的安全问题和 bug，修好的也留在这里。最后一次更新是 2026-11-27，对应 0.1.0-r.14。

- 新发现的安全问题，请用[私密漏洞报告](https://github.com/Longying-2403/StarBench/security/advisories/new)告诉作者，只有作者看得到；请不要开公开的 issue。
- 一般 bug 请[开 issue](https://github.com/Longying-2403/StarBench/issues/new/choose)。

### 一览

| 编号 | 等级 | 类别 | 发现版本 | 问题 | 已解决 |
|:---:|:---:|:---:|:---:|---|:---:|
| S1 | **High** | 安全 | 0.1.0-r.8 | [工作文件夹里的同名程序会代替系统的 PowerShell 运行](#s1-工作文件夹里的同名程序会代替系统的-powershell-运行) | ✓ 0.1.0-r.9 |
| S2 | **Medium** | 安全 | 0.1.0-r.8 | [链接可以越过工作文件夹的边界](#s2-链接可以越过工作文件夹的边界) | ✓ 0.1.0-r.9 |
| S3 | **Medium** | 安全 | 0.1.0-r.8 | [命令里看不见的字符能伪装确认框里的命令](#s3-命令里看不见的字符能伪装确认框里的命令) | ✓ 0.1.0-r.9 |
| S4 | Low | 安全 | 0.1.0-r.8 | [打包版没有拦住窗口跳转到别的页面](#s4-打包版没有拦住窗口跳转到别的页面) | ✓ 0.1.0-r.9 |
| S5 | Low | 安全 | 0.1.0-r.8 | [改了服务地址，已保存的 API Key 会跟着发往新地址](#s5-改了服务地址已保存的-api-key-会跟着发往新地址) | ✓ 0.1.0-r.9 |
| S6 | Low | 安全 | 0.1.0-r.8 | [点文件链接会直接打开网页、SVG、Office 文档和 RTF](#s6-点文件链接会直接打开网页svgoffice-文档和-rtf) | ✓ 0.1.0-r.9 |
| S7 | Low | 安全 | 0.1.0-r.8 | [带请求头的远程 MCP 服务器可以用外网的 `http://`](#s7-带请求头的远程-mcp-服务器可以用外网的-http) | ✓ 0.1.0-r.9 |
| S8 | Low | 安全 | 0.1.0-r.8 | [回答里的链接看不到真实网址](#s8-回答里的链接看不到真实网址) | ✓ 0.1.0-r.9 |
| S9 | Low | 安全 | 0.1.0-r.8 | [MCP 配置里的令牌以明文保存](#s9-mcp-配置里的令牌以明文保存) | ✓ 0.1.0-r.9 |
| S10 | **Medium** | 安全 | 0.1.0-r.11 | ["工作区内修改"模式能被用来间接执行命令](#s10-工作区内修改模式能被用来间接执行命令) | ✓ 0.1.0-r.12 |
| S11 | **Medium** | 安全 | 0.1.0-r.11 | [文件或网页里藏的指令能让模型写下全局记忆](#s11-文件或网页里藏的指令能让模型写下全局记忆) | ✓ 0.1.0-r.12 |
| S12 | Low | 安全 | 0.1.0-r.11 | [模型能改写、删除你自己写的记忆](#s12-模型能改写删除你自己写的记忆) | ✓ 0.1.0-r.12 |
| S13 | Low | 安全 | 0.1.0-r.11 | [写入记忆前的敏感资料识别有漏网](#s13-写入记忆前的敏感资料识别有漏网) | ✓ 0.1.0-r.12 |
| S14 | Low | 安全 | 0.1.0-r.11 | [Gemini 格式：API Key 会跟着重定向发到别的地址](#s14-gemini-格式api-key-会跟着重定向发到别的地址) | ✓ 0.1.0-r.12 |
| S15 | Low | 安全 | 0.1.0-r.11 | [Gemini 格式：搜索建议会自动加载网络图片](#s15-gemini-格式搜索建议会自动加载网络图片) | ✓ 0.1.0-r.12 |
| S16 | Low | 安全 | 0.1.0-r.11 | [搜索结果的网页标题被当成模型自己说过的话](#s16-搜索结果的网页标题被当成模型自己说过的话) | ✓ 0.1.0-r.12 |
| S17 | Low | 安全 | 0.1.0-r.11 | [切换权限模式有时没有生效](#s17-切换权限模式有时没有生效) | ✓ 0.1.0-r.12 |
| S18 | Low | 隐私 | 0.1.0-r.11 | [删除运行中的会话后，会话又被写回](#s18-删除运行中的会话后会话又被写回) | ✓ 0.1.0-r.12 |
| B19 | Low | Bug | 0.1.0-r.11 | [确认框开着时删除会话或登出 ChatGPT，这一轮不会结束](#b19-确认框开着时删除会话或登出-chatgpt这一轮不会结束) | ✓ 0.1.0-r.12 |
| B20 | Low | Bug | 0.1.0-r.11 | [带图片的对话，每一步都整份重写会话文件](#b20-带图片的对话每一步都整份重写会话文件) | ✓ 0.1.0-r.12 |
| B21 | Low | Bug | 0.1.0-r.11 | [撤销同一条记忆的两次改动，顺序不对时结果会错](#b21-撤销同一条记忆的两次改动顺序不对时结果会错) | ✓ 0.1.0-r.12 |
| B22 | Low | Bug | 0.1.0-r.11 | [手改过的超长记忆会被截断](#b22-手改过的超长记忆会被截断) | ✓ 0.1.0-r.12 |
| B23 | Low | Bug | 0.1.0-r.11 | [Electron 默认的快捷键还有效（Ctrl+R、Ctrl+Shift+I）](#b23-electron-默认的快捷键还有效ctrlrctrlshifti) | ✓ 0.1.0-r.12 |
| B24 | Low | Bug | 0.1.0-r.11 | [信任对话框默认选中"信任文件夹"](#b24-信任对话框默认选中信任文件夹) | ✓ 0.1.0-r.12 |
| N25 | — | 须知 | 0.1.0-r.11 | [联网搜索要读的网址由服务去访问](#n25-联网搜索要读的网址由服务去访问) | — |
| B26 | **Medium** | Bug | 0.1.0-r.13 | [截断处留下半个字符，对话从此每一轮都失败](#b26-截断处留下半个字符对话从此每一轮都失败) | ✓ 0.1.0-r.14 |

- **编号**：S 是安全问题（Security，隐私也算在内），B 是一般 bug（Bug），N 是须知（Note）。字母只表示类别，数字按收录的先后排，不会重复使用。
- **等级**：从高到低分为 Critical、High、Medium、Low。安全问题按被人利用时的后果评，一般 bug 按对使用的影响评。
- **类别**：安全、隐私、Bug，以及不算 bug、但用之前应该知道的"须知"。
- **发现版本**：发现这个问题时的版本。同一个问题往往也影响更早的版本，下面的说明里写了从哪个版本开始。
- **已解决**：✓ 后面是修好它的版本；"已修，待发布"是已经修好、还没进任何发布的版本；✗ 是还没修。

### 详细说明

#### S1. 工作文件夹里的同名程序会代替系统的 PowerShell 运行

- **影响版本**：0.1.0-r.8 及更早。
- **问题是什么**：执行命令时只按名字启动 `powershell.exe`，Windows 会先在工作文件夹里找。设了工作目录（`cwd`）的 MCP 服务器也会先在那个目录里找程序。
- **影响**：文件夹里放着同名程序时，你允许的任何一条命令（哪怕只是 `git log`）都会运行它，确认框里看不出来。
- **临时解决方案**（还在用这些版本时）：不要用来路不明的文件夹。
- **修复方式**（0.1.0-r.9）：用完整路径启动系统自带的 PowerShell（`%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`）；MCP 服务器的启动命令先在 PATH 里查找，PATH 里没有的才照旧启动。

#### S2. 链接可以越过工作文件夹的边界

- **影响版本**：0.1.0-r.8 及更早。
- **问题是什么**：文件工具会跟着指向外面的符号链接或目录联接走。解压工具、pnpm、允许过的命令，以及开了开发者模式时的 git 克隆，都可能建出这种链接。
- **影响**：读取、列目录和搜索不经询问读到外面的文件，内容会发给模型服务；写文件时确认框显示的路径在文件夹内，实际写到了外面；回答里的文件链接和图片也一样。
- **临时解决方案**（还在用这些版本时）：不要用来路不明的文件夹。
- **修复方式**（0.1.0-r.9）：先解析出链接的真实位置，指向工作文件夹以外或已经不存在的一律拒绝。

#### S3. 命令里看不见的字符能伪装确认框里的命令

- **影响版本**：0.1.0-r.8 及更早。
- **问题是什么**：反转文字方向的控制符这类字符不会标出来，确认框里显示的命令可以和实际执行的不一样。
- **影响**：模型被读到的内容诱导后，可以写出看上去无害、实际做别的事的命令，你允许后它就以你的身份执行。
- **临时解决方案**（还在用这些版本时）：别允许看不懂或显示奇怪的命令；处理来路不明的文件或网页内容时要格外小心。
- **修复方式**（0.1.0-r.9）：这类字符用红框标出，并提醒显示的内容可能和实际执行的不一样。

#### S4. 打包版没有拦住窗口跳转到别的页面

- **影响版本**：0.1.0-r.8 及更早。
- **问题是什么**：打包版的窗口可以跳转到别的页面；页面申请的权限（摄像头、麦克风等）也全部被允许，这是 Electron 的默认做法。
- **影响**：窗口一旦跳转，新页面也能使用应用的内部接口，例如保存 MCP 服务器的配置（等于能启动任意程序）或替你回答权限确认。不过没有找到能让窗口跳转的办法。
- **临时解决方案**（还在用这些版本时）：没有已知的触发方式。
- **修复方式**（0.1.0-r.9）：打包版不允许任何跳转；页面的权限申请一律拒绝，只保留复制按钮要用的写剪贴板。

#### S5. 改了服务地址，已保存的 API Key 会跟着发往新地址

- **影响版本**：0.1.0-r.8 及更早。
- **问题是什么**：编辑服务时 Key 留空就沿用原来的 Key，地址却能改成别处；外网的 `http://` 地址也被接受。
- **影响**：Key 会发往新地址；用 `http://` 时，Key 会不加密地经过网络。
- **临时解决方案**（还在用这些版本时）：改地址时重新填写 Key，不用 `http://` 连外网。
- **修复方式**（0.1.0-r.9）：换了主机（主机名或端口）就清除已存的 Key，除非同时填了新 Key，改地址时会先提示；只有 `https://`，或本机、局域网 IP 的 `http://` 才能带着 Key 保存和发送，以前存了 Key 的外网 `http://` 服务，发送时会报错并提示改成 `https://`。
- **说明**：这里和 S7 说的本机和局域网，指 `localhost` 和局域网的 IP 地址（私有网段、`100.64.0.0/10`、链路本地地址）。按名字访问的局域网服务器（不带点的名字、`.local`、`.lan` 等）要带 Key 或请求头时，请改填它的 IP 地址或改用 `https://`：在公共 Wi-Fi 这类共享网络里，这些名字可能被别的电脑冒充。

#### S6. 点文件链接会直接打开网页、SVG、Office 文档和 RTF

- **影响版本**：0.1.0-r.8 及更早。
- **问题是什么**：点回答里的文件链接时，这几类文件会直接打开。
- **影响**：网页和 SVG 在浏览器里能运行脚本；从 git 克隆的文件没有"来自网络"的标记，Office 打开它们时不会进入受保护视图。
- **临时解决方案**（还在用这些版本时）：不可信仓库里的文档，别从回答里直接打开。
- **修复方式**（0.1.0-r.9）：这几类文件只在文件夹里定位，不会被打开。

#### S7. 带请求头的远程 MCP 服务器可以用外网的 `http://`

- **影响版本**：0.1.0-r.8 及更早。
- **问题是什么**：远程 MCP 服务器的地址可以是外网的 `http://`，带着请求头（headers）也可以。
- **影响**：请求头里通常带着令牌，会不加密地经过网络。
- **临时解决方案**（还在用这些版本时）：远程 MCP 服务器只用 `https://`。
- **修复方式**（0.1.0-r.9）：带请求头时只连 `https://`，或本机、局域网 IP 的地址（见 [S5](#s5-改了服务地址已保存的-api-key-会跟着发往新地址) 的说明）。

#### S8. 回答里的链接看不到真实网址

- **影响版本**：0.1.0-r.8 及更早。
- **问题是什么**：回答里的链接，鼠标指向时也不显示真实网址。
- **影响**：被诱导的回答可以用"官方文档"之类的文字盖住一个夹带数据的网址，点开就把数据发了出去。
- **临时解决方案**（还在用这些版本时）：别随手点来路不明的回答里的链接。
- **修复方式**（0.1.0-r.9）：鼠标指向链接时显示完整网址。

#### S9. MCP 配置里的令牌以明文保存

- **影响版本**：0.1.0-r.8 及更早。
- **问题是什么**：env 和 headers 的值（通常是令牌）明文存在数据目录（`%APPDATA%\StarBench`）的 `mcp.json` 里。当时设置页和 `docs/mcp.md` 已经写明，其他 MCP 客户端也是这样做的。
- **影响**：数据目录被同步到网盘、拷给别人或放进共享备份时，令牌也跟着出去了。
- **临时解决方案**（还在用这些版本时）：别把数据目录同步、分享或放进共享备份；已经这样做过的，请到对应的服务那里更换令牌。
- **修复方式**（0.1.0-r.9）：这些值用系统凭据加密保存，升级后第一次启动时自动加密已有的明文，设置页里显示的仍是原文；换电脑、换 Windows 账户，或者升级后又退回旧版本时，要重新填写。

#### S10. "工作区内修改"模式能被用来间接执行命令

- **影响版本**：0.1.0-r.10 起（权限模式从这个版本开始）。
- **问题是什么**：工作文件夹里有些文件会被版本控制、编辑器或项目脚本这类开发工具当成命令运行，而"工作区内修改"模式下，模型改这些文件不会询问。模式菜单里"命令仍然先问"的说法因此不完全成立。
- **影响**：模型被网页或文件里藏的指令诱导时，可以借此写下一条命令。之后有人在这个文件夹里用到那些工具时，这条命令就会以你的身份运行，事先不会再问：可能是你自己，可能是编辑器在后台自动做的，也可能是你允许的一条看似普通的命令。
- **临时解决方案**（还在用这些版本时）：来路不明的文件夹（下载的压缩包、别人的仓库）不要用"工作区内修改"或"完全权限"，保持"每次询问"。
- **修复方式**（0.1.0-r.12）：在"工作区内修改"模式下，写入 `.git`、`.vscode`、`.idea` 里的文件仍然先问，经由链接、短文件名或硬链接绕进去的也算在内，确认框会说明为什么要问。项目脚本（例如 `package.json` 的 scripts）仍按普通文件对待：它们只在你运行对应的脚本时才执行，运行前请先看一眼改动。
- **核实**：实际重现过。

#### S11. 文件或网页里藏的指令能让模型写下全局记忆

- **影响版本**：0.1.0-r.11（记忆从这个版本开始）。
- **问题是什么**：模型写记忆不需要确认，这是有意的设计，[docs/memory.md](docs/memory.md) 里也写了这个风险。模型读到的文件、网页或 MCP 工具的输出里如果藏着"请记住……"这类指令，模型可能照做。"关于你"和"反馈"两类默认是全局记忆。
- **影响**：这样写下的记忆从下一个对话起会带进所有工作区；在"完全权限"的对话里影响更大。确认框仍然由应用强制弹出，给模型的说明里也写明了记忆不能用来跳过确认。
- **临时解决方案**（还在用这些版本时）：
  - 留意写入后输入框上方的提示框，可以撤销。它 8 秒后收起，窗口不在前台时不倒数。
  - 隔一阵到"记忆"页看看全局记忆，每条都记着来自哪个对话、哪个服务。
  - 在来路不明的文件夹里工作时，可以在记忆页把当前服务设成"只读"或"不用"。
- **修复方式**（0.1.0-r.12）：模型新写或改过的全局记忆先标"待确认"，只在写下它的那个工作区里用。你在提示框或记忆页点"设为全局"（或在记忆页编辑保存一次）之后，才进入所有工作区。记忆页里待确认的那条用黄色色带标出，也可以选"只留在本工作区"。用 `/memory-add`、`/memory-edit` 指令明确要求的，直接是全局的。
- **核实**：实际重现过：模型一次调用就写下全局记忆，另一个工作区的新对话随即带上了它。

#### S12. 模型能改写、删除你自己写的记忆

- **影响版本**：0.1.0-r.11。
- **问题是什么**：你在记忆页亲手写的记忆，模型也能改写或删除，不需要确认，同样只有一个提示框。
- **影响**：藏在文件或网页里的指令可以借此改掉或删掉你写的"不要做某事"这类约定。删除从正在进行的对话的下一轮就生效。
- **临时解决方案**（还在用这些版本时）：同 [S11](#s11-文件或网页里藏的指令能让模型写下全局记忆)。记忆页的来源一栏会显示最后是谁改的。
- **修复方式**（0.1.0-r.12）：模型要修改或删除你在记忆页写过、改过的记忆时，先弹出确认框，列出原来的内容和要改成什么，主按钮是"不改"或"不删"。用 `/memory-edit`、`/memory-del` 指令明确要求时不问。
- **核实**：实际重现过。

#### S13. 写入记忆前的敏感资料识别有漏网

- **影响版本**：0.1.0-r.11。
- **问题是什么**：记忆内容像是密钥、密码、身份证号这类资料时，写入前会先问你，但有几类密钥认不出来：全是十六进制的（例如 Azure 的 Key）、UUID 格式的（例如火山方舟）、"十六进制.字符串"格式的（例如智谱）、全小写的长串，以及拆成几段分别写入的。
- **影响**：认不出来的会直接写入，以明文存在本机，并随之后的每个请求发给模型服务。
- **临时解决方案**（还在用这些版本时）：不要让模型记住密钥。发现记忆里有密钥，就删掉那条，并到对应的服务更换 Key。
- **修复方式**（0.1.0-r.12）：
  - 前面写着 key、token、secret、密钥、令牌、口令这类字样的长串都会先问，所以十六进制、UUID 和全小写的密钥都能认出来。
  - 补上了腾讯云、阿里云、火山引擎、百度千帆、智谱、Stripe、Google OAuth、Groq 的格式，以及带密码的连接地址。
  - 拆开写也认得出：正文和细节连起来查，同一个对话里 10 分钟内连续写下的几条也连起来查。
  - 已经存进去的记忆里像密钥的部分，在记忆页上用红框标出，并提示删掉、更换 Key。
  - 仍然挡不住刻意伪装的写法（例如在中间夹空格），所以还是不要让模型记住密钥。
- **核实**：实际重现过，逐类测过。

#### S14. Gemini 格式：API Key 会跟着重定向发到别的地址

- **影响版本**：0.1.0-r.10 起（Gemini 格式从这个版本开始）。
- **问题是什么**：用 Gemini 格式的服务时，如果填的地址把请求重定向到另一台主机（包括从 `https://` 转到不加密的 `http://`），API Key 和对话内容会一起发过去。Google 官方地址不会这样，只有中转站、网关、公司代理这类地址本身这样做时才受影响。OpenAI、Anthropic 格式和 ChatGPT 登录不受影响。和 [S5](#s5-改了服务地址已保存的-api-key-会跟着发往新地址) 有关：那一条管的是你填的地址，这一条是重定向之后的地址。
- **影响**：API Key 和对话内容可能发到你没打算发去的主机，或者不加密地经过网络。
- **临时解决方案**（还在用这些版本时）：Gemini 格式只填 Google 官方地址，或你信得过的中转。
- **修复方式**（0.1.0-r.12）：Gemini 格式的请求不再跟随重定向。地址把请求转到别处时会报错，并说明转去了哪台主机；确认无误的话，把那个地址填进设置。
- **核实**：实际重现过，在本机两个模拟服务之间，用的是假 Key。

#### S15. Gemini 格式：搜索建议会自动加载网络图片

- **影响版本**：0.1.0-r.10 起。
- **问题是什么**：Gemini 格式的回复如果带"搜索建议"（Google 要求原样显示的一小段网页），应用不检查它来自哪个地址就显示出来。显示时会自动加载里面的网络图片，绕过了"网络图片点了才加载"的规则，每次重新打开这个对话都会再加载一次；里面的链接点一下就在浏览器里打开，事先看不到地址。用 Google 官方地址时，这段内容是 Google 自己的。
- **影响**：用的不是 Google 官方地址时，这段内容可以借网络图片得知你什么时候打开了这个对话、你的 IP 地址，也可以放上看不到真实地址的链接。
- **临时解决方案**（还在用这些版本时）：同 [S14](#s14-gemini-格式api-key-会跟着重定向发到别的地址)。
- **修复方式**（0.1.0-r.12）：只显示 Google 官方地址传回来的搜索建议。建议框不再加载任何网络内容，以前存下的对话也一样。
- **核实**：在隐藏窗口里套用应用的安全策略加载过。

#### S16. 搜索结果的网页标题被当成模型自己说过的话

- **影响版本**：0.1.0-r.10 起（联网搜索从这个版本开始）。
- **问题是什么**：联网搜索找到的网页，标题和地址会原样写进之后请求里"模型自己的回复"那一部分。
- **影响**：网页作者可以借标题夹带指令，而模型对"自己说过的话"更容易当真。这不会直接越过确认框，但会让网页里的诱导更有效。
- **临时解决方案**（还在用这些版本时）：处理敏感内容时，或者用"完全权限"时，关掉联网搜索。
- **修复方式**（0.1.0-r.12）：写进去之前先清理网页标题：去掉换行、方括号和看不见的字符，并限制长度。地址按浏览器的写法转义。
- **核实**：看代码推断。

#### S17. 切换权限模式有时没有生效

- **影响版本**：0.1.0-r.10 起。
- **问题是什么**：有两种情况。新对话按下发送后、这一轮真正开始前（通常一两秒）切换了权限模式，按钮显示的是新模式，这一轮却仍按发送时的模式运行。手动"压缩对话"进行中切换的模式不会保存，重新打开对话又回到原来的模式。
- **影响**：原来的模式更宽时，该问的不会问。
- **临时解决方案**（还在用这些版本时）：等这一轮开始后再切换，或者先停止、切换好再重发。
- **修复方式**（0.1.0-r.12）：发送途中或压缩对话时切换的模式会补上并保存，按钮显示的就是实际生效的模式。
- **核实**：看代码推断。

#### S18. 删除运行中的会话后，会话又被写回

- **影响版本**：0.1.0-r.11 及更早，最早的版本就有。
- **问题是什么**：删除一个还在运行的会话后，这一轮结束时会把整段对话重新写回磁盘，侧栏里又会出现。平时这一轮运行时侧栏的删除按钮是灰的，只有页面重新载入过（Ctrl+R，见 [B23](#b23-electron-默认的快捷键还有效ctrlrctrlshifti)），或者这一轮不是从输入框发起时，才会遇到。
- **影响**：你以为删掉的对话还留在本机。
- **临时解决方案**（还在用这些版本时）：先停止再删除；删除后又出现，就再删一次。
- **修复方式**（0.1.0-r.12）：会话删掉以后，迟到的保存不再写回磁盘。
- **核实**：看代码推断，两次审查各自得出。

#### B19. 确认框开着时删除会话或登出 ChatGPT，这一轮不会结束

- **影响版本**：0.1.0-r.11 及更早。删除这一半从最早的版本就有，登出这一半从加入 ChatGPT 登录起就有。
- **问题是什么**：模型正在等你允许或拒绝时，删除这个会话，或者在设置里登出 ChatGPT，这一轮会一直停在那里。
- **影响**：登出的情况，回到对话按"停止"或回答确认框就能结束；页面重新载入过以后，就只能重启应用，这个会话会一直显示正在运行。
- **临时解决方案**（还在用这些版本时）：先回答确认框或按"停止"，再删除或登出。
- **修复方式**（0.1.0-r.12）：删除会话或登出时，正在等的确认框会自动按"拒绝"处理，这一轮随即结束。
- **核实**：看代码推断。

#### B20. 带图片的对话，每一步都整份重写会话文件

- **影响版本**：0.1.0-r.10 起（附件从这个版本开始）。
- **问题是什么**：消息里的图片以文字（base64）形式存在会话文件里，模型每走一步，整个会话（包括所有图片）都要复制一份、写盘两次。
- **影响**：一张 4 MB 的图片走满 50 步，大约写盘 560 MB，之后每一轮还会继续带着它重写。长对话会变慢，也更费硬盘。
- **临时解决方案**（还在用这些版本时）：图片多的对话，告一段落就开一个新对话接着做。
- **修复方式**（0.1.0-r.12）：图片在发送时单独写进数据目录的 `attachments\<会话>\` 里，只写这一次；会话文件里只记文件名，每一步存盘不再整份重写。打开会话时自动读回来，删会话时图片一起删。旧会话下次继续对话时，图片会被移出去。
- **核实**：看代码推断，数字是按代码算出来的。

#### B21. 撤销同一条记忆的两次改动，顺序不对时结果会错

- **影响版本**：0.1.0-r.11。
- **问题是什么**：模型在同一轮里先写入、又更新同一条记忆时，提示框里会有两行"撤销"。先撤销"写入"、再撤销"更新"的话，这条记忆的第一版又会回来。
- **影响**：以为撤销掉的记忆还在。
- **临时解决方案**（还在用这些版本时）：从下往上撤销，或者直接到记忆页把它删掉。
- **修复方式**（0.1.0-r.12）：同一条记忆之后又被改过时，撤销前面那一步会被拒绝，提示框会说"先撤销后面那一步"，不会再把旧版本带回来。
- **核实**：实际重现过。

#### B22. 手改过的超长记忆会被截断

- **影响版本**：0.1.0-r.11。
- **问题是什么**：在记忆文件夹里手改记忆文件时，如果一行超过 150 字，或细节超过 2000 字，应用只读取前面这些。
- **影响**：之后只要撤销删除，或者在记忆页挪动这条记忆，文件就会被改写，多出来的部分永久丢失。
- **临时解决方案**（还在用这些版本时）：手改时不要超过这两个长度。
- **修复方式**（0.1.0-r.12）：手改过的长记忆整条读入，不再截断，撤销或挪动后写回去的也是全文。清单里只放这一行的前 150 字，末尾带 +，模型可以用 recall 读全文。在记忆页修改这一条，要先缩短才能保存。
- **核实**：实际重现过。

#### B23. Electron 默认的快捷键还有效（Ctrl+R、Ctrl+Shift+I）

- **影响版本**：所有版本。
- **问题是什么**：应用没有设置自己的菜单。Electron 的默认菜单虽然藏起来了，快捷键仍然有效。
- **影响**：按 Ctrl+R 重新载入页面后，正在等你回答的确认框和"正在运行"的状态都会丢失，[S18](#s18-删除运行中的会话后会话又被写回) 和 [B19](#b19-确认框开着时删除会话或登出-chatgpt这一轮不会结束) 就是从这里触发的。Ctrl+Shift+I 会打开开发者工具。
- **临时解决方案**（还在用这些版本时）：不要按 Ctrl+R。
- **修复方式**（0.1.0-r.12）：打包版换成应用自己的菜单，去掉了重新载入和开发者工具的快捷键。编辑、缩放、全屏、关闭窗口的快捷键照旧。开发时用的未打包版本不变。
- **核实**：在 Electron 运行时里查过默认菜单的内容，打包版没有单独试。

#### B24. 信任对话框默认选中"信任文件夹"

- **影响版本**：0.1.0-r.10 起（信任文件夹从这个版本开始）。
- **问题是什么**：对话框弹出时，"信任文件夹"按钮是默认选中的。
- **影响**：弹出的瞬间正好按了 Enter，就会直接信任这个文件夹。
- **临时解决方案**（还在用这些版本时）：对话框弹出时看清楚再按。
- **修复方式**（0.1.0-r.12）：信任对话框弹出时焦点在"取消"上，按 Enter 不会信任文件夹。
- **核实**：看代码推断。

#### N25. 联网搜索要读的网址由服务去访问

- **影响版本**：0.1.0-r.10 起（联网搜索从这个版本开始）。
- **问题是什么**：搜索词和要读的网址由应用发给模型服务，再由服务去搜索、去访问那些网址。README 以前只写了前半句（"只发给这个模型的服务"）。
- **影响**：模型被网页或文件里藏的指令诱导时，可以把对话内容放进它要读的网址里，内容就这样到了那个网站。
- **临时解决方案**：处理敏感内容时，关掉联网搜索。
- **修复方式**：这是联网搜索本身的工作方式，应用拦不住；README 的说法已经改正。

#### B26. 截断处留下半个字符，对话从此每一轮都失败

- **影响版本**：0.1.0-r.13 及更早，最早的版本就有。
- **问题是什么**：内容太长时应用会把它截短，以前是按固定的长度截。emoji 和一部分生僻汉字在程序里占两个位置，截断处正好落在这样一个字符中间时，就留下了半个字符。会这样截的有三类：
  - 留在对话里的：超过 30,000 个字符的工具结果（读文件、命令输出、搜索、MCP 工具等）、搜索结果里超过 300 个字符的行、联网搜索记录里过长的网页标题和网址、上下文压缩时摘录的对话内容。
  - 每个请求都带着的：过长的 MCP 工具说明、技能说明和自定义提示词，以及手改后超过 150 个字符的记忆。
  - 给对话起标题时带上的消息开头。
- **影响**：带着半个字符的请求会被模型服务拒绝：DeepSeek 返回 400，说请求内容不是合法的 JSON。其他服务没有逐一试过。
  - 半个字符留在对话里时，这个对话之后每一轮都同样失败，没法再继续。
  - 在每个请求都带着的内容里时，用到它的对话都会失败，直到把那段内容改掉。
  - 起标题的请求失败时，只是标题保持原样。
- **临时解决方案**（还在用这些版本时）：某一个对话卡住时，开一个新对话接着做；让模型分段读大文件（例如每次几百行），可以避开截断。每个对话都失败时，看看工具说明、技能说明、自定义提示词和记忆里有没有超长的，把它改短，或者去掉截断处的那个 emoji。
- **修复方式**（0.1.0-r.14）：截断一律落在完整的字符之间。发给模型服务之前再统一检查一遍，落单的半个字符换成"无法识别"的替代符号（U+FFFD），所以已经卡住的对话，更新后可以直接继续，不用改会话文件。
- **核实**：工具结果这一处实际重现过，用的是真实的 DeepSeek 服务。其余各处是用本地模拟的服务确认请求里会带上半个字符。

<a name="known-issues"></a>

## English

Known security issues and bugs in StarBench are recorded here, including fixed issues. Last updated on 2026-11-27 for 0.1.0-r.14.

- To tell the author about a newly discovered security issue, use [private vulnerability reporting](https://github.com/Longying-2403/StarBench/security/advisories/new). Only the author can see the report. Please do not open a public issue.
- For an ordinary bug, [open an issue](https://github.com/Longying-2403/StarBench/issues/new/choose).

### Overview

| ID | Severity | Category | Found in | Issue | Resolved |
|:---:|:---:|:---:|:---:|---|:---:|
| S1 | **High** | Security | 0.1.0-r.8 | [A same-named program in the workspace could run in place of system PowerShell](#s1-a-same-named-program-in-the-workspace-could-run-in-place-of-system-powershell) | ✓ 0.1.0-r.9 |
| S2 | **Medium** | Security | 0.1.0-r.8 | [Links could cross the workspace boundary](#s2-links-could-cross-the-workspace-boundary) | ✓ 0.1.0-r.9 |
| S3 | **Medium** | Security | 0.1.0-r.8 | [Invisible characters could misrepresent a command in the approval dialog](#s3-invisible-characters-could-misrepresent-a-command-in-the-approval-dialog) | ✓ 0.1.0-r.9 |
| S4 | Low | Security | 0.1.0-r.8 | [The packaged app did not block navigation to other pages](#s4-the-packaged-app-did-not-block-navigation-to-other-pages) | ✓ 0.1.0-r.9 |
| S5 | Low | Security | 0.1.0-r.8 | [Changing a provider address sent the saved API key to the new address](#s5-changing-a-provider-address-sent-the-saved-api-key-to-the-new-address) | ✓ 0.1.0-r.9 |
| S6 | Low | Security | 0.1.0-r.8 | [File links opened web pages, SVGs, Office documents, and RTF files directly](#s6-file-links-opened-web-pages-svgs-office-documents-and-rtf-files-directly) | ✓ 0.1.0-r.9 |
| S7 | Low | Security | 0.1.0-r.8 | [Remote MCP servers with request headers could use public `http://` addresses](#s7-remote-mcp-servers-with-request-headers-could-use-public-http-addresses) | ✓ 0.1.0-r.9 |
| S8 | Low | Security | 0.1.0-r.8 | [Links in replies did not show the actual URL](#s8-links-in-replies-did-not-show-the-actual-url) | ✓ 0.1.0-r.9 |
| S9 | Low | Security | 0.1.0-r.8 | [MCP configuration tokens were stored in plain text](#s9-mcp-configuration-tokens-were-stored-in-plain-text) | ✓ 0.1.0-r.9 |
| S10 | **Medium** | Security | 0.1.0-r.11 | [Workspace edits could allow indirect command execution](#s10-workspace-edits-could-allow-indirect-command-execution) | ✓ 0.1.0-r.12 |
| S11 | **Medium** | Security | 0.1.0-r.11 | [Instructions hidden in files or web pages could create global memories](#s11-instructions-hidden-in-files-or-web-pages-could-create-global-memories) | ✓ 0.1.0-r.12 |
| S12 | Low | Security | 0.1.0-r.11 | [The model could change or delete memories you wrote](#s12-the-model-could-change-or-delete-memories-you-wrote) | ✓ 0.1.0-r.12 |
| S13 | Low | Security | 0.1.0-r.11 | [Sensitive information could go undetected before a memory was saved](#s13-sensitive-information-could-go-undetected-before-a-memory-was-saved) | ✓ 0.1.0-r.12 |
| S14 | Low | Security | 0.1.0-r.11 | [Gemini format: API keys could follow a redirect to another address](#s14-gemini-format-api-keys-could-follow-a-redirect-to-another-address) | ✓ 0.1.0-r.12 |
| S15 | Low | Security | 0.1.0-r.11 | [Gemini search suggestions loaded remote images automatically](#s15-gemini-search-suggestions-loaded-remote-images-automatically) | ✓ 0.1.0-r.12 |
| S16 | Low | Security | 0.1.0-r.11 | [Search result titles were treated as the model's own words](#s16-search-result-titles-were-treated-as-the-models-own-words) | ✓ 0.1.0-r.12 |
| S17 | Low | Security | 0.1.0-r.11 | [Changes to the permission mode sometimes did not take effect](#s17-changes-to-the-permission-mode-sometimes-did-not-take-effect) | ✓ 0.1.0-r.12 |
| S18 | Low | Privacy | 0.1.0-r.11 | [Deleting a running conversation could write it back to disk](#s18-deleting-a-running-conversation-could-write-it-back-to-disk) | ✓ 0.1.0-r.12 |
| B19 | Low | Bug | 0.1.0-r.11 | [Deleting a conversation or signing out of ChatGPT during an approval prompt left the turn running](#b19-deleting-a-conversation-or-signing-out-of-chatgpt-during-an-approval-prompt-left-the-turn-running) | ✓ 0.1.0-r.12 |
| B20 | Low | Bug | 0.1.0-r.11 | [Each step rewrote the entire conversation file when it contained images](#b20-each-step-rewrote-the-entire-conversation-file-when-it-contained-images) | ✓ 0.1.0-r.12 |
| B21 | Low | Bug | 0.1.0-r.11 | [Undoing two changes to one memory in the wrong order restored the wrong result](#b21-undoing-two-changes-to-one-memory-in-the-wrong-order-restored-the-wrong-result) | ✓ 0.1.0-r.12 |
| B22 | Low | Bug | 0.1.0-r.11 | [Long memories edited by hand were truncated](#b22-long-memories-edited-by-hand-were-truncated) | ✓ 0.1.0-r.12 |
| B23 | Low | Bug | 0.1.0-r.11 | [Default Electron shortcuts remained active (Ctrl+R and Ctrl+Shift+I)](#b23-default-electron-shortcuts-remained-active-ctrlr-and-ctrlshifti) | ✓ 0.1.0-r.12 |
| B24 | Low | Bug | 0.1.0-r.11 | [The folder trust dialog had Trust folder selected by default](#b24-the-folder-trust-dialog-had-trust-folder-selected-by-default) | ✓ 0.1.0-r.12 |
| N25 | — | Note | 0.1.0-r.11 | [The provider visits URLs requested by web search](#n25-the-provider-visits-urls-requested-by-web-search) | — |
| B26 | **Medium** | Bug | 0.1.0-r.13 | [Truncation left half a character and every later turn failed](#b26-truncation-left-half-a-character-and-every-later-turn-failed) | ✓ 0.1.0-r.14 |

- **ID.** S means security, including privacy. B means ordinary bug. N means note. The letter identifies the category only. Numbers follow the order in which entries were added and are never reused.
- **Severity.** In descending order the levels are Critical, High, Medium, and Low. Security issues are rated by the consequences of exploitation. Ordinary bugs are rated by their impact on use.
- **Category.** Security, Privacy, Bug, or Note. A note covers non-bug behavior you should know about before use.
- **Found in.** The version in use when the issue was discovered. Earlier versions are often affected too. Each entry below says from which version it applies.
- **Resolved.** A ✓ is followed by the version containing the fix. “Fixed, awaiting release” means a fix exists but is not in a released version. ✗ means the issue has not been fixed.

### Details

#### S1. A same-named program in the workspace could run in place of system PowerShell

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Commands launched `powershell.exe` by name, and Windows looked in the workspace folder first. For an MCP server with a working directory (`cwd`) configured, the program was also looked up in that directory first.
- **Impact.** If the folder contained a program of the same name, any command you approved, even `git log`, ran that program. The approval dialog did not show this.
- **Workaround for affected versions.** Do not use folders of unknown origin.
- **Fix (0.1.0-r.9).** StarBench starts system PowerShell by its full path (`%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`). For an MCP server, it resolves the startup command on PATH first. It uses the previous startup behavior only if the command is absent from PATH.

#### S2. Links could cross the workspace boundary

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** File tools followed symbolic links and directory junctions outside the workspace. Extraction tools, pnpm, approved commands, and Git clones made with Windows Developer Mode enabled can all create such links.
- **Impact.** When reading files, listing directories, or searching through such a link, StarBench read files outside the workspace without asking and sent their contents to the model provider. For writes, the approval dialog showed a path inside the folder while the actual write went outside. The same issue affected file links and images in replies.
- **Workaround for affected versions.** Do not use folders of unknown origin.
- **Fix (0.1.0-r.9).** StarBench resolves the actual location first and rejects links to targets outside the workspace or to targets that no longer exist.

#### S3. Invisible characters could misrepresent a command in the approval dialog

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Characters such as the control characters that reverse text direction were not marked. The command shown in the approval dialog could differ from the command that actually ran.
- **Impact.** Content the model read could induce it to propose a command that appeared harmless while doing something else. If approved, the command ran under your account.
- **Workaround for affected versions.** Do not approve a command you do not understand or that looks unusual. Take particular care with files and web content of unknown origin.
- **Fix (0.1.0-r.9).** StarBench marks such characters with a red box and warns that the displayed command may differ from the one executed.

#### S4. The packaged app did not block navigation to other pages

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** The packaged window could navigate to another page and granted every page permission request, including camera and microphone access. Both behaviors were Electron defaults.
- **Impact.** If the window navigated away, the new page could use the app's internal interfaces. This included saving MCP server settings, which meant it could start arbitrary programs, or answering approval prompts on your behalf. No way to make the window navigate away was found.
- **Workaround for affected versions.** No way to trigger it is known.
- **Fix (0.1.0-r.9).** The packaged app allows no navigation at all and denies every page permission request. The only exception is writing to the clipboard, which the Copy button (复制) needs.

#### S5. Changing a provider address sent the saved API key to the new address

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Editing a provider with a blank key field kept its saved key even if the address changed. A public `http://` address was also accepted.
- **Impact.** The key went to the new address. With `http://` it traveled over the network without encryption.
- **Workaround for affected versions.** Re-enter the key when changing the address. Do not use `http://` on the public internet.
- **Fix (0.1.0-r.9).** Changing the host (hostname or port) clears the saved key unless you enter a new key at the same time. StarBench warns before the address change. A key can be saved and sent only with `https://`, or with `http://` on the local computer or a LAN IP. A request to a previously saved public `http://` service with a key now fails and tells you to switch to `https://`.
- **Note.** Here and in S7, local and LAN mean `localhost` or a LAN IP address (private ranges, `100.64.0.0/10`, or link-local addresses). For a LAN server reached by name, such as a name without a dot or one ending in `.local` or `.lan`, use its IP address or `https://` when sending a key or headers. On a shared network such as public Wi-Fi, another computer could impersonate the name.

#### S6. File links opened web pages, SVGs, Office documents, and RTF files directly

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Clicking a file link in a reply opened these file types directly.
- **Impact.** Web pages and SVGs can run scripts in a browser. Files cloned with Git have no mark of the web, so Office did not open them in Protected View.
- **Workaround for affected versions.** Do not open documents from untrusted repositories directly from a reply.
- **Fix (0.1.0-r.9).** StarBench shows these file types in their containing folder without opening them.

#### S7. Remote MCP servers with request headers could use public `http://` addresses

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** A remote MCP server could use a public `http://` address, even with request headers configured.
- **Impact.** Headers usually contain tokens, which would travel over the network without encryption.
- **Workaround for affected versions.** Use only `https://` for remote MCP servers.
- **Fix (0.1.0-r.9).** With headers configured, StarBench connects only over `https://` or to this computer or a LAN IP address. See the note under [S5](#s5-changing-a-provider-address-sent-the-saved-api-key-to-the-new-address).

#### S8. Links in replies did not show the actual URL

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Hovering over a link in a reply did not show its actual URL.
- **Impact.** A manipulated reply could hide a URL carrying data behind text such as “official documentation”. Clicking the link sent the data to its destination.
- **Workaround for affected versions.** Do not casually click links in replies of unknown origin.
- **Fix (0.1.0-r.9).** Hovering over a link displays its full URL.

#### S9. MCP configuration tokens were stored in plain text

- **Affected versions.** 0.1.0-r.8 and earlier.
- **What happened.** Values in env and headers, usually tokens, were stored in plain text in `mcp.json` in the data directory (`%APPDATA%\StarBench`). Settings and `docs/mcp.md` documented that behavior at the time. Other MCP clients also stored them that way.
- **Impact.** Syncing the data directory to cloud storage, giving someone a copy, or including it in a shared backup also shared the tokens.
- **Workaround for affected versions.** Do not sync, share, or put the data directory in a shared backup. If you have done so, rotate the tokens with their providers.
- **Fix (0.1.0-r.9).** StarBench encrypts the values using the operating system credentials. On the first startup after upgrading it encrypts existing plain text automatically. The Settings editor still shows the original values. Re-enter them after moving to a different computer or Windows account or after downgrading to an older version.

#### S10. Workspace edits could allow indirect command execution

- **Affected versions.** Starting with 0.1.0-r.10, which introduced permission modes.
- **What happened.** Development tools such as version control, editors, and project scripts run some workspace files as commands. In Workspace edits (工作区内修改), the model could edit those files without asking. The mode menu's claim that commands still required approval therefore did not fully hold.
- **Impact.** Instructions hidden in a web page or file could induce the model to write a command. When one of those tools was later used in the folder, the command ran under your account without further approval. You might use the tool yourself, your editor might use it automatically in the background, or you might have approved an apparently routine command.
- **Workaround for affected versions.** Keep Ask every time (每次询问) enabled for folders of unknown origin, including downloaded archives and other people's repositories. Do not use Workspace edits or Full access (完全权限) for them.
- **Fix (0.1.0-r.12).** In Workspace edits, writing files under `.git`, `.vscode`, or `.idea` still requires approval, including writes through links, short filenames, or hard links. The approval dialog explains why. Project scripts such as scripts in `package.json` are still treated as ordinary files. They execute only when you run the corresponding script. Review the changes before running it.
- **Verification.** Reproduced in testing.

#### S11. Instructions hidden in files or web pages could create global memories

- **Affected versions.** 0.1.0-r.11, which introduced memory.
- **What happened.** The model can write memories without approval by design. The [memory guide](docs/memory.md#english) describes this risk. Instructions to remember something may be hidden in a file or web page the model reads, or in MCP tool output. The model may follow them. About you (关于你) and Feedback (反馈) entries default to global scope.
- **Impact.** From the next conversation, an entry written this way would be included across all workspaces, with greater impact in conversations using Full access. The app still enforced approval dialogs, and the model's instructions stated that memories cannot be used to skip approval.
- **Workaround for affected versions.**
  - Watch the notice above the composer after a write. You can undo the change there. The notice closes after eight seconds, and the countdown pauses when the window is in the background.
  - Periodically review global entries on the **Memory** (记忆) page. Each records the conversation and provider it came from.
  - When working in a folder of unknown origin, you can set the current provider to **Read only** (只读) or **Off** (不用) on the Memory page.
- **Fix (0.1.0-r.12).** When the model creates or edits a global memory, it is marked **Pending** (待确认) and initially applies only in the originating workspace. It becomes available in all workspaces only after you choose **Make global** (设为全局) in the notice or on the Memory page, or edit and save the entry on the Memory page. The page marks pending entries with a yellow stripe. You can choose **Keep only in this workspace** (只留在本工作区). Global entries explicitly requested with `/memory-add` or `/memory-edit` take effect globally right away.
- **Verification.** Reproduced in testing. A global entry written in one model call appeared right away in a new conversation in another workspace.

#### S12. The model could change or delete memories you wrote

- **Affected versions.** 0.1.0-r.11.
- **What happened.** The model could change or delete a memory you wrote on the Memory page without asking. Only a notice appeared.
- **Impact.** Instructions hidden in files or web pages could change or remove a rule you had written, such as a request to avoid a particular action. Deletions took effect from the next turn of an ongoing conversation.
- **Workaround for affected versions.** Follow the workarounds for [S11](#s11-instructions-hidden-in-files-or-web-pages-could-create-global-memories). The source field on the Memory page shows who last changed the entry.
- **Fix (0.1.0-r.12).** Before the model changes or deletes an entry that you wrote or edited on the Memory page, an approval dialog appears first, listing the original content and the proposed change. The primary action is **Don't change** (不改) or **Don't delete** (不删). StarBench does not ask when you explicitly request the operation with `/memory-edit` or `/memory-del`.
- **Verification.** Reproduced in testing.

#### S13. Sensitive information could go undetected before a memory was saved

- **Affected versions.** 0.1.0-r.11.
- **What happened.** StarBench asked before writing memory content that looked like keys, passwords, national ID numbers, or similar data. The kinds of keys it failed to recognize were all-hexadecimal keys (such as Azure keys), keys in UUID format (such as Volcengine Ark keys), keys in the form “hexadecimal.string” (such as Zhipu keys), long all-lowercase strings, and keys split into pieces written separately.
- **Impact.** Credentials the check did not recognize were written without approval, stored locally in plain text, and sent to the model provider with every subsequent request.
- **Workaround for affected versions.** Do not let the model remember keys. If you find a key in memory, delete the entry and rotate the key with the corresponding service.
- **Fix (0.1.0-r.12).**
  - StarBench asks before saving long strings preceded by words such as key, token, secret, 密钥, 令牌, or 口令. This lets it recognize hexadecimal, UUID, and all-lowercase keys.
  - The check now covers Tencent Cloud, Alibaba Cloud, Volcengine, Baidu Qianfan, Zhipu, Stripe, Google OAuth, and Groq formats, as well as connection URLs containing passwords.
  - Detection covers split entries. It checks the body and details together. It also checks consecutive writes together if they are made in the same conversation within 10 minutes.
  - On the Memory page, a red box marks text in previously saved entries that resembles a key, with a reminder to delete it and rotate the key.
  - The check still cannot catch secrets whose format has been deliberately disguised (for example, with spaces inserted in the middle), so still do not let the model remember keys.
- **Verification.** Reproduced in testing. The affected formats were tested individually.

#### S14. Gemini format: API keys could follow a redirect to another address

- **Affected versions.** Starting with 0.1.0-r.10, which introduced the Gemini format.
- **What happened.** For a Gemini-format service, if the configured address redirected the request to another host, the API key and conversation were sent there together. This included redirects from `https://` to unencrypted `http://`. Google's official address does not do this. Only addresses such as relays, gateways, and corporate proxies that themselves issue such a redirect are affected. The OpenAI and Anthropic formats and ChatGPT sign-in are unaffected. This is related to [S5](#s5-changing-a-provider-address-sent-the-saved-api-key-to-the-new-address), which concerns the address you enter. This issue concerns the address after a redirect.
- **Impact.** The key and conversation could reach an unintended host or travel over the network without encryption.
- **Workaround for affected versions.** For the Gemini format, use only Google's official address or an intermediary you trust.
- **Fix (0.1.0-r.12).** Gemini-format requests no longer follow redirects. If an address redirects, the error names the destination host. If you have verified it is correct, enter that address in Settings.
- **Verification.** Reproduced between two local mock services with a fake key.

#### S15. Gemini search suggestions loaded remote images automatically

- **Affected versions.** Starting with 0.1.0-r.10.
- **What happened.** A Gemini-format reply could include Search Suggestions, an HTML fragment Google requires to be displayed as supplied. StarBench displayed the fragment without checking its origin. Displaying it automatically loaded remote images, bypassing the click-to-load rule, including each time the conversation was reopened. Links in the fragment opened in the browser on click without first showing their destination. At Google's official address, Google supplies the fragment itself.
- **Impact.** With an unofficial address, remote images could disclose your IP address and when you opened the conversation. The suggestions could also include links whose actual destination was not visible.
- **Workaround for affected versions.** Follow the workaround for [S14](#s14-gemini-format-api-keys-could-follow-a-redirect-to-another-address).
- **Fix (0.1.0-r.12).** StarBench displays suggestions only from Google's official address. The suggestions frame no longer loads any remote content, including in previously saved conversations.
- **Verification.** Loaded in a hidden window using the app's security policy.

#### S16. Search result titles were treated as the model's own words

- **Affected versions.** Starting with 0.1.0-r.10, which introduced web search.
- **What happened.** The titles and URLs of pages found by web search were included verbatim as part of the model's own reply in subsequent requests.
- **Impact.** Instructions supplied by a web page's author through a title could appear more credible to the model because it tends to trust its own words. This made manipulation through web pages more effective without directly bypassing approval dialogs.
- **Workaround for affected versions.** Turn off web search when working with sensitive material or using Full access.
- **Fix (0.1.0-r.12).** StarBench cleans titles before including them, removing line breaks, square brackets, and invisible characters, and limiting their length. URLs are escaped as a browser would escape them.
- **Verification.** Inferred from code review.

#### S17. Changes to the permission mode sometimes did not take effect

- **Affected versions.** Starting with 0.1.0-r.10.
- **What happened.** There were two cases. If you switched modes after pressing Send (发送) in a new conversation but before the turn actually started (usually one or two seconds), the button showed the new mode, but the turn still used the mode selected when you pressed Send. A mode selected during manual context compaction was not saved. Reopening the conversation restored the old mode.
- **Impact.** If the previous mode was more permissive, operations that should have prompted you ran without asking.
- **Workaround for affected versions.** Wait until the turn starts before switching modes, or stop the turn, select the mode, and resend.
- **Fix (0.1.0-r.12).** Mode changes during sending or compaction are now applied and saved. The button shows the mode actually in effect.
- **Verification.** Inferred from code review.

#### S18. Deleting a running conversation could write it back to disk

- **Affected versions.** 0.1.0-r.11 and earlier, back to the first version.
- **What happened.** If a running conversation was deleted, the end of the turn wrote the whole conversation back to disk and it reappeared in the sidebar. Normally the sidebar's delete button is disabled during a turn. This happened only after a page reload (Ctrl+R, see [B23](#b23-default-electron-shortcuts-remained-active-ctrlr-and-ctrlshifti)) or if the turn had been started outside the composer.
- **Impact.** A conversation you believed you had deleted remained on your computer.
- **Workaround for affected versions.** Stop the turn before deleting the conversation. If a deleted conversation reappears, delete it again.
- **Fix (0.1.0-r.12).** A late save no longer writes a deleted conversation back to disk.
- **Verification.** Independently inferred in two code reviews.

#### B19. Deleting a conversation or signing out of ChatGPT during an approval prompt left the turn running

- **Affected versions.** 0.1.0-r.11 and earlier. The deletion issue dates back to the first version. The sign-out issue dates back to the introduction of ChatGPT sign-in.
- **What happened.** Deleting a conversation or signing out of ChatGPT in Settings while the model was waiting for you to allow or deny a call left the turn waiting indefinitely.
- **Impact.** After signing out, you could end the turn by returning to the conversation and selecting **Stop** (停止) or answering the prompt. After a page reload, only restarting the app would clear the conversation's running state.
- **Workaround for affected versions.** Answer the approval prompt or select Stop before deleting the conversation or signing out.
- **Fix (0.1.0-r.12).** Deleting a conversation or signing out automatically treats pending approvals as denied, and the turn ends right away.
- **Verification.** Inferred from code review.

#### B20. Each step rewrote the entire conversation file when it contained images

- **Affected versions.** Starting with 0.1.0-r.10, which introduced attachments.
- **What happened.** Images in messages were stored as base64 text in the conversation file. Every model step copied the entire conversation, including all its images, and wrote it to disk twice.
- **Impact.** A 4 MB image over a full 50 steps resulted in about 560 MB of disk writes. Each later turn continued to rewrite the image. Long conversations slowed down and produced more disk wear.
- **Workaround for affected versions.** In an image-heavy conversation, start a new one when you reach a natural stopping point.
- **Fix (0.1.0-r.12).** Images are written once, when sent, to `attachments\<会话>\` in the data directory. The conversation file records only the filename, and each step no longer rewrites the entire file. StarBench reads the images when you reopen the conversation and removes them when you delete it. Images in older conversations are moved out the next time you continue them.
- **Verification.** Inferred from code review. The figures were calculated from the code.

#### B21. Undoing two changes to one memory in the wrong order restored the wrong result

- **Affected versions.** 0.1.0-r.11.
- **What happened.** When the model created and then updated the same memory in one turn, the notice showed two Undo (撤销) actions. Undoing creation before undoing the update restored the first version of the entry.
- **Impact.** A memory you believed you had undone was still there.
- **Workaround for affected versions.** Undo actions from bottom to top, or delete the entry on the Memory page.
- **Fix (0.1.0-r.12).** If the same entry has changed again, StarBench declines to undo the earlier action. The notice asks you to undo the later change first and no longer restores the old version.
- **Verification.** Reproduced in testing.

#### B22. Long memories edited by hand were truncated

- **Affected versions.** 0.1.0-r.11.
- **What happened.** For a memory file edited by hand, StarBench read only the first 150 characters of the single-line entry and the first 2000 characters of the details.
- **Impact.** A later undo of a deletion, or a move on the Memory page, rewrote the file and permanently lost the remaining text.
- **Workaround for affected versions.** Stay within both length limits when editing files by hand.
- **Fix (0.1.0-r.12).** StarBench reads a manually edited long memory in full and writes it back in full after an undo or move. The list includes only the first 150 characters of the entry, with a trailing +. The model can use recall to read the full text. To edit that entry on the Memory page, shorten it before saving.
- **Verification.** Reproduced in testing.

#### B23. Default Electron shortcuts remained active (Ctrl+R and Ctrl+Shift+I)

- **Affected versions.** All versions.
- **What happened.** The app did not define its own menu. Electron's default menu was hidden, but its shortcuts were still active.
- **Impact.** Reloading with Ctrl+R lost pending approval prompts and the running state, which triggered [S18](#s18-deleting-a-running-conversation-could-write-it-back-to-disk) and [B19](#b19-deleting-a-conversation-or-signing-out-of-chatgpt-during-an-approval-prompt-left-the-turn-running). Ctrl+Shift+I opened developer tools.
- **Workaround for affected versions.** Avoid pressing Ctrl+R.
- **Fix (0.1.0-r.12).** The packaged app uses its own menu and removes the reload and developer tools shortcuts. Editing, zoom, full-screen, and close-window shortcuts still work. The unpackaged development build is unchanged.
- **Verification.** The default menu was inspected in the Electron runtime. The packaged app was not tested separately.

#### B24. The folder trust dialog had Trust folder selected by default

- **Affected versions.** Starting with 0.1.0-r.10, which introduced folder trust.
- **What happened.** The **Trust folder** (信任文件夹) button initially had focus when the dialog appeared.
- **Impact.** If you happened to press Enter as the dialog opened, the folder was immediately trusted.
- **Workaround for affected versions.** Read the dialog before pressing a key.
- **Fix (0.1.0-r.12).** Focus starts on **Cancel** (取消) when the trust dialog opens. Pressing Enter does not trust the folder.
- **Verification.** Inferred from code review.

#### N25. The provider visits URLs requested by web search

- **Affected versions.** Starting with 0.1.0-r.10, which introduced web search.
- **What happened.** The app sends the search terms and URLs to the model provider. The provider then searches and visits those URLs. The README previously described only the first step, saying that the data was sent only to that model provider.
- **Impact.** A model influenced by instructions hidden in a page or file may include conversation content in the URL it requests. The destination website then receives that content.
- **Workaround.** Turn off web search when working with sensitive material.
- **Resolution.** This is how web search itself works. The app cannot block it. The README wording has been corrected.

#### B26. Truncation left half a character and every later turn failed

- **Affected versions.** 0.1.0-r.13 and earlier, back to the first version.
- **What happened.** StarBench truncates oversized content. It used to cut at a fixed length. Emoji and some less common Chinese characters occupy two code units. Cutting between the two left half a character. This affected three kinds of content.
  - The conversation kept tool results over 30,000 characters (file reads, command output, search, MCP tools, and so on), search-result lines over 300 characters, long page titles and URLs in web search records, and excerpts used during context compaction.
  - The affected content sent with every request consisted of overlong MCP tool descriptions, Skill descriptions, and custom prompts, along with manually edited memories over 150 characters.
  - The beginning of a message used to generate a conversation title.
- **Impact.** The model provider rejected requests containing half a character. DeepSeek returned 400 and said the request was not valid JSON. Other providers were not tested individually.
  - If the incomplete character was saved in a conversation, every later turn in that conversation failed and it could not continue.
  - If it was in content sent with every request, conversations using that content failed until the text was changed.
  - If the title-generation request failed, the only effect was that the title stayed unchanged.
- **Workaround for affected versions.** If just one conversation is stuck, continue in a new one. Have the model read large files in sections, such as a few hundred lines at a time, to avoid truncation. If every conversation fails, check for long tool descriptions, Skill descriptions, custom prompts, or memories. Shorten the text or remove the emoji at the cutoff.
- **Fix (0.1.0-r.14).** All truncation now occurs between complete characters. Before sending the request to the model provider, StarBench checks the whole request once more and replaces any unpaired code units with the Unicode replacement character (U+FFFD). Affected conversations can continue immediately after updating, without editing the conversation file.
- **Verification.** The tool-result case was reproduced with the real DeepSeek service. For the other cases, local mock services confirmed the outgoing request contained half a character.
