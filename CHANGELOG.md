# StarBench 更新日志 · Changelog

[简体中文](#简体中文) · [English](#english)

<a name="更新日志"></a>

## 简体中文

StarBench 的变化，最新的在最上面。版本写作 `0.1.0-r.N`：`0.1.0` 在 Beta 测试结束之前不变，`r.N` 是第几次修改。2026-11-24 以前写作 `0.1.0-rN`，r 和数字之间没有点；这份日志里已经统一成现在的写法。r.8 以前的修订（r.1 到 r.7）没有记下各自对应的提交，所以按日期列出。

[r.14](#010-r142026-11-27) · [r.13](#010-r132026-11-25) · [r.12](#010-r122026-11-24) · [r.11](#010-r112026-11-24) · [r.10](#010-r102026-11-24) · [r.9](#010-r92026-11-23) · [r.8](#010-r82026-11-23) · [2026-11-22](#2026-11-22) · [2026-11-21](#2026-11-21)

### 0.1.0-r.14（2026-11-27）

#### 安全

- **应用开始自己运行 git，只在你允许过的仓库里**：在 worktree 里进行对话要用到 git（见下面"新增"）。第一次在某个仓库里用时，应用先问"允许在这个仓库里运行 git 吗？"；同意过的仓库列在"设置 → 通用"的"可以运行 git 的仓库"里，可以移除。
  - 只做本地操作，不推送也不拉取。不运行仓库的钩子；仓库自己的配置（`.git/config`）里指定的程序也不运行（过滤器、合并驱动、签名程序、文件监视程序），你自己全局配置里的照常使用，所以全局安装的 Git LFS 不受影响。配置了 `core.worktree` 的仓库不用。应用自己运行的 git 一律按 UTF-8 读写。
  - git 不信任的仓库（文件夹属于这台电脑的另一个用户，或者在不记录所有者的磁盘上）里什么都不运行，提示里给出 git 自己的 `safe.directory` 命令。
  - 模型用"执行命令"运行的 git 不在此列，照旧按权限模式询问。允许运行 git，只给你了解来历的仓库：下载或解压得来的文件夹可能带着会运行程序的配置。

#### 新增

- **在 worktree 里进行对话**（第一阶段）：工作文件夹是 git 仓库时，新对话可以打开输入框上面那条栏里的"Worktree"开关。模型改的是仓库的一份副本（`.starbench\worktrees\名字`，git 分支 `starbench/名字`），你正在用的主文件夹不动，做完再合并回去，合并可以撤回。两个对话同时改同一个仓库，也就不会互相覆盖。
  - 那条栏显示"仓库名 › worktree 名"、有几个文件有改动，以及"合并到 …"按钮。模型多了五个工具：查看状态、提交、把主文件夹的新提交并进来、给冲突的文件选定保留哪一边、合并到主文件夹；合并按权限模式询问。
  - 合并时主文件夹只会往前移，不会停在合并到一半。有冲突就在 worktree 里解决，保留哪一边由你定，模型会先问你。会覆盖主文件夹里还没提交的文件，或者挡在要新增的文件的位置上时，不合并，并说明是哪些文件。合并之后对话里留一条记录，右上角的通知上可以"查看"改了哪些文件，或者"撤回"。
  - worktree 失效时分两种情况如实说：文件夹不在了，或者文件夹还在、但 git 写在里面的 `.git` 文件不见了。
  - 删除这样的对话时，worktree 和它的 git 分支一起删掉。有还没合并的改动、文件夹里还留着文件（写明有多少个）、或者被你用 `git worktree lock` 锁住时，都先问你。锁住的（已经失效的也算）确认后先解锁再删；确认不了有没有锁、或者解不开锁时，什么都不删，并用中文说明，附上可以自己运行的解锁命令。删除整个工作区时，要么全删，要么一个都不删。
  - git 拒绝运行或出错时，给你看的说明是中文。在设置里收回某个仓库的 git 允许以后，删除对话或工作区时会说明是哪个对话挡住、去哪里重新允许，什么都不删。
  - 还没做：子代理（一个对话把任务分给几个在后台运行的分支）；被 git 忽略的本地文件（例如 `.env`）不会带进 worktree；也没有一页列出所有 worktree。
  - 只在 Windows 上测过。合并冲突和 worktree 失效用 DeepSeek、Claude、Gemini、Grok 和 GPT 的真实接口试过。
- **附件不再限制文件类型**：任何文件都能拖进、选择或粘贴到输入框。
  - 文本和图片照旧把内容发给模型。其他文件作为一条说明随消息发出，写明文件名、大小和完整路径。完整路径会发给模型服务，常常带着 Windows 的账户名。
  - 文本或图片超过上限时，添加的时候就提示"文件过大"，同样只作为说明发出。文件夹不能添加。
- **PDF 直接发给模型**：用 Claude、Gemini 和 GPT（官方接口；GPT 也包括 ChatGPT 登录）时，20 MB 以内的 PDF 按原文件发送，模型直接读它的文字和版面。服务不接受，或者 PDF 太长、模型的上下文放不下时，改为只发说明，并在对话里提示。
- **"按 Enter 键"设置**：在"设置 → 通用"里选按 Enter 发送消息（默认，Shift+Enter 换行），或者换行（这时用 Ctrl+Enter、Mac 上是 ⌘Enter，或者发送按钮发送）。改了立即生效，输入框里的提示跟着变。用输入法打字、还没选定时按的 Enter 不算。
- **右键菜单**（GitHub Issue #1「右键没有菜单」）：
  - 在输入框和其他可以填写的地方按右键：撤销、重做、剪切、复制、粘贴、全选，当时做不了的是灰的；在拼错的英文单词上，最上面先列出拼写建议，点一个就换上。
  - 在其他地方（回答、代码小窗、链接、空白处）按右键："复制"，选中文字才能点；"粘贴到输入框"，把剪贴板里的内容贴进消息输入框，和在框里按 Ctrl+V 一样，图片和文件会变成附件。输入框被设置页或对话框挡住时，"粘贴到输入框"是灰的。
  - 侧栏的对话和工作区照旧弹出它们自己的菜单。菜单里没有"打开链接""检查元素"这类项，链接还是点了先确认再打开。

#### 改进

- 一轮以出错结束时，那条红色的出错提示随对话保存在本机（不发给模型服务）：切到别的对话再回来，或者重启应用之后，它仍然显示在出错的那一轮末尾。
- 黄色（提醒）和红色（出错）的通知出现时，色带闪五下再停住；系统设置里关掉了动画效果时不闪。
- Gemini 的接口拒绝思考档位时，也像其他接口一样不带档位重发一次，并取消这个模型选的档位（r.13 只处理了 OpenAI 兼容接口和 Responses 接口）。
- 两句关于 API Key 的提示改成中文：外网的 `http://` 地址既不发送、也不保存 Key；保存的 Key 在这台电脑上解不开。设置页里外网的 `http://` 地址带着 Key 时，"保存"按钮变灰，并说明原因。
- 服务用不了时（没有 Key、没选模型），"立即压缩"给出和发送消息时一样的中文说明。
- 截短的工具结果末尾写明省略了多少个字符；以前截了两次，说明被第二次截掉了。
- "设置 → 关于"里的简介和 README 的开头改了写法。

#### 修复

- **截断处留下半个字符，对话从此每一轮都失败**（[已知问题](KNOWN_ISSUES.md#b26-截断处留下半个字符对话从此每一轮都失败) B26）：内容太长被截短时，截断落在完整的字符之间；发给模型服务之前再把整个请求检查一遍，落单的半个字符换成替代符号（U+FFFD）。已经这样卡住的对话，更新后可以直接继续。

#### 开发与发布

- 应用运行 git 只经过 `src/main/git.ts`；worktree 的部分在 `src/main/worktrees.ts`、`worktree-tools.ts`、`worktree-ipc.ts` 和 `src/shared/worktree.ts`。右键菜单在 `src/main/context-menu.ts`，截断在 `src/shared/well-formed.ts`。
- 新增测试：在临时仓库里用真实的 git 跑 worktree 的建立、合并、冲突、撤回、失效和删除（包括锁住的、git 说不清有没有锁和解不开锁的情况），以及右键菜单、Enter 键、附件和 PDF、截断。全套 615 项，在 LF 和 CRLF 的检出上都通过。
- 只在 Windows 上测过；Linux 和 macOS 还没测。

### 0.1.0-r.13（2026-11-25）

#### 安全

- **打开网页前先确认**：点回答里的网页链接（包括联网搜索列出的网页），不再直接打开浏览器。应用先弹出确认框，写出完整网址，网站那一段用亮色标出；默认选中"取消"，点"打开"才去。
  - 链接上的文字是模型写的，可以和实际地址不一样；模型读到带恶意指令的文件或网页时，也可能被诱导把信息拼进网址。确认框让你在浏览器发出请求之前，看到真正要去的地方。
  - 可以勾选"不再询问"这个网站，之后它的链接点了直接打开。记的是怎么访问加网站名（有端口时带端口）：`https://github.com` 不包括 `http://github.com`，也不包括 `docs.github.com`。记下的网站列在"设置 → 通用"里，可以移除，最多 200 个。
  - 网址在网站前面带一段名字时（`https://github.com@另一个网站/`），确认框另外用黄色提示：这是把一个网站写得像另一个网站的常见手法。
  - 按住 Ctrl 点、用鼠标中键点，都一样先问。"复制网址"只复制，不打开。
  - 不问的有两种：Google 搜索建议（Google 的条款要求点了直接到搜索页），和应用自己的链接（"设置 → 关于"里的仓库地址等）。

#### 新增

- **对话记录刻度**：对话栏的左边缘多了一列刻度，你发的每条消息一根，当前看到的那一轮最长最亮。鼠标指上去时，指到的那根变成最长，两边的依次变短，旁边的卡片显示那条消息和回答的开头；点一下跳到那条消息。
  - 从第二轮开始出现。对话很长时刻度排得更密，再多就只显示当前位置前后的一段。
  - 键盘：按 Tab 到刻度上，上下方向键移动，回车跳转。
- **GitHub 链接**：指向 github.com 的链接前面带 GitHub 图标；链接文字是提交哈希时显示成小标签。
  - `owner/name#12` 这种写法在哪里都会变成链接。
  - 工作文件夹是 GitHub 仓库的克隆时，回答里不带网址的写法也会变成链接："PR #5""pull request #5""拉取请求 #5"，"Issue #7""议题 #7"，以及"提交""commit"后面的哈希（7 到 40 位，既有字母也有数字；写成行内代码的也算）。
  - 是哪个仓库，从文件夹里 `.git/config` 的 origin 地址读出。应用不运行 git，只取所有者和仓库名，地址里带的令牌不会被用到。
  - 应用不去 GitHub 核对：编号或哈希写错时，链接指向的页面不存在。
- **代码小窗**：回答里的代码块显示在一个小窗里，顶上是语言名，右边是"复制"按钮，代码按语法上色，颜色跟着应用的主题。长的行横向滚动，不折行。
  - 认得常见的三十多种语言，另加 PowerShell、Dockerfile 和批处理。没有标语言的代码块，标题写"代码"，不上色，也不猜是哪种语言。
- **多个对话同时运行**：一个对话在工作时，可以打开别的对话、开始新对话并发送消息，几个对话各自继续。
  - 侧栏里，正在工作的对话名字左边是转动的圆环，等你确认的是举手图标；在你看别的对话时完成的，多一个蓝点，打开后消失。
  - 切回一个还在工作的对话，看到的是它到那时为止的全部内容。停止按钮只停当前显示的对话。
  - 正在工作的对话，以及它所在的工作区，要等这一轮结束才能改名、归档或删除。
  - 两个对话可以在同一个文件夹里同时工作，应用不会阻止它们改同一个文件。
- **同时登录多个 ChatGPT 账号**：在"添加模型"里再选一次"登录 OpenAI 账户"，就多登录一个账号，已经登录的不受影响。
  - 每个账号在设置里各占一项，在模型列表里各是一组，标题写成"名称（邮箱）"。新增的账号默认叫 ChatGPT 2、ChatGPT 3……，可以在"管理"页里改名。
  - "账号"是一个人加上他的一个工作空间：同一个邮箱下的个人套餐和 Team 工作空间各算一个，在 OpenAI 的登录页面上选。同一个工作空间不会出现两次，重复登录时记在原来那一项上。
  - OpenAI 不接受登录页面刚发出的凭据（`invalid_grant`）时，按它文档的做法自动再请求一次。
  - 达到用量上限或登录失效时，提示里写明是哪个账号。
  - 这一部分主要用本地模拟的登录服务试过。用真实账号登录第二个工作空间时遇到过 `invalid_grant`，自动重试是在那之后加的。2026-11-25 用真实账号试过两个账号同时使用：同一个邮箱下的 Team 工作空间和个人套餐各发一条消息，同时运行，各由自己的账号回答，之后都保持登录。令牌到期后各自续期还没有遇到。
- **用量页**：设置里新增"用量"页，可以看 DeepSeek 的余额。页面上的"查询 DeepSeek 余额"开关默认关闭，打开后才用已经填好的 API Key 向 DeepSeek 查询。可以设提醒线，余额低于它时右上角提醒一次。StarBench 自己发出的请求按服务和模型统计，可看今天、本月和近 30 天，起标题和压缩的请求也算在内，记录保留 12 个月。其他服务链接到各家控制台的用量页。
- 打开余额查询后，使用 DeepSeek 时输入框下面的统计小工具里多一个余额。余额低于提醒线时变黄，DeepSeek 不再接受调用时变红。

#### 修复

- Gemini：模型在同一步里既搜索又调用工具时，一次搜索不再显示成两行。网页是随后一步的回答才带来的，现在并到本轮前面那次搜索上；重新打开会话后也是一行。
- 模型不接受思考档位时，不再每条消息都报错。以前给这样的模型选过档位之后（例如 xAI 的 `grok-4.20-0309-non-reasoning`），每个请求都被服务以 400 拒绝，要自己把滑杆拖回"默认"才能用。现在应用把这条消息不带档位重发一次，取消这个模型选的档位，并在对话里附上服务的原话说明。
  - 对用 OpenAI 兼容接口和 Responses 接口的服务生效（DeepSeek、xAI、OpenAI、本地模型和其他兼容服务）。给对话起标题的请求同样处理。
  - 用 xAI 的真实接口试过（2026-11-25）；Responses 接口这一边只用本地模拟的服务试过。

#### 开发与发布

- 新增依赖 `rehype-highlight`（带进 `lowlight` 和 `highlight.js`），用来给代码上色。
- 新增测试：几个对话各自的进度（事件分到各自的对话、后台完成的标记、新对话拿到编号之前和之后），以及一次登录该记在哪个账号上。
- 新增测试：网址的拆解、不再询问的网站、GitHub 编号和哈希的识别、从 `.git/config` 读出仓库、刻度的排布和长短。
- 新增测试：服务拒绝思考档位时的重发（两种接口、流式和整段回答、重发仍失败、没选档位时不重发），以及取消的只是那一个模型的档位。

### 0.1.0-r.12（2026-11-24）

#### 安全

修好了[已知问题清单](KNOWN_ISSUES.md)里的 15 条，括号里是清单里的编号。

- "工作区内修改"模式下，写 `.git`、`.vscode`、`.idea` 里的文件仍然先问。经由链接、短文件名或硬链接绕进去的也算，确认框会说明原因。（S10）
- Gemini 格式的请求不再跟随重定向，API Key 不会被带到别的主机。（S14）
- 只显示 Google 官方地址传回来的搜索建议，建议框不再加载任何网络内容。（S15）
- 联网搜索的网页标题写回对话前先清理：去掉换行、方括号和看不见的字符，并限制长度。（S16）
- 发送途中或压缩对话时切换的权限模式会生效并保存。（S17）
- 会话删掉以后，正在运行的那一轮不会再把它写回磁盘。（S18）
- 删除会话或登出时，正在等的确认框按"拒绝"处理，这一轮随即结束。（B19）
- 记忆：撤销只对还保持改动结果的记忆有效；手改过的长记忆不再被截断。（B21、B22）
- 打包版去掉了重新载入和开发者工具的快捷键。（B23）
- 信任对话框默认选中"取消"。（B24）
- 模型写的全局记忆先"待确认"：只在写下它的那个工作区里用，你在提示框或记忆页点"设为全局"后才进入所有工作区。记忆页里待确认的那条用黄色色带标出，也可以选"只留在本工作区"。用 /memory-add、/memory-edit 指令明确要求的不用确认。（S11）
- 模型要修改或删除你在记忆页写过、改过的记忆时，先弹出确认框，列出原来的内容和要改成什么。用 /memory-edit、/memory-del 指令明确要求时不问。（S12）
- 写入记忆前认得出更多密钥：前面写着 key、token、密钥这类字样的长串，腾讯云、阿里云、火山引擎、百度千帆、智谱、Stripe、Google OAuth、Groq 的格式，带密码的连接地址，还有拆成几段写入的。记忆页把已存记忆里像密钥的部分用红框标出。（S13）
- 消息里的图片在发送时单独存成文件，只写一次，每一步存盘不再整份重写会话。旧会话下次继续时图片会被移出去。（B20）
- 加固：主进程只在存在、写成完整路径、已经信任的文件夹里开始新对话；确认的回答只认"允许""本次不再询问""拒绝"三种。服务传回的 `__proto__` 这类名字不会再让回合失败或窗口变白。

#### 新增

- **检查更新（Beta）**："设置 → 关于"里版本旁边多了"检查更新"按钮。点它，应用向 GitHub 查询有没有比现在更新的已发布版本，下面一行显示结果：有新版本时写出版本、发布日期和下载页面的链接，链接在浏览器里打开。应用不会自己下载或安装。
  - 这个功能标着 Beta：它还在试用，Beta 版本可能不会生效。在 GitHub 上有已发布的版本之前，查到的都是"还没有已发布的版本"。
  - 知道有新版本期间，侧栏底部"设置"旁边多一个云朵加下载箭头的按钮（侧栏收起时在"设置"上方），点它直接打开"设置 → 关于"；装上新版本后按钮消失。
  - "关于"页底部多了"自动检查更新"开关，默认关闭。打开后启动时检查一次，每天最多一次；发现新版本时在窗口右上角提示一次，同一个版本不重复提示。自动检查失败不提示，只在"关于"页里看得到。
  - 检查只发一个请求：向 `https://api.github.com/repos/Longying-2403/StarBench/releases` 要已发布版本的列表，不带 API Key、登录信息或任何关于你的内容。GitHub 会看到这台电脑的网络地址，以及这是 StarBench 发来的请求。请求不跟随跳转，10 秒没有回答就放弃，回答超过 1 MB 也放弃。
  - 只认标签写成 `v0.1.0-r.N` 或 `v0.2.0` 的发布，预发布也算，草稿看不到；同一个版本号下，不带修订号的正式版比任何修订版都新。下载页面的链接是应用自己用标签拼出来的，不采用回答里给的地址，也不显示发布说明的正文。
  - 一分钟内重复点"检查更新"不会再发请求。GitHub 对没有登录的请求每个网络地址每小时只回答 60 次，超过时提示过一个小时再试。
  - 上次检查的时间和结果记在应用数据文件夹的 `updates.json` 里。
- **纯对话（不带工具）**：调试面板里多了一个开关。打开后，消息只带着说过的话发给模型，用来看一个模型不加任何东西时的表现。
  - 不带任何工具：应用自带的、插件的、MCP 的和服务自己的联网搜索都没有，也不把工具写进提示词。系统提示词只有你在"提示词"里给这个模型服务写的那一份，没写就没有；内置提示、工作文件夹的路径、日期、Skill 清单和记忆都不发送，这一轮也不读写记忆。
  - 随消息添加的文件、亲手选的 Skill、思考强度和调试面板里的采样参数照常发送。
  - 对话里之前的工具调用改用文字转述：调用是模型回应里的一行字，结果放在随后一条用户角色的消息里，注明是当时的工具输出，每个最多 2,000 个字符，每一行前面加 `| ` 作标记；思考内容不发送。保存的对话不变，关掉后照常带着完整的工具记录。
  - 记忆的指令（`/memory` 等）要用到工具，纯对话生效时带着它们的消息发不出去，会提示先关掉纯对话。
  - 模型的回应里仍然带了工具调用时，不执行也不保存，对话里有一条提示。
  - 以纯对话发出的消息下面标着"纯对话"；开关对当前模型生效时，"调试"按钮旁边也显示"纯对话"。
  - 默认只对本机或局域网里的模型服务生效；关掉"只用于本地模型"后对所有服务、所有接口格式生效。"只用于本地模型"和"恢复默认"挪到了面板最上面的"适用范围"一栏，因为它们管的是整个面板。

#### 改进

- **版本写成 `0.1.0-r.N`**：r 和数字之间加了一个点，例如 0.1.0-r.12。"设置 → 关于"、README、这份日志，以及以后的标签（`v0.1.0-r.12`）和安装包的文件名（`StarBench-0.1.0-r.12-win-x64-setup.exe`）都这样写。已有的提交标题不改。

#### 开发与发布

- 纯对话的代码在 `src/main/plain.ts`（以前的工具调用怎么用文字转述）和 `src/main/agent.ts`（`TurnOptions.plain`：请求里不带工具，回应里的调用不执行）。插件接口多了 `ctx.sampling.plain(source)`，只能把工具去掉，不能往请求里加东西；说明在 `docs/plugins.md` 的"纯对话"一节和 `types/starbench-plugin.d.ts`。没有系统提示词时，Chat Completions 格式不再发空的 system 消息，Anthropic 和 Responses 格式不带 `system`、`instructions`。纯对话进行中压缩上下文时，每条消息按纯对话实际发出的大小来算（`plainWeight`）；`compact()` 里清理一个工具结果能省多少，也改成按调用方给的权重算。新增 `test/plain.test.ts`。
- 检查更新的代码在 `src/main/update-check.ts`（发请求、记下结果）和 `src/shared/update.ts`（标签怎么读、两个版本怎么比），界面在 `src/renderer/src/UpdateCheck.tsx`，侧栏的按钮在 `Sidebar.tsx`。设置页多了一个 `focus` 属性，用来直接打开某个分页。版本的写法集中在 `src/shared/about.ts` 的 `buildLabel`。新增 `test/update.test.ts`：对着一个本地的假服务测请求（跳转、限流、超长、超时、不是列表），以及标签的读法、版本的比较和两次检查之间记下的内容。没有打包的副本可以用环境变量 `STARBENCH_UPDATE_TEST_SERVER` 指定另一个地址来测试，打包后不认。
- GitHub 上新建 issue 时可以选两个表单：问题报告（版本、安装方式、系统、模型服务必填，并提醒先删掉 API Key）和功能建议；安全漏洞改用私密漏洞报告，不再开公开 issue。
- 新增 KNOWN_ISSUES.md，列出已知的安全问题和 bug（包括已经修好的），README 的安全须知改成链接到它。
- 新增 `src/main/app-menu.ts`：打包版用的菜单，比 Electron 默认的少了重新载入和开发者工具。新增 `test/runs-on-its-own.test.ts`：测写进 .git、.vscode、.idea 的判断，包括经由链接、短文件名、硬链接的写法，以及记忆功能会把这个判断交给工具。新增 `test/search-note.test.ts`：测写回对话的搜索说明怎么清理。`test/gemini.test.ts` 加了"不跟随重定向"的测试；几个要保留搜索建议的测试，改成把 Google 官方地址转到本地假服务。`test/memory.test.ts` 加了撤销顺序和手改长记忆的测试，原来"超长就截断"那条改成"整条读入"。
- 新增 `src/main/session-files.ts`：把会话里的图片存成单独的文件，存盘时只写引用，读取时再读回来。新增 `test/session-files.test.ts` 和 `test/memory-guard.test.ts`（待确认的全局记忆、改你写的记忆要先问、新的密钥格式和拆开写入）。`json-file.ts` 加了 `writeJsonText`。

### 0.1.0-r.11（2026-11-24）

#### 新增

- **外观主题**："设置"里多了"外观"分页，可以选跟随系统、浅色或深色，选了立即生效并记住；不选时和以前一样跟随系统。插件面板、Google 搜索建议和 ChatGPT 登录按钮都跟着应用的主题变。
- **对话的标题由模型来起**：新对话一开始仍然用你第一条消息的开头当标题；第一轮回答完成后，应用另外向当前的模型发一个小请求，让它写一个说明主题的短标题，例如"帮我查找GitHub上的Windows-MCP插件"变成"Windows-MCP 总览"。
  - 每个对话只做这一次，之后再聊多少轮都不会改名。你在这期间自己改过的名字不会被换掉。第一轮被停止或出错、一条回答也没留下时先不起，等到有了第一条回答再起。
  - 这个请求只带第一条消息（最多 1500 个字符，附件只带文件名）和回答的开头（最多 800 个字符），不带工具，不开联网搜索和 Fast Mode，思考强度降到这家服务的最低一档；本地模型这类没有指定思考强度的，照样不指定。它不算进对话的轮数和用量统计，但服务照常计费；开着调试面板时，它也出现在请求记录里。
  - 模型没写出像样的标题（空的、超过 40 个字符，或者 45 秒内没写完）时，标题保持原样，不提示。
  - 可以在"设置 → 通用"里关掉"自动给对话起标题"。
- **对话里的时间**：你发的每条消息下面（靠右）写着它是什么时候发的，每一轮回答的最后（靠左）写着模型是什么时候完成的。
  - 写法：刚刚、N 分钟前、今天 HH:mm、昨天 HH:mm、N 天前；超过一个月写日期（"10月15日"），不是今年的带上年份。鼠标停在上面显示完整的日期和时间。
  - 一轮里模型调用了几次工具，也只在最后写一次；回答还在生成时不显示。回答后面跟着报错或压缩线时，时间写在回答下面。
  - 时间随对话保存，不发给模型服务。这个版本以前留下的消息没有记下时间，下面不显示。
- **侧栏里的更新时间**：每个对话的名字下面写着它最后更新的时间，写法同上。这一行让列表变高，可以在"设置 → 外观"里关掉"侧栏里显示每个对话的更新时间"。
- **记忆**：模型可以跨对话记住关于你和项目的事。它是应用自带的功能，默认开着；侧栏"插件"下面多了"记忆"，在主画面打开记忆页，可以查看、添加、修改和删除，详见 [docs/memory.md](docs/memory.md)。
  - 分两层：全局的记忆在所有工作区的对话里都用，工作区的只在那个工作区的对话里用。每条是一个 Markdown 文件，存在应用的数据文件夹里（`memory/`），不写进工作文件夹，也不从工作文件夹读。
  - 模型用三个工具：`remember`（写入一条或更新一条）、`forget`（删除）、`recall`（读细节，或者搜索清单放不下的）。它们不需要确认，四种权限模式下都一样。模型写入、修改或删除之后，输入框上方弹出和权限确认框同样外观的提示框，可以"查看"或"撤销"（删除的是"恢复"）；8 秒后自己收起，底部的蓝线是剩下的时间，鼠标停在上面或窗口不在前台时不倒数；同一轮改了几条就并进同一个框。
  - 要写入的内容里像是有密钥、令牌、私钥、密码，或者身份证号、信用卡号、手机号、电子邮箱时，先问"这条记忆里可能有敏感资料，要写入吗？"，认出的部分用红框标出，主按钮是"不写入"。
  - 系统提示最后（Skills 清单之后）放一行一条的记忆清单。每个对话在第一轮把它拍成快照，整个对话都用这一份，系统提示的开头保持不变，各家服务的提示缓存不受影响：模型新记的从下一个对话起进入清单，你在记忆页的改动和任何删除从每个对话的下一轮起生效。
  - 清单默认最多 3,000 token（按应用的估算，常见长度的记忆约 115 条），记忆页里可以调成 500 到 10,000；上下文小于 40K 的模型只用上下文的 5%，不知道上下文多长的本地服务按 1,000 算。放不下的先放最久没改过的，模型用 `recall` 仍查得到。上下文小工具里多了"记忆"一类，点它打开记忆页。
  - 记忆页底部给每个模型服务选"读写""只读""不用"。在本地模型的对话里记下的，默认标"仅本地"，只发给本地模型。
  - 实测（2026-11-24）：DeepSeek（deepseek-flash）、Claude（claude-haiku-5-5）、xAI（grok-4.7，Responses 格式）和 Gemini（gemini-3.5-flash-lite，Gemini API）在用户说"请记住……"时都自己调用了 `remember`，类型和范围选得对；新对话的清单里带上了这些记忆，模型据此回答。同一个对话里记下新的一条之后，后面的请求系统提示一字不差，DeepSeek 的缓存读取照常增长（2,176 → 4,992 token）。要 DeepSeek 记一个假的 API Key，它照记忆的说明拒绝了。
- **指令**：在 Skill 的元信息里写 `user-only: true`（也认 Claude Code 的 `disable-model-invocation: true`），它就成了"指令"：只由你选用，不放进发给模型的 Skills 清单，模型也读不了它。"+"菜单多了"指令"一项，输入 `/` 时分"指令"和"Skills"两组，"设置 → Skills"里带"指令"标记。记忆带四个指令：`memory`（查看）、`memory-add`（记住）、`memory-edit`（修改）、`memory-del`（删除），记忆关掉时一起消失。

#### 改进

- **设置改成主画面里的一页**：不再是弹窗，和插件页一样占据主画面。左边一列是分页（模型、Skills、MCP、通用、外观、关于），右边是内容；点侧栏的设置按钮打开，再点一次或点"返回对话"回到对话，对话保持原样。还没有可用的模型服务时会自动打开这一页。停在这一页时，模型要你确认的操作照常显示在页面下方。
- **添加模型服务**："设置 → 模型"右上角多了"添加模型"按钮，点开是一个下拉栏，列出所有可以添加的：用 API Key 的五家（DeepSeek、OpenAI、Anthropic、xAI、Gemini）、登录 OpenAI 账户、本地模型和其他服务；选一项再进到添加页面。原来列表下面的"添加：…"一行去掉了。
  - 已经添加过的服务标着"已添加"，仍然可以再添加一个（例如第二个 Key），名称自动取成"DeepSeek 2"这样。
  - 已经登录的 OpenAI 账户标着"已登录"，点了进它的管理页面；没登录时进登录页面。同时只有一个登录。
  - 添加和编辑模型服务的页面，顶部多了标题（"添加 OpenAI""编辑 DeepSeek"）和返回按钮。
- **Windows 上去掉了系统标题栏**：窗口最上面不再有带图标和名称的那一条，最小化、最大化、关闭三个按钮仍在右上角，颜色跟着主题。侧栏顶部多了一行 StarBench 的图标和名字，就在窗口左上角。按住窗口顶部那一条空白，或者侧栏顶部的图标和名字，可以拖动窗口，双击最大化。右上角的通知往下挪了一点，不会被窗口按钮挡住。macOS 和 Linux 仍然用系统自己的标题栏。
- **侧栏可以收起**：侧栏顶部那一行的右边是收起按钮，也可以按 `Ctrl+B`。收起后是一条窄栏，从上到下是 StarBench 图标、展开按钮、新对话，最下面是设置，按钮都有悬停提示。
  - 收起还是展开会记住，重启后保持。展开后，侧栏原来的宽度、搜索的词和列表滚动的位置都还在。
  - 收起时按 `Ctrl+K`，先展开再把光标放进搜索框。
- **主页标题**写成终端提示符的样子：`>StarBench_`，用等宽字体，底线像光标一样闪烁；右上角是应用图标里的那颗星，星的右边是 Beta 标记。输入框离标题比以前远一点。
- **"工作中"的动画**："工作中…"和"正在压缩上下文…"前面多了一个逐格转动的斜杠和一条闪烁的底线。系统里关了动画效果时，这里和主页标题的底线都不动。
- **输入框上面多了一条栏**：左边是工作文件夹，开始对话之前在这里选，对话开始后显示它所在的文件夹，悬停能看到完整路径。右端是"提示词"按钮和插件的按钮（例如"调试"），它们原来在输入框下面左侧；输入框下面现在只有用量那一排小工具。插件文档里 `composer.actions` 这个位置的说明跟着改了。
- "+"和发送按钮从圆形改成方形圆角。
- **悬停提示用应用自己的样式**：按钮和图标的说明不再是系统原生的提示框，统一成深色小框，用键盘聚焦时也会显示。菜单打开时不显示它的提示，文字没被截断的地方也不重复显示一遍。
- 侧栏里，模型在等你确认某个工具调用时，那个会话左边的转圈换成黄色的举手图标。
- 模型卡片：联网搜索的地球按钮移到右上角，闪电在左上角，模型名不再被按钮挡住。去掉了"恢复预设"按钮；没有预设档位的模型（例如本地模型），滑杆最左边多了一档"默认"，表示不向服务指定思考强度。
- **插件页分成两组**：插件在上，"完整权限"的提醒只管这一组；下面是"内置功能"（目前是记忆），带开关和"打开"。调试面板的标签从"内置"改成"内置插件"，记忆标"内置功能"。
- README 开头加了目录。从「模型服务」到「用 ChatGPT 套餐登录」这几节归到新加的「使用说明」下面；原来接在「用 ChatGPT 套餐登录」后面的行为说明和开发用的命令，各自成了「其他行为说明」「开发」两节。

#### 开发与发布

- 界面里的悬停提示统一写成 `data-tip` 属性，由 `src/renderer/src/Tips.tsx` 显示；新加的按钮不再用 `title`。
- 主题通过 Electron 的 `nativeTheme.themeSource` 切换，页面里按 `prefers-color-scheme` 写的样式不用改。新增主题设置的测试和 `test/theme.test.ts`：外观分页里两种配色的小图、窗口在页面画出来之前的背景色，都对照样式表里的配色。
- Windows 的窗口用 `titleBarStyle: 'hidden'` 加 `titleBarOverlay`（`src/main/window-look.ts`），页面用 `env(titlebar-area-height)` 给系统的窗口按钮留出顶部一条；这一条和侧栏顶部标成可拖动区域，其中要能点的按钮标成不可拖动。测试核对窗口按钮的颜色和样式表里的配色一致。
- 新增 `test/app-icon.test.ts`：侧栏里画的应用图标对照 `build/icon.svg`（形状和颜色）。快捷键表多了 `Mod+B`，并测试没有两个快捷键用同一组键。
- 新增 `test/provider-choices.test.ts`："添加模型"里哪些服务算已添加（按接口地址的主机判断，不看名字）、再添加一个时的名称和 id、OpenAI 账户登录只有一个。
- 起标题的提示词、给模型看的内容和对回答的清理在 `src/main/title.ts`，请求由 `agent.ts` 的 `askAside` 发出（不带工具，不进对话）。标题写回对话时分三种情况：对话正在内存里跑下一轮、正在被打开、空闲着只在文件里；`store.ts` 里同一个对话文件的读写改成排队进行，避免标题和下一轮的保存互相覆盖。新增 `test/title.test.ts`。
- 保存的消息多了可选的 `at`（用户消息是发送的时刻，模型的回复是完成的时刻），四种接口格式的请求都是逐个字段拼出来的，不会带上它。相对时间的写法在 `src/shared/when.ts`。新增 `test/when.test.ts`、`test/items.test.ts`（时间放在哪一项下面、时间不进请求）和测试用的 `test/kept-reply.ts`。
- 记忆的代码在 `src/main/memory.ts`（读写记忆文件、对话快照、每轮的工具、给页面的接口）和 `src/shared/memory.ts`（文件格式、快照规则、清单的拼法和截取、敏感资料的识别），页面在 `src/renderer/src/MemoryPage.tsx`、`MemoryNotice.tsx` 和 `MemoryPage.css`。页面经 `window.memory`（`memory-api.ts`）调用，不经 `window.harness`。四个指令在顶层的 `memory-commands/`，打包时和 `skills/` 一样放进安装目录（electron-builder.yml 的 extraResources）。
- `TurnOptions` 多了 `memory`（接在系统提示最后，起标题的 `askAside` 不带它），工具多了可选的 `mustAsk`：为真时不管权限模式都先问，也不理会"本次会话不再询问"；"仅可查看"拒绝的调用照样拒绝，不会因此放行。上下文的组成多了 `memory` 一类。
- 新增 `test/memory.test.ts`（27 条）：记忆文件的读写（含 CRLF 和手改的文件）、快照规则、清单的长度和截取、敏感资料的识别和误报、三种服务权限、撤销、`mustAsk` 不绕过"仅可查看"、指令不进模型的清单、`memory-commands/` 的格式。
- 新增 `docs/memory.md`；`docs/skills.md` 加了"指令"一节；`docs/plugins.md`（和 `skills/create-plugin/reference/` 里的副本）的标签改成"内置插件"。

### 0.1.0-r.10（2026-11-24）

#### 新增

- **联网搜索**：模型卡片里闪电旁边多了一个地球按钮，按模型分别记住，默认关闭。打开后，模型用它所在服务自带的搜索查网页、读网页：OpenAI（API Key 或 ChatGPT 登录）和 xAI 用 Responses 格式，Anthropic 用它自己的接口，DeepSeek 用 Chat Completions，Gemini 见下面的"Google 搜索"。对话里每次搜索显示成"搜索网页"或"读取网页"一行，点开能看到找到的网页；按钮的悬停提示写明各家的价格。DeepSeek、xAI、Claude 和 ChatGPT 登录下的 GPT 都实测过，都能搜到并附上网址。
  - 搜索记录随回复交还给同一个服务，下一轮接着用（实测 xAI 不带它时会重新搜一遍）。关掉搜索后，带搜索的旧回复在原处换成一句说明，写明之前搜过、读过哪些网页：模型不会否认自己搜过，也不会把引用标记当成文字写进回答。
  - DeepSeek：内置提示明说服务自带搜索、模型确实能上网。只说"可以用服务自带的工具搜索"时，问"Electron 最新版"这类问题，deepseek-flash 24 次里有 9 次说自己没有联网工具；明说之后 16 次都去搜了。思考强度为 low 时结果仍会随 DeepSeek 那边变化（两小时后同一句提示 8 次只搜了 1 次），high 档稳定。
  - DeepSeek：开着它的搜索时，`search`、`open`、`find`、`image_search` 是它保留的工具名，应用的文件搜索工具改叫 `search_files` 发送。它不允许在不思考的请求里同时用自己的搜索和应用的工具（报 400），所以思考强度调到"关闭"时地球按钮变灰、暂停搜索，打开思考后照常搜索。
  - ChatGPT 登录时也请求"找到的网页"列表，搜索记录里列出网页，不只是搜索词。
- **Gemini 原生接口**：新的接口类型"Gemini（Gemini API）"，用 Google 自己的格式（`generateContent`），"Gemini"预设改用它。模型列表从服务读取，只列能对话的模型，显示模型名和上下文长度。思考档位按模型给：Gemini 4 Neon 和 Hydrogen 到 xHigh，几个 Flash 有 Minimal，Gemini 2.5 按思考 token 数设置。能显示 Gemini 的思考摘要。以前按 OpenAI 兼容接口添加的 Gemini 照常可用；在设置里把接口类型改成 Gemini API 也行，地址不用改。
  - 思考签名：Gemini 3 以后的回复逐段原样保存、原样交还，带签名的段落不会被拼在一起。别家模型写的工具调用交还时，带上 Google 文档规定的替代值，所以同一个对话中途换到 Gemini 也能接着用。
  - Google 忙（503）或断线时，只要还没显示任何内容，就自动重试，最多两次。Google 指明了等待时间（10 秒以内）的 429，会等这么久再试。
- **Google 搜索**（Gemini 3 及以后）：打开地球按钮后，Gemini 用 Google 搜索查网页、读网页，可以和读写文件等工具在同一轮里一起用。对话里显示"搜索网页""读取网页"两种行，列出找到的网页；读到的 Google 跳转链接按搜索结果给的标题显示，网页全部没读到时只显示失败原因。按钮上写明价格：每月前 5,000 次搜索免费，之后每千次 14 美元，另加 token；要付费层级的 API Key。免费层级的 Key 开着搜索时，Google 回 429 "You exceeded your current quota"，看起来像额度用完了，所以报错后面会补一句：免费层级不能用 Google 搜索，关掉搜索再发。Gemini 2.5 不能在搜索的同时调用工具，按钮是灰的。
- **Google 搜索建议**：按 Google 条款的要求，每次搜索下面原样显示 Google 给的一排搜索建议按钮，跟着系统的深色或浅色外观。点按钮在浏览器里打开对应的 Google 搜索。这段 HTML 放在单独的框里，不运行脚本，也碰不到应用。搜索建议和对话一起保存，重新打开对话时照样显示。
- **权限模式**：输入框左下角的按钮决定模型不经询问可以做什么，每个对话各自保存，分四档：仅可查看、每次询问（默认）、工作区内修改、完全权限。对话进行中也能换，从下一个工具调用起生效，已经弹出的确认框仍然等你回答；完全权限时按钮是红色的。
- **信任文件夹**：第一次在某个文件夹里开始对话之前，会先问是否信任它。信任的意思是模型可以不经询问读这个文件夹，内容会发给模型服务；修改和执行命令仍按权限模式来。升级前用过的文件夹算已信任，在侧栏里删除工作区后再选它会重新问。
- **给消息添加文件**：点输入框左下角的"+"、把文件拖到输入框上或直接粘贴，都可以添加图片和文本文件，一条消息最多 10 个。图片作为图片发给模型，过大的先缩小；文本文件的内容放在你输入的文字前面。模型不收图片时，自动改成只告诉它文件名再发一次，并在对话里提示。DeepSeek、Claude 和 xAI 的真实接口各试过一次，都能看图。
- **工作区菜单**：侧栏里工作区那一行有"⋯"菜单（右键也行），可以给它改一个显示的名字、把它的对话全部归档，或者连同列出的对话一起删除。改的只是应用里的名字，文件夹和里面的文件都不动。
- 正在工作的会话，名字左边有一个转动的圆环；已归档的对话下面标着它所在的工作区。

#### 改进

- 输入栏重新排了位置：左下角是"+"（添加文件、Skills）和权限按钮；"提示词"和插件的按钮（例如"调试"）移到输入框下面左侧，各带图标，统计仍在中间。Skills 的列表在"+"菜单旁边展开，输入 `/` 选 Skill 照旧。
- 被你拒绝的工具调用显示为黄色边的卡片，右边是警告图标和"存取被拒"；被"仅可查看"拦下的和按停止打断的也是这个样子。真正的失败和超时仍然是红色的字。
- "新对话"按钮换成了羽毛笔图标；删除工作区要按两次，第二次整行变红。
- 侧栏读取会话列表时，只重读变过的会话文件；带图片的对话文件比较大，这样列表不会变慢。
- 上下文占用把附件算进去，每张图片按大约 1,500 token 估算。压缩对话时，摘要并进后面那条消息的话，那条消息的图片仍然随它发送。调试面板的记录里不保留图片数据。
- 压缩对话时，交给模型写摘要的记录里也写上模型自己搜过的网页：搜了什么、找到哪些网页、读了哪个网页。以前这些只能靠回复正文留下来，正文没提到的搜索在压缩后就丢了。
- README 新增「使用 Gemini」一节；「模型服务」「联网搜索」「上下文压缩」「用量和上下文」「给消息添加文件」几节写明了实测结果，以及 Google 对搜索建议的显示要求。

#### 修复

- Claude 官方接口：前文变了（例如关掉搜索、改了提示词）时，丢掉旧的思考内容接着回答，不再报 400"思考内容属于另一段对话"。

#### 开发与发布

- 新增 `test/web-search.test.ts`：各家搜索请求的格式、搜索记录的解析和显示、关掉搜索后的交还、DeepSeek 的保留名和思考规则、ChatGPT 登录时请求网页列表。
- 新增 `test/gemini.test.ts`，用模拟的 Gemini 服务测试流式解析、思考签名、工具调用往返、搜索和读网页、报错和重试、模型列表，以及上下文压缩（手动压缩、服务报告"太长"后压缩重发、一轮中途压缩）。
- 2026-11-24 用真实接口测过 Gemini（数字见 README 的「使用 Gemini」）：
  - Gemini 3.5 Flash-Lite：工具调用、Google 搜索、关掉搜索后接着对话、从 DeepSeek 换过来接着用、手动压缩、一轮开头和一轮中途的自动压缩；
  - Gemini 4 Hydrogen：xHigh 档带搜索和思考摘要。

  Gemini 3.8 Flash 当晚一直回"需求过高"，没测到。Google 报"对话太长"的真实报错也没见过，只在模拟服务上测过。
- 新增权限模式、附件和信任文件夹的测试，共 25 个；侧栏那批在 `test/folders.test.ts` 和 `test/settings-model.test.ts` 里加了工作区改名和删除的测试。
- 给插件作者：类型说明里的接口类型多了 `'gemini'`；旁观请求和回应的插件看到的记录里，图片数据换成一句说明（`[N characters of picture data, left out of this record]`）。

### 0.1.0-r.9（2026-11-23）

#### 安全

修好了 0.1.0-r.8 及更早版本的九个安全问题（High 1 个、Medium 2 个、Low 6 个），每个问题和旧版本的避开办法见 README 的[安全须知](README.md#安全须知)。

- 执行命令时用完整路径启动系统自带的 PowerShell，`taskkill` 和 `chcp` 也一样，工作文件夹里同名的 `powershell.exe` 不会再被运行。MCP 服务器的启动命令先在 PATH 里查找。
- 文件工具、回答里指向的文件和图片、Skill 的附带文件，都先解析链接的真实位置：指向工作文件夹以外或已经不存在的，一律拒绝。
- 确认框写明工作文件夹，把命令里看不见的字符（例如反转文字方向的控制符）用红框标出，并说明"本次会话不再询问"放行的是哪类工具。
- 打包版的窗口不允许跳转到别的页面；页面申请的权限只给写剪贴板。
- 已保存的 API Key 只发给原来的主机。Key 和远程 MCP 服务器的请求头，只经 `https://`，或者发往本机、局域网 IP 的 `http://` 发送。
- MCP 配置里环境变量和请求头的值改用系统凭据加密保存，升级后第一次启动时自动加密已有的明文。
- 网页、SVG、Office 文档和 RTF 只在文件夹里定位，不再直接打开；鼠标指向回答里的链接时会显示完整网址。
- 打包版打开了 Electron 的安全开关（fuses）：不能被当作 Node.js 运行，`NODE_OPTIONS` 和 `--inspect` 不起作用，启动时校验 `app.asar`。
- 打包工具用的 minimatch 升到 11.0.9，`npm audit` 没有报告问题。

#### 新增

- 应用自带两个 Skill：帮你写 Skill 的 `create-skill`，和帮你写 StarBench 插件的 `create-plugin`。你自己或插件里有同名的 Skill 时，用你们的。
- "设置 → 关于"在版本旁边显示修订号（0.1.0-r.9）。
- ChatGPT 登录按钮带上了 ChatGPT 的图标，用的是 OpenAI 为这种按钮提供的原始文件。
- Token 用量卡片单独列出 OpenAI 的缓存写入和 Claude 的思考；上下文卡片在分得出来时，把回复带回去的思考单独列一行。

#### 改进

- 思考档位用各家自己的叫法：Low、Medium、High、xHigh、Max，OpenAI 产品里叫 Extra High 的照它的叫法。
- 应用认识的模型不再有"未选择"：一开始就停在这个模型的预设档上，并且明确发给服务。预设档是各家文档写的默认档，GPT-6 系列里文档没写的用 Medium。本地模型和应用不认识的模型照旧不发送这个参数。
- 搜索改在后台线程运行，30 秒没跑完就停下，模型写出的慢正则不会再让应用卡死。
- README 多处精简，实测数据都保留；模型服务表用 ✓ △ ✗ 标出实测情况；安全须知改成表格并标出等级。

#### 开发与发布

- 发布工作流：标签里版本后面的部分是修订号，会放进文件名，例如 `v0.1.0-r.9` 打出 `StarBench-0.1.0-r.9-win-x64-setup.exe`；手动运行时也可以填。
- 每次打包生成 `SHA256SUMS.txt` 和构建来源证明，可以用 `gh attestation verify <文件> --repo Longying-2403/StarBench` 核对。
- 两个工作流里的 action 都固定到提交，注释里写着对应的版本。

### 0.1.0-r.8（2026-11-23）

#### 新增

- **插件界面**：插件可以在输入框下面那一排加按钮、在对话旁边加面板，通过通道和它的后台部分通信（见 `docs/plugin-ui.md`、`types/starbench-plugin.d.ts` 和示例 `examples/plugins/hello-panel`）。插件改在主画面的一页里管理。插件还可以给请求加采样参数，并旁观每次请求和回应。
- **调试面板**：应用自带的插件，调温度、Top-p、最大输出长度、随机种子、停止词和任意请求字段，并记录每次请求的用量和速度。默认只对本地模型生效。
- **用量和上下文**：输入框下面一排显示轮数、步数、用时和速度，token 用量和缓存，以及上下文按类别各占多少。数字来自服务自己的报告，随对话保存。上下文长度取自你填写的、服务报告的，或者内置的常见模型表。
- **上下文压缩**：快要放不下之前，先把工具结果裁到放得下，再清理较早的工具结果，还不够就让模型把较早的对话写成摘要。屏幕上和磁盘上的记录保持完整。可以按占用比例、token 上限或手动触发；服务报告"太长"时压缩后重发一次。
- **系统提示**：每个模型服务可以写自己的提示，加在内置提示后面或者替换它。内置提示写明模型名，并要求模型用你提问的语言思考。
- 回答里指向工作文件夹的图片和文件可以显示、打开；网络图片要点击才加载。
- 侧栏的搜索框按标题和内容查找对话（`Ctrl+K`）。
- 通知显示在窗口右上角；设置里有"关于"页；应用有了自己的图标。

#### 改进

- **xAI**：每个对话带上固定的标识（`x-grok-conv-id`、`prompt_cache_key`），让请求尽量落到读过它的服务器，缓存更容易命中。
- **本地模型**：服务拒绝工具定义时，改用文字方式描述工具，并认出模型写在回答里的调用；没有开头标签的思考也能和回答分开。
- OpenAI 用 API Key 和 ChatGPT 套餐实际跑过，测到的计数和缓存情况写在 README 里。

#### 开发与发布

- GitHub Actions：每次推送和 PR，在 Windows 上用 Node 22.18.0 和 26 跑类型检查、测试和构建。
- 推 `v` 开头的标签时，GitHub 会打出安装包和 zip，挂到草稿 Release 上；手动运行只打包，文件留在运行页面上。

### 2026-11-22

#### 新增

- **多个模型服务**：DeepSeek、OpenAI、Anthropic、xAI 和任何兼容 OpenAI 接口的服务可以同时配置，各用各的 Key；背后是 Chat Completions、Responses 和 Anthropic Messages 三种接口格式。模型从服务的列表里选，同一个会话可以中途换模型或换服务。
- **用 ChatGPT 套餐登录**：按 OpenAI 的 Sign in with ChatGPT 流程登录，OpenAI 的模型改用套餐额度，不需要 API Key；登录信息和 Key 一样加密保存。
- **Fast Mode**：滑杆左边的闪电按钮，按模型记住；OpenAI 发 `service_tier: "priority"`，Claude 发 `speed: "fast"`。服务拒绝时自动按普通速度重发，并在对话里说明。
- **思考档位跟着服务走**：OpenAI 和 Anthropic 是五档，xAI 到 xHigh，DeepSeek 是关闭 / Low / High / Max。
- **本地模型**：可以连接自己电脑上的 Ollama、LM Studio、llama.cpp、vLLM、LLaMA-Factory 等，地址在本机或局域网里的不需要 Key；设置里有"本地模型"的常用地址。思考内容不管用哪个字段或 `<think>` 标签返回都能单独显示。LLaMA-Factory 带工具时不能流式输出，应用改为一次取回整段回答，并遵守它严格一问一答的要求。
- **界面**：侧栏宽度可以拖动；会话可以选图标；弹出的菜单不会超出窗口；思考强度滑杆的动态效果；通知更醒目。

#### 改进

- 工具参数在执行前按定义检查；服务拒绝或截断的回复不会执行任何工具。支持的 Claude 模型被安全策略拒绝时，由服务改用另一个模型回答。
- 服务用自己的格式返回的错误（例如 FastAPI 的 `{"detail": ...}`）按原话显示；本地服务没有启动时直接说明连不上。

#### 修复

- 系统提示里的日期改为本地日期，之前用的是格林尼治的日期，东边的时区每天早上都差一天。

#### 文档

- README 写明哪些服务用真实接口测过（xAI 的 grok-4.7，Anthropic 的 Claude Opus 5.5 和 Haiku 5.5），以及 ChatGPT Business 工作空间怎么放行。

### 2026-11-21

#### 新增

- 项目的第一个版本：一个 Electron 写的编程助手外壳，选一个工作文件夹，用对话让模型读写文件、搜索代码、执行命令。项目从 Open Harness 改名为 StarBench。
- **插件**：放在数据目录里的文件夹，给模型添加工具；默认停用，在设置里打开，不用重启。
- **Skill**：和 Anthropic Agent Skills 相同格式的 `SKILL.md`。模型看得到每个 Skill 的名字和说明，需要时再读正文；你也可以用 `/` 或按钮给一条消息挑一个。
- **MCP 客户端**：读取 `mcp.json`，通过 stdio 或 HTTP 连接 MCP 服务器，它们的工具每次调用都先问你。
- **打包**：`npm run dist` 打出 Windows 安装包和 zip。应用只允许一个实例使用同一个数据目录，再启动一次会把已经打开的窗口调到前面。
- **思考强度**：输入框里可以调，模型的名字和支持的档位从服务的模型列表里读取。
- **输入框和侧栏**：新对话时输入框在窗口中间，发出第一条后停到底部，随文字增高到八行；工作文件夹从用过的文件夹里选，也可以新增；会话按工作文件夹分组，可以重命名、归档和删除。

#### 修复

- Windows 上命令输出里的中文等非 ASCII 文字不再是乱码。
- 读取会话列表的同时保存会话，在 Windows 上可能失败并丢掉最后一条回复；现在同一个文件的读写会排队。
- 确认框开着时按停止，待执行的调用记为"已取消"而不是"已拒绝"。
- API Key 改用 Electron 的异步加密接口保存，原来保存的 Key 照样能解开。

<a name="changelog"></a>

## English

Changes to StarBench, newest first. Versions are written as `0.1.0-r.N`. The `0.1.0` part stays the same until beta testing ends. `r.N` is the revision number. Before 2026-11-24 the format was `0.1.0-rN`, without a dot between r and the number. This log uses the current notation. Revisions before r.8 (r.1 through r.7) are listed by date because their individual commits were not recorded.

[r.14](#en-r14) · [r.13](#en-r13) · [r.12](#en-r12) · [r.11](#en-r11) · [r.10](#en-r10) · [r.9](#en-r9) · [r.8](#en-r8) · [2026-11-22](#en-2026-11-22) · [2026-11-21](#en-2026-11-21)

<a name="en-r14"></a>

### 0.1.0-r.14（2026-11-27）

#### Security

- **StarBench now runs Git itself, only in approved repositories.** Worktree conversations use Git (see “Added” below). On first use in a repository, StarBench asks “Allow Git to run in this repository?” (允许在这个仓库里运行 git 吗？). You can remove approvals under **Repositories where Git may run** (可以运行 git 的仓库) in **Settings → General** (设置 → 通用).
  - Git operations are local and do not push or pull. StarBench does not run the repository's hooks or the programs specified in its own `.git/config` (filters, merge drivers, signing programs, and file monitors). Your global configuration still applies, so globally installed Git LFS is unaffected. Repositories with `core.worktree` configured are not used. All Git operations initiated by StarBench read and write UTF-8.
  - StarBench runs nothing in a repository Git distrusts (the folder belongs to another user of this computer or is on a drive that does not record ownership). The message gives Git's own `safe.directory` command.
  - These rules do not cover Git run by the model through **Run command** (执行命令). StarBench still asks according to the permission mode. Allow Git only in repositories whose origin you know. Downloaded or extracted folders can contain configuration that runs programs.

#### Added

- **Conversations in worktrees (first phase).** In a new conversation whose workspace is a Git repository, you can turn on **Worktree** in the bar above the composer. The model edits a copy of the repository (`.starbench\worktrees\名字`) on its own branch (`starbench/名字`). The main checkout stays as it is until you merge the changes back, and the merge can be undone. As a result, two conversations changing the same repository at the same time do not overwrite one another's files.
  - The bar shows the repository and worktree names separated by ›, the number of changed files, and a **Merge into …** (合并到 …) button. The model gains five tools to check status, commit, merge new commits from the main checkout into the worktree, choose which side of a conflicted file to keep, and merge back into the main checkout. Merges follow the permission mode.
  - Merging can only fast-forward the main checkout. It is never left half-merged. Resolve conflicts in the worktree. You choose the side to keep, and the model asks first. StarBench refuses a merge that would overwrite uncommitted files in the main checkout or files in the path of a new file, and names the files involved. A completed merge leaves a conversation record and an upper-right notification with **View** (查看) to see which files changed and **Undo** (撤回) to reverse it.
  - When a worktree becomes invalid, StarBench tells you which of two cases applies. Either the folder is missing, or the folder remains but the `.git` file written inside it by Git is missing.
  - Deleting a worktree conversation also deletes its worktree and Git branch. StarBench asks first about unmerged changes, remaining files (with a count), or a lock set with `git worktree lock`. After confirmation it unlocks a locked worktree before deletion, including an invalid one. If it cannot determine whether the worktree is locked or cannot unlock it, it deletes nothing and gives a Chinese explanation and a command you can run to unlock it yourself. When you delete the entire workspace, either all of its conversations are deleted or none are.
  - If Git refuses to run or returns an error, the explanation is in Chinese. After you revoke a repository's Git approval in Settings, trying to delete a conversation or workspace shows which conversation is blocking deletion and where you can grant approval again. Nothing is deleted.
  - Three things are not yet implemented. Subagents would let a conversation divide work among branches running in the background. Local files ignored by Git, such as `.env`, are not carried into the worktree. There is no page listing all worktrees.
  - Tested only on Windows. Merge conflicts and invalid worktrees were tested with the real DeepSeek, Claude, Gemini, Grok, and GPT APIs.
- **Attach files of any type.** Any file can be dragged, selected, or pasted into the composer.
  - Text files and images still send their content. For other files, a description accompanies the message with the filename, size, and full local path. The model provider receives the full path, which often includes your Windows account name.
  - Adding text or an image over the limit shows **File too large** (文件过大) immediately and sends only the description. Folders cannot be attached.
- **Send PDFs directly to the model.** For the official Claude, Gemini, and GPT APIs (including GPT through ChatGPT sign-in), StarBench sends PDFs up to 20 MB as their original files. The model reads the text and layout directly. If the provider rejects a PDF or it is too long for the context window, StarBench sends only the description and shows a notice in the conversation.
- **Enter key setting** (按 Enter 键). In Settings → General, choose whether Enter sends the message (the default, with Shift+Enter for a new line) or inserts a new line (send with Ctrl+Enter, ⌘Enter on Mac, or the Send button). Changes apply immediately and update the composer hint. Pressing Enter to confirm unfinished input in an input method does not count.
- **Right-click menus** (GitHub Issue #1, “No menu on right-click”).
  - In the composer or another editable field, the menu offers undo, redo, cut, copy, paste, and select all. Unavailable actions are dimmed. For a misspelled English word, spelling suggestions appear at the top. Select one to replace the word.
  - Elsewhere (replies, code blocks, links, or empty space), **Copy** (复制) is available with a text selection. **Paste into the composer** (粘贴到输入框) pastes the clipboard just like Ctrl+V in the composer, turning images and files into attachments. It is dimmed when Settings or a dialog covers the composer.
  - Sidebar conversations and workspaces keep their own menus. The menus have no items such as Open link or Inspect element. Clicking a link still asks for confirmation before opening it.

#### Improved

- When a turn ends in an error, the red error message is saved locally with the conversation and is not sent to the model provider. It remains at the end of the failed turn after switching conversations or restarting StarBench.
- The colored stripe on a yellow warning or red error notification flashes five times and then stays steady. It does not flash when animations are disabled in system settings.
- If the Gemini API rejects a reasoning level, StarBench retries once without it and clears the selected level for that model, as it does with other APIs. In r.13 this applied only to the OpenAI-compatible and Responses APIs.
- Two API key notices are now in Chinese. Keys are neither sent nor saved for public `http://` addresses, and a notice explains when a saved key cannot be decrypted on this computer. In Settings, **Save** (保存) is dimmed and an explanation appears when a public `http://` address has a key.
- If a provider cannot be used because a key or selected model is missing, **Compact now** (立即压缩) gives the same Chinese explanation as sending a message.
- Truncated tool results state the number of omitted characters at the end. Previously a second truncation removed that notice.
- Reworded the introduction in **Settings → About** (设置 → 关于) and at the start of the README.

#### Fixed

- **Truncating a character could make every later turn fail** ([known issue B26](KNOWN_ISSUES.md#b26-truncation-left-half-a-character-and-every-later-turn-failed)). Oversized content is now truncated between complete characters. Before sending to the provider, StarBench checks the entire request and replaces any unpaired code unit with the Unicode replacement character (U+FFFD). Affected conversations can continue immediately after upgrading.

#### Development and releases

- StarBench runs Git only through `src/main/git.ts`. Worktree code is in `src/main/worktrees.ts`, `worktree-tools.ts`, `worktree-ipc.ts`, and `src/shared/worktree.ts`. Right-click menus are in `src/main/context-menu.ts` and truncation in `src/shared/well-formed.ts`.
- Added tests using real Git in temporary repositories for worktree creation, merging, conflicts, undo, invalid worktrees, and deletion, including locks, indeterminate lock status, and failed unlocks. Tests also cover right-click menus, Enter, attachments and PDFs, and truncation. All 615 tests passed on LF and CRLF checkouts.
- Tested only on Windows. Linux and macOS have not been tested.

<a name="en-r13"></a>

### 0.1.0-r.13（2026-11-25）

#### Security

- **Confirm before opening a web page.** When you click a web link in a reply, including a page listed by web search, StarBench no longer opens the browser directly. It first shows a confirmation dialog with the full URL and highlights the site. **Cancel** (取消) has initial focus. Select **Open** (打开) to open the browser.
  - The model writes the link text, which can differ from the destination. Malicious instructions in a file or web page can also induce the model to include information in a URL. The dialog shows where the request will actually go before the browser sends it.
  - You can choose **Don't ask again** (不再询问) for a site. Future clicks open that site's links directly. An exception records the scheme, hostname, and port if present. `https://github.com` does not include `http://github.com` or `docs.github.com`. Saved sites, up to 200, appear in Settings → General (设置 → 通用), where you can remove them.
  - If a URL contains a name before the actual site (`https://github.com@另一个网站/`), the dialog shows an additional yellow warning. This is a common trick for making one site look like another.
  - Ctrl-clicking and middle-clicking also ask first. **Copy URL** (复制网址) copies the address without opening it.
  - There are two exceptions to the prompt. Google Search suggestion buttons go straight to the search page as Google's terms require. StarBench's own links, such as its repository link in Settings → About (设置 → 关于), also open directly.

#### Added

- **Conversation markers.** Markers along the left edge of the conversation correspond to your messages. The visible turn's marker is the longest and brightest. On hover, the marker under the pointer becomes the longest and nearby markers taper away. A card shows the opening of the message and reply. Click to jump to that message.
  - Conversation markers appear from the second turn. They move closer together in long conversations. If there are too many, only the markers around the current position appear.
  - For keyboard navigation, Tab to a mark, use the up and down arrow keys to move, and press Enter to jump.
- **GitHub links.** Links to github.com show a GitHub icon. A commit hash used as link text appears as a small badge.
  - References such as `owner/name#12` become links wherever they appear.
  - In a workspace cloned from GitHub, references in replies also become links without an explicit URL. Recognized forms include “PR #5”, “pull request #5”, “拉取请求 #5”, “Issue #7”, “议题 #7”, and a hash following “提交” or “commit”. The hash must be 7 to 40 characters long and contain both letters and digits. Inline code is recognized too.
  - StarBench reads the origin URL in the folder's `.git/config` without running Git. It extracts only the owner and repository name. Tokens in the URL are not used.
  - StarBench does not check references with GitHub. An incorrect number or hash leads to a missing page.
- **Code blocks.** Code in a reply appears in a small panel with the language name at the top, a **Copy** (复制) button on the right, and syntax highlighting that follows the app theme. Long lines scroll horizontally.
  - The highlighter recognizes more than 30 common languages, plus PowerShell, Dockerfile, and batch files. An unlabeled block is titled **Code** (代码), with no highlighting or language guessing.
- **Run multiple conversations at once.** While one conversation is working, you can open another, start a new one, and send messages. Each continues independently.
  - In the sidebar, a spinning ring beside a conversation name marks work in progress. A raised hand means it needs approval. A blue dot marks a conversation that finished while you were elsewhere and disappears when you open it.
  - Switch back to a running conversation to see everything produced so far. Stop affects only the conversation on screen.
  - A running conversation and its workspace can be renamed, archived, or deleted only after the turn ends.
  - Two conversations can work in the same folder at the same time. StarBench does not prevent them from editing the same file.
- **Sign in to multiple ChatGPT accounts.** Under **Add model** (添加模型), select **Sign in to an OpenAI account** (登录 OpenAI 账户) again. Existing accounts stay signed in.
  - Each account has its own entry in Settings and its own group in the model list, labeled with its name and email address. Additional accounts are named ChatGPT 2, ChatGPT 3, and so on. You can rename them on the **Manage** (管理) page.
  - An account here is one person in one workspace. A personal plan and a Team workspace under the same email count separately. Select the workspace on OpenAI's sign-in page. Signing into the same workspace again updates its existing entry.
  - If OpenAI rejects credentials just issued by the sign-in page (`invalid_grant`), StarBench automatically retries the request once, as OpenAI's documentation directs.
  - Usage-limit and sign-in-expiration notices identify the affected account.
  - Most of this was tested with a local mock sign-in service. An `invalid_grant` occurred while signing into a second workspace with a real account. The automatic retry was added afterward. On 2026-11-25 two real accounts were used simultaneously. A Team workspace and a personal plan under the same email each sent one message, ran concurrently, received a reply under the correct account, and stayed signed in. Independent renewal after token expiration has not yet been observed.
- **Usage page.** The new **Usage** (用量) page in Settings can display your DeepSeek balance. **Query DeepSeek balance** (查询 DeepSeek 余额) is off by default. Only after you turn it on does StarBench use the saved API key to query DeepSeek. You can set a balance threshold for a one-time notification at the upper right when the balance falls below it. Requests sent by StarBench are counted by provider and model for today, this month, and the past 30 days. Counts include title-generation and compaction requests and are retained for 12 months. Other providers have links to their usage dashboards.
- With balance queries enabled, the meters below the composer also show the balance when using DeepSeek. It turns yellow below the threshold and red when DeepSeek stops accepting calls.

#### Fixed

- Gemini no longer displays the same search twice when the model searches and calls a tool in the same step. Pages reported in a later reply are merged with the earlier search in the turn. It still appears as one row after reopening the conversation.
- A rejected reasoning level no longer causes an error on every message. Previously, choosing a level for a model such as xAI's `grok-4.20-0309-non-reasoning` caused every request to return 400 until you moved the slider back to Default (默认). StarBench now retries the message once without a level, clears the selected level for that model, and includes the provider's own explanation in the conversation.
  - This applies to OpenAI-compatible and Responses providers (DeepSeek, xAI, OpenAI, local models, and other compatible services). The same handling applies to title requests.
  - Tested with the real xAI API on 2026-11-25. The Responses path has been tested only with local mocks.

#### Development and releases

- Added `rehype-highlight`, which brings in `lowlight` and `highlight.js`, for syntax highlighting.
- Added tests for independent conversation progress, including event routing, background completion marks, new conversations before and after receiving IDs, and assigning a sign-in to the right account.
- Added tests for parsing URLs, saved site exceptions, recognizing GitHub numbers and hashes, reading the repository identity from `.git/config`, and positioning and sizing conversation markers.
- Added tests for retrying after a rejected reasoning level across both APIs, streamed and non-streamed replies, a failed retry, no retry when no level was selected, and clearing only the affected model's level.

<a name="en-r12"></a>

### 0.1.0-r.12（2026-11-24）

#### Security

Fixed 15 entries in the [known issues list](KNOWN_ISSUES.md#english). The IDs in parentheses refer to that list.

- In Workspace edits (工作区内修改), writing under `.git`, `.vscode`, or `.idea` still requires approval, including paths reached through links, short filenames, or hard links. The dialog explains why. (S10)
- Gemini-format requests no longer follow redirects, so they do not forward the API key to another host. (S14)
- Only search suggestions from Google's official endpoint are displayed. The suggestions frame no longer loads any network content. (S15)
- Titles of pages found by web search are cleaned before being written back into the conversation. Line breaks, square brackets, and invisible characters are removed, and length is limited. (S16)
- Permission-mode changes during sending or compaction now take effect and are saved. (S17)
- When a conversation is deleted, the running turn can no longer write it back to disk. (S18)
- Deleting a conversation or signing out treats pending approval prompts as denied and ends the turn. (B19)
- In memory, undo applies only to an entry that still reflects the change in question. Long entries edited by hand are no longer truncated. (B21, B22)
- The packaged app no longer has shortcuts for reloading the page or opening developer tools. (B23)
- The folder trust dialog initially focuses **Cancel** (取消). (B24)
- Global memories written by the model start as **Pending** (待确认) and apply only in the originating workspace. Select **Make global** (设为全局) in the notice or on the Memory page to use one across workspaces. A yellow stripe identifies pending entries, which can also be marked **Keep only in this workspace** (只留在本工作区). An explicit /memory-add or /memory-edit request needs no confirmation. (S11)
- When the model tries to change or delete an entry you wrote or edited on the Memory page, StarBench first shows a confirmation dialog listing the original content and the proposed change. An explicit /memory-edit or /memory-del request needs no prompt. (S12)
- Memory checks recognize more keys before writing, including long strings preceded by words such as key, token, or 密钥, Tencent Cloud, Alibaba Cloud, Volcengine, Baidu Qianfan, Zhipu, Stripe, Google OAuth, and Groq formats, connection URLs with passwords, and keys written in several pieces. On the Memory page, a red box marks text in saved entries that looks like a key. (S13)
- Images in messages are saved separately when sent and written only once. Saving each step no longer rewrites the entire conversation. Images in existing conversations are moved out the next time you continue them. (B20)
- Hardening. The main process starts a new conversation only in an existing, trusted folder specified by an absolute path. It accepts only three responses to an approval prompt — Allow (允许), Don't ask again in this conversation, and Deny (拒绝). Names such as `__proto__` returned by a provider no longer fail the turn or leave the window blank.

#### Added

- **Check for updates (Beta).** Next to the version in Settings → About, select **Check for updates** (检查更新) to ask GitHub for a newer published release. The line below shows the result. For a new release it shows the version, publication date, and a link to the download page in your browser. The app does not download or install the update itself.
  - The feature is marked Beta. It is still being tried and may not work in beta versions. Until GitHub had a published release, the result was always “No published releases yet” (还没有已发布的版本).
  - While a newer release is available, a cloud-and-arrow button appears beside Settings at the bottom of the sidebar, or above Settings when the sidebar is collapsed. It opens Settings → About directly and disappears after you install the new version.
  - **Automatic update checks** (自动检查更新) is at the bottom of About and off by default. If enabled, it checks at startup, at most once per day, and shows a notification at the upper right once per new version. Failures during automatic checks appear only on the About page.
  - Each update check sends only one request, asking `https://api.github.com/repos/Longying-2403/StarBench/releases` for the list of published releases. It sends no API keys, sign-in details, or anything about you. GitHub sees this computer's network address and that StarBench sent the request. The request does not follow redirects and is abandoned after 10 seconds without a reply or if the response exceeds 1 MB.
  - The checker recognizes only releases with tags of the form `v0.1.0-r.N` and `v0.2.0`. Prereleases count, and drafts are not visible. For the same version number, a final release without a revision suffix is newer than any numbered revision. StarBench builds the download-page URL from the tag itself. It does not use a URL from the response or display the release-note body.
  - Clicking Check for updates again within one minute sends no new request. GitHub allows 60 unauthenticated requests per network address per hour. If the limit is reached, StarBench suggests trying again in an hour.
  - The time and result of the last check are saved in `updates.json` in the app data directory.
- **Plain chat (no tools)** (纯对话（不带工具）). A new Debug Panel switch sends only the conversation text, to show how a model responds without additions.
  - The request omits built-in, plugin, and MCP tools, the provider's web search, and prompt-based tool definitions. The only system prompt is the one you wrote under **Prompt** (提示词) for the provider, or none if you wrote nothing. The built-in prompt, workspace path, date, Skill list, and memory are omitted. No memory is read or written for that turn.
  - Attached files, manually selected Skills, reasoning level, and sampling parameters from the Debug Panel are sent as usual.
  - Earlier tool calls are represented as text. A line in the model's reply names the call. A following user-role message identifies each result as historical tool output, limits it to 2,000 characters, and prefixes each line with `| `. Reasoning is omitted. The saved conversation stays unchanged, and turning plain chat off restores the full tool record for subsequent requests.
  - Memory commands such as `/memory` need tools. A message containing one cannot be sent while plain chat is active. StarBench tells you to turn plain chat off.
  - If the model still returns a tool call, StarBench displays a notice and neither runs nor saves the call.
  - Messages sent this way have a **Plain chat** (纯对话) label underneath. When the switch applies to the current model, the same label appears next to **Debug** (调试).
  - By default it applies only to services on your computer or LAN. Turning off **Local models only** (只用于本地模型) applies it to all providers and API formats. That setting and **Restore defaults** (恢复默认) now appear under **Scope** (适用范围) at the top because they affect the whole panel.

#### Improved

- **Version notation is now `0.1.0-r.N`.** A dot separates the r and the number, for example 0.1.0-r.12. Settings → About, the README, this changelog, subsequent tags (`v0.1.0-r.12`), and installer filenames (`StarBench-0.1.0-r.12-win-x64-setup.exe`) use this form. Existing commit titles remain as written.

#### Development and releases

- Plain chat is implemented in `src/main/plain.ts` (turning earlier tool calls into text) and `src/main/agent.ts` (`TurnOptions.plain` omits tools and skips calls in replies). The plugin API adds `ctx.sampling.plain(source)`, which can remove tools but cannot add to a request. See the “纯对话” (Plain chat) section of `docs/plugins.md` and `types/starbench-plugin.d.ts`. Without a system prompt, Chat Completions omits the empty system message, and Anthropic and Responses omit `system` and `instructions`. During compaction, plain chat uses the size of each message actually sent (`plainWeight`). In `compact()`, estimated savings from clearing a tool result now use weights supplied by the caller. Added `test/plain.test.ts`.
- Update checks use `src/main/update-check.ts` for requests and stored results and `src/shared/update.ts` for parsing tags and comparing versions. The UI is in `src/renderer/src/UpdateCheck.tsx` and the sidebar button in `Sidebar.tsx`. A `focus` prop opens a specific Settings tab directly. Version formatting is centralized in `buildLabel` in `src/shared/about.ts`. Added `test/update.test.ts` to test redirects, rate limiting, oversized responses, timeouts, and non-list responses with a local mock service, as well as tags, version comparisons, and data kept between checks. Unpackaged builds accept the environment variable `STARBENCH_UPDATE_TEST_SERVER` for a test endpoint. Packaged builds ignore it.
- GitHub now offers two issue forms. Bug report requires the version, installation method, operating system, and provider, and reminds reporters to remove API keys. Feature request covers suggestions. Security vulnerabilities should be reported privately instead of in a public issue.
- Added KNOWN_ISSUES.md to record known security issues and bugs, including fixed ones. The security notes in the README now link to it.
- Added `src/main/app-menu.ts`, providing a packaged-app menu without Electron's default reload and developer tools shortcuts. Added `test/runs-on-its-own.test.ts` for writes under .git, .vscode, and .idea, including links, short filenames, and hard links, and for passing the decision from memory to the tool. Added `test/search-note.test.ts` for cleaning search notes written into a conversation. `test/gemini.test.ts` tests that redirects are not followed. Tests that retain search suggestions now direct Google's official address to a local mock. `test/memory.test.ts` covers undo order and long entries edited by hand. The old truncation test now expects the full entry to be read.
- Added `src/main/session-files.ts` to save conversation images separately, write only references when saving, and load the images on read. Added `test/session-files.test.ts` and `test/memory-guard.test.ts` (pending global memories, approval for changing your own entries, new key formats, and split writes). `json-file.ts` gained `writeJsonText`.

<a name="en-r11"></a>

### 0.1.0-r.11（2026-11-24）

#### Added

- **Appearance themes.** Settings gains an **Appearance** (外观) tab where you can select System (跟随系统), Light (浅色), or Dark (深色). The choice applies immediately and is saved. Without a selection the app follows the system as before. Plugin panels, Google Search suggestions, and the ChatGPT sign-in button follow the app theme.
- **Model-generated conversation titles.** A new conversation starts with the opening of your first message as its title. After the first completed reply, StarBench sends a small separate request to the current model for a short topic title. For example, “Find the Windows-MCP plugin on GitHub” becomes “Windows-MCP overview.”
  - This happens once per conversation, however many turns follow. A name you set yourself in the meantime is preserved. If the first turn stops or fails without leaving a reply, StarBench waits for the first available reply before naming it.
  - The request includes only the first message (up to 1500 characters, with attachment filenames only) and the start of the reply (up to 800 characters). It uses no tools, web search, or Fast Mode. Reasoning is set to the provider's lowest level, or remains unspecified for models such as local models with no selected level. The request is excluded from the conversation's turn and usage counts, but the provider bills it as usual. It appears in the request log while Debug Panel is enabled.
  - If the model returns an empty title, one longer than 40 characters, or fails to finish within 45 seconds, the original title stays without a notice.
  - You can disable **Automatically title conversations** (自动给对话起标题) in Settings → General (设置 → 通用).
- **Conversation timestamps.** Each of your messages shows the time sent at the lower right. The last reply in each turn shows when the model finished at the lower left.
  - Times appear as just now, N minutes ago, today or yesterday at HH:mm, or N days ago. After a month the date is shown, for example October 15, with the year if different from the current one. Hover to see the full date and time.
  - Even if the model calls tools several times, the completion time appears only once at the end. It stays hidden during generation. If an error or a compaction divider follows the reply, the timestamp is below the reply.
  - Timestamps are saved with the conversation and are not sent to the provider. Older messages have no stored timestamp and display none.
- **Update times in the sidebar.** The line below a conversation's name shows when it last changed, using the same formats. To reduce list height, turn off **Show conversation update times in the sidebar** (侧栏里显示每个对话的更新时间) in Settings → Appearance (设置 → 外观).
- **Memory.** Models can remember things about you and your projects across conversations. This built-in feature is on by default. Select **Memory** (记忆) below **Plugins** (插件) in the sidebar to view, add, edit, or delete entries in the main view. See the [memory guide](docs/memory.md#english).
  - Global entries apply across all workspaces. Workspace entries apply only to conversations in their workspace. Each is a Markdown file under `memory/` in the app data directory. StarBench does not read or write memories in the workspace folder.
  - The model has `remember` to add or update an entry, `forget` to delete it, and `recall` to read details or search entries that did not fit in the list. These tools require no approval in any of the four permission modes. After a write, edit, or deletion a notice above the composer resembles an approval dialog. Select **View** (查看) or **Undo** (撤销), or **Restore** (恢复) after a deletion. It closes after eight seconds. A blue line shows the time left. The countdown pauses while you hover or the window is in the background. Changes in the same turn share one notice.
  - If the content to be written appears to contain a key, token, private key, password, national ID number, credit card number, phone number, or email address, StarBench first asks “This memory may contain sensitive information. Write it?” (这条记忆里可能有敏感资料，要写入吗？). A red box marks the detected text. The primary action is **Don't write** (不写入).
  - The system prompt ends with the memory list, one entry per line, after the Skill list. Each conversation takes a snapshot on its first turn and reuses it throughout, keeping the prompt prefix stable for provider caches. Entries the model writes appear in the list from the next conversation. Your changes on the Memory page and any deletion take effect on each conversation's next turn.
  - The default list limit is 3,000 tokens, about 115 typical entries by the app's estimate. On the Memory page you can set it to 500–10,000. Models with less than 40K context use only 5% of context, and local services with an unknown length use 1,000 tokens. If entries do not fit, the least recently changed are set aside first and can still be found with `recall`. Select the new Memory category in the context meter to open the Memory page.
  - At the bottom of the Memory page, choose **Read/write** (读写), **Read only** (只读), or **Off** (不用) for each provider. Entries written in local-model conversations default to **Local only** (仅本地) and are sent only to local models.
  - Tests on 2026-11-24 used DeepSeek (deepseek-flash), Claude (claude-haiku-5-5), xAI (grok-4.7, Responses), and Gemini (gemini-3.5-flash-lite, Gemini API). All called `remember` on their own when the user asked them to remember something and chose the right type and scope. New conversations received the entries in their lists and used them to answer. After a new entry in the same conversation, later requests kept the system prompt identical and DeepSeek's cache reads continued to increase (2,176 → 4,992 tokens). When asked to remember a fake API key, DeepSeek refused in accordance with the memory instructions.
- **Commands.** Set `user-only: true` in a Skill's metadata (Claude Code's `disable-model-invocation: true` also works) to make a command only the user can select. It is excluded from the model's Skill list and the model cannot read it. The + menu gains **Commands** (指令), typing `/` shows Commands and Skills groups, and Settings → Skills (设置 → Skills) marks the entry as a command. Memory provides `memory` (view), `memory-add` (remember), `memory-edit` (edit), and `memory-del` (delete). They disappear when memory is off.

#### Improved

- **Settings now opens in the main view.** Like Plugins, it occupies the main view. Tabs on the left (Models, Skills, MCP, General, Appearance, About) show their content on the right. Click Settings in the sidebar to open it. Click again or select **Back to conversation** (返回对话) to return with the conversation intact. It opens automatically when there is no usable provider. Model approval prompts still appear at the bottom while Settings is open.
- **Adding model providers.** **Add model** (添加模型) in the upper right of Settings → Models (设置 → 模型) opens a menu listing five API-key providers (DeepSeek, OpenAI, Anthropic, xAI, and Gemini), OpenAI account sign-in, local models, and other services. Select one to open its form. The former “Add…” row below the list has been removed.
  - Existing providers are marked **Already added** (已添加). You can add another, for example for a second key. It automatically gets a name such as “DeepSeek 2.”
  - An OpenAI account already signed in is marked **Signed in** (已登录) and opens its management page. Otherwise the sign-in page opens. Only one sign-in is active at a time.
  - The add and edit forms now have a title such as “Add OpenAI” or “Edit DeepSeek” and a back button.
- **System title bar removed on Windows.** The old bar with the icon and name is gone. Minimize, maximize, and close remain at the upper right and follow the theme. The sidebar now shows the StarBench icon and name at the upper left. Drag the empty top strip or the icon and name to move the window, or double-click to maximize. Notifications sit a little lower so the window buttons do not obscure them. macOS and Linux retain their system title bars.
- **Collapsible sidebar.** Use the button at the right of the top sidebar row or press `Ctrl+B`. The collapsed strip shows the StarBench icon, Expand (展开侧边栏), and New conversation (新对话), with Settings (设置) at the bottom. Buttons have hover hints.
  - The collapsed state persists across restarts. Expanding restores the sidebar width, search text, and list scroll position.
  - With the sidebar collapsed, `Ctrl+K` expands it and focuses the search box.
- **Home title.** `>StarBench_` appears as a monospace terminal prompt with a blinking underscore. The star from the app icon appears at the upper right, followed by the Beta mark. The composer sits a little farther below the title.
- **Working animation.** A slash rotates one frame at a time and an underscore blinks before “Working…” (工作中…) and “Compacting context…” (正在压缩上下文…). The animation and the home title's cursor stay still when system animations are disabled.
- **Bar above the composer.** Choose the workspace folder on the left before starting a conversation. Once started, the bar shows the conversation's folder. Hover to see the full path. The right end holds **Prompt** (提示词) and plugin buttons such as **Debug** (调试), previously below the composer on the left. Only the usage meters remain below. The description of `composer.actions` in the plugin docs has been updated.
- The + and Send buttons are now rounded squares.
- **App-styled tooltips.** Button and icon hints use a consistent dark box and also appear on keyboard focus. A hint stays hidden while its menu is open, and untruncated text is not repeated.
- A yellow raised hand replaces the spinning ring beside a conversation when a tool call is awaiting approval.
- On model cards, the web search globe moved to the upper right and the lightning bolt to the upper left, leaving the model name visible. The Restore preset button was removed. Models without a preset, such as local models, now have **Default** (默认) at the far left of the slider, meaning no reasoning level is sent.
- **Two groups on the Plugins page.** Plugins appear at the top, with the full-permissions notice applying to that group only. **Built-in features** (内置功能) below currently contains Memory, with a switch and an **Open** (打开) action. The Debug Panel badge changed from Built-in to **Built-in plugin** (内置插件), and Memory is labeled Built-in feature.
- The README opens with a contents list. Sections from “Model providers” through “Signing in with a ChatGPT plan” are grouped under “User guide.” The behavior notes and development commands that followed ChatGPT sign-in became “Other behavior” and “Development.”

#### Development and releases

- Interface tooltips now use the `data-tip` attribute and are displayed by `src/renderer/src/Tips.tsx`. New buttons no longer use `title` for hints.
- Themes switch through Electron's `nativeTheme.themeSource`, so page styles using `prefers-color-scheme` need no changes. Added theme-setting tests and `test/theme.test.ts`, which compares the two Appearance previews and the window's pre-render background color with the stylesheet.
- Windows uses `titleBarStyle: 'hidden'` with `titleBarOverlay` (`src/main/window-look.ts`). The page reserves a strip for the system buttons using `env(titlebar-area-height)`. The strip and top of the sidebar are draggable, except for clickable buttons. Tests check the window-button colors against the stylesheet.
- Added `test/app-icon.test.ts` to compare the sidebar icon's shape and colors with `build/icon.svg`. The shortcut table now includes `Mod+B`. A test checks that no two shortcuts use the same key combination.
- Added `test/provider-choices.test.ts` for identifying existing providers in Add model by endpoint hostname regardless of name, generating names and IDs for additional entries, and limiting OpenAI account sign-in to one.
- `src/main/title.ts` contains the title prompt, content sent to the model, and response cleanup. `askAside` in `agent.ts` sends the request without tools or an entry in the conversation. Writing the title back handles conversations running their next turn in memory, being opened, or idle on disk. `store.ts` queues reads and writes to the same conversation file so a title and a later turn cannot overwrite one another. Added `test/title.test.ts`.
- Saved messages gained an optional `at` timestamp for the sending time of a user message or completion time of a reply. Requests for all four API formats are built field by field and exclude it. Relative time formatting is in `src/shared/when.ts`. Added `test/when.test.ts`, `test/items.test.ts` (timestamp placement and exclusion from requests), and the `test/kept-reply.ts` test helper.
- Memory lives in `src/main/memory.ts` (entry files, conversation snapshots, per-turn tools, and the UI interface) and `src/shared/memory.ts` (file formats, snapshot rules, list construction and limits, and sensitive-data detection). The page uses `src/renderer/src/MemoryPage.tsx`, `MemoryNotice.tsx`, and `MemoryPage.css`. It calls `window.memory` via `memory-api.ts`, independently of `window.harness`. The four commands are in the top-level `memory-commands/` folder, packaged like `skills/` in the installation directory via extraResources in electron-builder.yml.
- `TurnOptions` gained `memory`, appended to the system prompt and omitted from title-generation `askAside`. Tools gained optional `mustAsk`. When true it requires approval regardless of the permission mode and ignores “Don't ask again in this conversation” (本次会话不再询问). View only (仅可查看) denials still apply. Context breakdowns gained a `memory` category.
- Added `test/memory.test.ts` with 27 cases for memory files (including CRLF and manually edited files), snapshots, list lengths and truncation, sensitive-data detection and false positives, the three provider permissions, undo, `mustAsk` respecting View only, commands excluded from the model's list, and the `memory-commands/` format.
- Added `docs/memory.md` and a Commands section in `docs/skills.md`. `docs/plugins.md` and its copy in `skills/create-plugin/reference/` now use the Built-in plugin label.

<a name="en-r10"></a>

### 0.1.0-r.10（2026-11-24）

#### Added

- **Web search.** A globe button next to the lightning bolt on each model card turns search on for that model. The setting is saved separately for each model and is off by default. When enabled, the model searches and reads pages using its provider's own search. OpenAI (API key or ChatGPT sign-in) and xAI use the Responses format, Anthropic uses its own API, DeepSeek uses Chat Completions, and Gemini is covered under “Google Search” below. Each search appears in the conversation as a Search web (搜索网页) or Read web page (读取网页) row. Expand it to see the pages found. Hover over the button for each provider's pricing. Tests with DeepSeek, xAI, Claude and GPT through ChatGPT sign-in all returned search results with URLs.
  - Search records go back to the same provider with the reply for use on the next turn. In testing, xAI searched again when the record was left out. When you turn search off, a note replaces each earlier search-enabled reply in place and identifies the pages previously searched for and read. The model does not deny having searched and does not write citation markers into its answer as text.
  - For DeepSeek, StarBench's built-in prompt explicitly says the provider supplies search and the model has internet access. When it said only that the model could use the provider's tools to search, deepseek-flash said it had no web tools in 9 of 24 attempts at questions such as “What is the latest version of Electron?” With the explicit wording, it searched in all 16 attempts. At a low reasoning level the result still varies on DeepSeek's side (two hours later the same prompt produced one search in eight attempts). Results at a high reasoning level were consistent.
  - DeepSeek reserves `search`, `open`, `find` and `image_search` when its search is on, so StarBench sends its file search tool as `search_files`. DeepSeek rejects requests that combine its search and the app's tools with reasoning off (400). Setting the reasoning level to Off (关闭) disables the globe button and pauses search. Search works again when you turn reasoning back on.
  - With ChatGPT sign-in, StarBench also requests the list of pages found. The search record now shows those pages as well as the queries.
- **Native Gemini API.** The new Gemini (Gemini API) format uses Google's own format (`generateContent`), and the Gemini preset now uses it. The model list comes from the service and shows only models that support chat, with their names and context lengths. Reasoning levels depend on the model. Gemini 4 Neon and Hydrogen go up to xHigh, several Flash models offer Minimal, and Gemini 2.5 takes a reasoning token count. StarBench can display Gemini's reasoning summaries. Gemini entries previously added through the OpenAI-compatible interface still work. You can also switch the API format to Gemini API in settings and keep the same address.
  - Thought signatures. Replies from Gemini 3 and later are saved and sent back part by part in their original form. Signed parts are kept separate. When sending back a tool call written by another model, StarBench includes the substitute value specified in Google's documentation, so you can switch to Gemini partway through a conversation and continue.
  - If Google is busy (503) or the connection drops, StarBench automatically retries up to twice, provided nothing has been displayed yet. For a 429 that specifies a wait of 10 seconds or less, StarBench waits that long before retrying.
- **Google Search** (Gemini 3 and later). Turn on the globe button and Gemini can search and read pages with Google Search in the same turn as tools such as file reading and writing. The conversation shows Search web (搜索网页) and Read web page (读取网页) rows listing the pages found. Google redirect links that were read are displayed with the titles from the search results. If no page could be read, only the reason for failure is shown. The button gives the price. The first 5,000 searches per month are free, then searches cost $14 per thousand, plus tokens. A paid-tier API key is required. With search enabled on a free-tier key, Google returns 429 “You exceeded your current quota”, which looks as if the quota has run out. The error now explains that the free tier cannot use Google Search and asks you to turn search off and send again. Gemini 2.5 cannot use search and tools together, so its button is disabled.
- **Google Search suggestions.** As required by Google's terms, each search displays the row of suggestion buttons exactly as supplied by Google, in the system's light or dark appearance. Clicking a button opens the corresponding Google search in your browser. The HTML is in a separate frame where it cannot run scripts or access the app. Suggestions are saved with the conversation and displayed again when you reopen it.
- **Permission modes.** The button at the bottom left of the composer controls what the model may do without asking. Each conversation saves its own setting. The four modes are View only (仅可查看), Ask every time (每次询问, the default), Workspace edits (工作区内修改) and Full access (完全权限). You can change modes during a turn. The new mode applies from the next tool call, and an open confirmation still waits for your answer. The button is red in Full access.
- **Trusted folders.** Before the first conversation in a folder, StarBench asks whether you trust it. Trusting it means that the model can read that folder without asking and that its contents will be sent to the model provider. Edits and commands still follow the permission mode. Folders used before upgrading are treated as trusted. If you remove a workspace in the sidebar and choose it again, StarBench asks again.
- **Attaching files to messages.** Click the “+” at the bottom left of the composer, drag files onto the composer, or paste to add images and text files, up to 10 per message. Images are sent to the model as images, with oversized images scaled down first. Text file contents go before your own text. If the model does not accept images, StarBench retries with just the filename and displays a notice in the conversation. The live DeepSeek, Claude and xAI APIs were each tested once, and all three could see the image.
- **Workspace menu.** The “⋯” menu on a workspace row in the sidebar (also available by right-clicking) lets you change its display name, archive all of its conversations, or delete it together with the listed conversations. Changing the name affects only the name in the app. The folder and its files stay as they are.
- A spinning ring appears to the left of the name of a running conversation. An archived conversation shows the workspace it belongs to below it.

#### Improved

- The composer has been rearranged. The “+” (attachments and Skills) and the permission button are at the bottom left. Prompt (提示词) and plugin buttons such as Debug (调试) are now on the left below the composer, each with an icon. The statistics stay in the middle. The Skill list opens beside the “+” menu, and you can still type `/` to select a Skill.
- A tool call you deny appears as a yellow-bordered card with a warning icon and Access denied (存取被拒) on the right. Calls blocked by View only (仅可查看) or interrupted when you press Stop look the same. Failures and timeouts still appear in red.
- The New conversation (新对话) button now uses a quill icon. Deleting a workspace takes two clicks, and the entire row turns red on the second.
- When the sidebar reads the conversation list, it rereads only the conversation files that have changed. Conversations with images have larger files, and this keeps the list responsive.
- Context usage includes attachments, estimating about 1,500 tokens per image. If compaction merges the summary into the following message, that message's images still go with it. Debug Panel records do not retain image data.
- When a conversation is compacted, the record given to the model for its summary includes its own web searches, the pages found and the pages it read. Previously this information survived only in the reply text, so searches that the reply did not mention were lost after compaction.
- The README has a new “Using Gemini” section. “Model providers”, “Web search”, “Context compaction”, “Usage and context” and “Attaching files to a message” now describe the test results and Google's display requirements for search suggestions.

#### Fixed

- Claude's official API. When earlier context changes (for example, if you turn off search or edit the prompt), the old reasoning content is dropped and the answer continues. The API no longer returns a 400 saying the reasoning content belongs to another conversation.

#### Development and releases

- Added `test/web-search.test.ts`, covering each provider's search request format, parsing and displaying search records, what is sent back after search is turned off, DeepSeek's reserved names and reasoning rules, and requesting the page list with ChatGPT sign-in.
- Added `test/gemini.test.ts` with a mock Gemini service to test stream parsing, thought signatures, tool call round trips, search and page reading, errors and retries, the model list, and context compaction (manual compaction, compacting and resending after the service reports the conversation is too long, and mid-turn compaction).
- Gemini tests against the live API on 2026-11-24 (figures are in the README under “Using Gemini”).
  - Gemini 3.5 Flash-Lite — tool calls, Google Search, continuing after turning search off, switching from DeepSeek and continuing the conversation, manual compaction, and automatic compaction at the start of a turn and in the middle of one.
  - Gemini 4 Hydrogen — xHigh reasoning with search and a reasoning summary.

  Gemini 3.8 Flash kept reporting high demand that evening and could not be tested. Google's real “conversation too long” error has also not been observed, and that case has been tested only with a mock service.
- Added 25 tests for permission modes, attachments and trusted folders. The sidebar tests in `test/folders.test.ts` and `test/settings-model.test.ts` now cover renaming and deleting a workspace.
- For plugin authors, the API formats in the type definitions now include `'gemini'`. Plugins that observe requests and responses see a note in place of image data (`[N characters of picture data, left out of this record]`).

<a name="en-r9"></a>

### 0.1.0-r.9（2026-11-23）

#### Security

Fixed nine security issues in 0.1.0-r.8 and earlier (1 High, 2 Medium and 6 Low). The README's [Security notes](README.en.md#security-notes) describe each issue and the workarounds for older versions.

- Commands now launch the system PowerShell by its full path, and `taskkill` and `chcp` are started the same way. A `powershell.exe` of the same name in the working folder is no longer run. StarBench looks up the command for starting an MCP server in PATH first.
- File tools, files and images linked from replies, and files bundled with a Skill all resolve links to their real locations first. Anything outside the working folder or pointing to a location that no longer exists is rejected.
- The confirmation shows the working folder, marks invisible characters in commands (such as controls that reverse text direction) with red boxes, and explains which type of tool the “Don't ask again in this conversation” (本次会话不再询问) option allows.
- The packaged app's window cannot navigate to other pages. Writing to the clipboard is the only permission granted to a page.
- A saved API key is sent only to its original host. Keys and request headers for remote MCP servers are sent only over `https://`, or over `http://` to a local or LAN IP address.
- MCP configuration now uses the system's credential encryption for environment variable values and request header values. Existing plaintext values are encrypted automatically the first time the app starts after upgrading.
- Web pages, SVG files, Office documents and RTF files are now revealed in their folder instead of being opened directly. Hovering over a link in a reply displays the full URL.
- The packaged app enables Electron security switches (fuses). It cannot run as Node.js, `NODE_OPTIONS` and `--inspect` have no effect, and `app.asar` is verified at startup.
- Updated minimatch in the packaging tools to 11.0.9. `npm audit` reported no issues.

#### Added

- The app comes with two Skills, `create-skill` for writing Skills and `create-plugin` for writing StarBench plugins. A Skill of the same name from you or one of your plugins takes precedence.
- Settings → About (设置 → 关于) shows the revision beside the version (0.1.0-r.9).
- The ChatGPT sign-in button now has the ChatGPT icon, using the original asset OpenAI supplies for this type of button.
- The token usage card lists OpenAI cache writes and Claude reasoning separately. When it can distinguish the reasoning carried back with a reply, the context card gives it its own line.

#### Improved

- Reasoning levels use the providers' own names, Low, Medium, High, xHigh and Max. For OpenAI, the level its products call Extra High is shown as Extra High.
- Models StarBench recognizes no longer have an Unselected (未选择) state. The control starts at the model's preset level and the app sends that level explicitly to the provider. Presets are the defaults documented by each provider. GPT-6 models without a documented default use Medium. For local models and models it does not recognize, the app continues to omit this parameter.
- Search now runs on a background thread and stops if it has not finished in 30 seconds. A slow regular expression written by the model can no longer freeze the app.
- Several parts of the README are shorter and all test data is retained. The model providers table uses ✓ △ ✗ to show test coverage. The security notes are now a table with severity levels.

#### Development and releases

- The release workflow uses the part after the version in a tag as the revision in filenames. For example, `v0.1.0-r.9` produces `StarBench-0.1.0-r.9-win-x64-setup.exe`. You can also enter a revision when running the workflow manually.
- Each build produces `SHA256SUMS.txt` and a build provenance attestation. You can verify it with `gh attestation verify <文件> --repo Longying-2403/StarBench`.
- Actions in both workflows are pinned to commits, with their corresponding versions in comments.

<a name="en-r8"></a>

### 0.1.0-r.8（2026-11-23）

#### Added

- **Plugin UI.** Plugins can add buttons to the row below the composer and panels beside the conversation, and communicate with their background component through channels (see `docs/plugin-ui.md`, `types/starbench-plugin.d.ts` and the example `examples/plugins/hello-panel`). Plugins are now managed on a page in the main window. They can also add sampling parameters to requests and observe each request and response.
- **Debug Panel.** This built-in plugin adjusts temperature, Top-p, maximum output length, random seed, stop words and arbitrary request fields, and records usage and speed for each request. By default, it applies only to local models.
- **Usage and context.** The row below the composer shows turns, steps, elapsed time and speed, token usage and caching, and a breakdown of context by category. The figures come from the provider's own reports and are saved with the conversation. The context length comes from a value you enter, the provider's report or a built-in table of common models.
- **Context compaction.** As context approaches capacity, StarBench first trims tool results to fit, then clears older tool results. If it still needs space, it asks the model to summarize the earlier conversation. Records on screen and on disk stay complete. Compaction can be triggered by usage percentage, a token limit or manually. If the provider reports that the conversation is too long, StarBench compacts and resends once.
- **System prompts.** You can write a prompt for each model provider and append it to the built-in prompt or replace it. The built-in prompt names the model and asks it to reason in the language of your question.
- Images and files linked from replies inside the working folder can be displayed and opened. Remote images load only when clicked.
- The sidebar search box finds conversations by title and content (`Ctrl+K`).
- Notifications appear in the upper right of the window. Settings has an About (关于) page, and the app has its own icon.

#### Improved

- **xAI.** Each conversation sends fixed identifiers (`x-grok-conv-id` and `prompt_cache_key`) to help its requests reach a server that has read it and improve the chance of a cache hit.
- **Local models.** If the server rejects tool definitions, StarBench describes the tools in plain text and recognizes calls that the model writes in its reply. It can also separate reasoning that lacks an opening tag from the answer.
- OpenAI was tested with both an API key and a ChatGPT plan. The README gives the observed counts and caching behavior.

#### Development and releases

- GitHub Actions runs type checks, tests and builds on Windows with Node 22.18.0 and 26 for every push and PR.
- Pushing a tag that starts with `v` makes GitHub build the installer and zip and attach them to a draft Release. A manual run only builds them and leaves the files on the workflow run page.

<a name="en-2026-11-22"></a>

### 2026-11-22

#### Added

- **Multiple model providers.** DeepSeek, OpenAI, Anthropic, xAI and any OpenAI-compatible service can be configured side by side, each with its own key. They use three API formats, Chat Completions, Responses and Anthropic Messages. Choose models from the provider's list. You can switch models or providers partway through a conversation.
- **Sign in with a ChatGPT plan.** Sign in through OpenAI's Sign in with ChatGPT flow to use your plan's allowance for OpenAI models without an API key. Sign-in credentials are stored encrypted, just like keys.
- **Fast Mode.** The lightning button to the left of the slider is saved per model. For OpenAI, StarBench sends `service_tier: "priority"`. For Claude, it sends `speed: "fast"`. If the provider rejects it, StarBench automatically resends at normal speed and explains what happened in the conversation.
- **Provider-specific reasoning levels.** OpenAI and Anthropic have five levels, xAI goes up to xHigh, and DeepSeek offers Off (关闭), Low, High and Max.
- **Local models.** Connect to Ollama, LM Studio, llama.cpp, vLLM, LLaMA-Factory and other servers on your computer. Local and LAN addresses need no key. Settings includes common addresses under Local models (本地模型). Reasoning is displayed separately regardless of the field or `<think>` tag that carries it. LLaMA-Factory cannot stream with tools, so StarBench retrieves the whole answer at once and follows its strict alternating question-and-answer format.
- **Interface.** Drag to resize the sidebar, choose an icon for a conversation, and open pop-up menus that stay within the window. The reasoning level slider has animated feedback and notifications are more prominent.

#### Improved

- Tool arguments are checked against their definitions before execution. Replies refused or truncated by the provider do not execute any tools. When a supported Claude model is refused by the safety policy, the provider switches to another model to answer.
- Errors returned in a provider's own format (such as `{"detail": ...}` from FastAPI) display the original wording. If a local server is not running, StarBench tells you it cannot connect.

#### Fixed

- The system prompt now uses the local date. Previously it used the Greenwich date and was a day behind each morning in time zones farther east.

#### Documentation

- The README lists the services tested against live APIs (xAI's grok-4.7 and Anthropic's Claude Opus 5.5 and Haiku 5.5), and how to allow access in a ChatGPT Business workspace.

<a name="en-2026-11-21"></a>

### 2026-11-21

#### Added

- The first version of the project, a coding assistant shell built with Electron. Choose a working folder and chat with the model to have it read and write files, search code and run commands. The project was renamed from Open Harness to StarBench.
- **Plugins.** A plugin is a folder in the data directory that adds tools for the model. Plugins are disabled by default and can be enabled in settings without restarting.
- **Skills.** A `SKILL.md` in the same format as Anthropic Agent Skills. The model sees each Skill's name and description and reads the body when needed. You can also select a Skill for a message with `/` or the button.
- **MCP client.** Reads `mcp.json` and connects to MCP servers over stdio or HTTP. It asks you before every call to one of their tools.
- **Packaging.** `npm run dist` builds the Windows installer and zip. Only one instance can use a given data directory. Starting a second instance brings the existing window to the front.
- **Reasoning level.** Adjust it in the composer. The model name and supported levels are read from the provider's model list.
- **Composer and sidebar.** In a new conversation the composer is centered in the window. After the first message it moves to the bottom, growing with the text up to eight lines. Choose a working folder from the ones you have used, or add another. Conversations are grouped by working folder and can be renamed, archived or deleted.

#### Fixed

- Non-ASCII text such as Chinese characters in Windows command output is no longer garbled.
- Saving a conversation while reading the conversation list could fail on Windows and lose the last reply. Reads and writes to the same file are now queued.
- Pressing Stop while a confirmation is open now records the pending call as Cancelled (已取消). Previously it was recorded as Denied (已拒绝).
- API keys are now stored using Electron's asynchronous encryption API. Existing keys can still be decrypted.
