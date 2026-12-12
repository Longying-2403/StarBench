# 连接器 · Connectors

[简体中文](#简体中文) · [English](#english)

<a name="连接器"></a>

## 简体中文

连接器是预先配好的服务：连上以后，模型就多了一组可以用的工具。连接器在侧边栏"插件"页的"连接器"标签里，目前只有 GitHub 一个。它底层是一个由应用代管的 MCP 服务器，不出现在"MCP"标签的列表里（MCP 见 [mcp.md](mcp.md)）。

### GitHub

连上 GitHub 以后，模型能读你的仓库、Issue 和 Pull Request，包括私人仓库。这一版只读：模型能看，不能改。真正起限制作用的是令牌本身，创建页面里预填的权限全部是只读。连的是 GitHub 官方远程 MCP 服务器的只读地址（`api.githubcopilot.com`），这个地址写在应用里，不能改。

#### 连接

1. 在 GitHub 那一行点"连接"。
2. 第 1 步：点"打开 GitHub 的创建页面"。名称（StarBench）、有效期（90 天）和权限已经填好，权限全部是只读：Contents、Issues、Pull requests。在"Repository access"里选"Only select repositories"，只勾要让 StarBench 用的仓库，再点"Generate token"。有效期可以在那个页面上改，到期后应用会提示你换一个新的。
3. 第 2 步：把令牌粘贴进来，点"连接"。

连上以后，那一行写着连到的账号、工具的个数，以及这些工具大约占多少 token。账号是连接时向 GitHub 问来的令牌主人，应用只留下账号名。

想让模型看到别的仓库，到 GitHub 的令牌设置里改这个令牌，不用重新连接。

#### 令牌

- 只收细粒度个人访问令牌（fine-grained token，以 `github_pat_…` 开头）。
- 旧式令牌（`ghp_` 开头）不收：它只要能读私人仓库，就能读写你所有的仓库，没法只给几个仓库。给应用用的令牌（`gho_`、`ghu_`、`ghs_`、`ghr_` 开头）也不收。不收的令牌什么都不会发出去。
- 令牌只保存在这台电脑上，用系统凭据加密后存在本机的 `connectors.json` 里；只发给 `api.githubcopilot.com`。页面上不再显示，也不会发给模型。
- GitHub 把请求转到别的地址时，应用不跟过去，令牌不会被带到别处。
- 换电脑或换 Windows 账户以后，保存的令牌读不出来，要重新连接。

#### 模型怎么用

- 工具以 `mcp__github__工具名` 的形式出现。每发一条消息，这些工具的名称、说明和参数格式都会一起发给模型：会占上下文，也会多花一点钱。用不到时停用就能省下来。
- 调用前问不问，按对话的权限模式：
  - "每次询问"和"工作区内修改"下，每次调用前都先问。在确认框里选了"本次会话不再询问「工具名」"的工具，在那个对话里不再问，重启应用后恢复。
  - "完全权限"下直接执行，不再询问；"仅可查看"下不执行。
- 模型读到的内容，包括私人仓库里的，会发给这个对话所用的模型服务；用本地模型时留在这台电脑上。
- 仓库、Issue 和 Pull Request 里的文字可能是别人写的，里面可能夹着让模型去做别的事的话。"完全权限"下，模型照着做之前不会先问。读别人也能写的仓库时，请保持"每次询问"，在允许之前看一下模型要做什么。

#### 停用、断开和出错

- 关掉那一行的开关就是停用：令牌留着，工具不再发给模型。
- "断开连接"会关掉连接、收回工具，对话里对这些工具选过的"本次会话不再询问"也一起作废，并删掉这里保存的令牌。GitHub 上的令牌还在，请到 GitHub 的令牌设置里撤销，页面上有链接。
- 令牌到期或在 GitHub 上被撤销时，GitHub 回答 401，那一行会写明，请点"更换令牌"。回答 403 时，多半是令牌的权限不够，或者仓库所属的组织不允许这种令牌。
- 应用不会自己重试，也不会自己重连：启动时连一次，之后只在你点"重试"、重新打开开关或更换令牌时再连。
- 更换令牌时，新的令牌连上了才保存；没连上的话，保存的还是原来的那个。
- "MCP"标签里如果有叫 `github` 的服务器（不分大小写），它的工具会和连接器的同名，所以那个服务器照旧，连接器不连接，并写明原因。

#### 目前的限制

- 只有 GitHub 一个连接器，只读。
- 只能用令牌连接，不能用浏览器登录 GitHub。
- 地址固定，不能改。别的服务可以在"MCP"标签里自己添加。

<a name="connectors"></a>

## English

Connectors are services set up in advance: once one is connected, the model has another set of tools to use. They are on the **Connectors** (连接器) tab of the sidebar's **Plugins** (插件) page, and GitHub is the only one so far. Underneath, a connector is an MCP server that StarBench manages. It is not listed on the **MCP** tab (for MCP, see [Using MCP servers](mcp.md#english)).

### GitHub

Once GitHub is connected, the model can read your repositories, issues, and pull requests, private repositories included. This version is read-only: the model can look but cannot change anything. What really sets the limit is the token itself: every permission filled in on the creation page is read-only. StarBench connects to the read-only address of GitHub's official remote MCP server (`api.githubcopilot.com`). The address is built into StarBench and cannot be changed.

#### Connecting

1. Select **Connect** (连接) in the GitHub row.
2. Step 1: select **Open the creation page on GitHub** (打开 GitHub 的创建页面). The name (StarBench), the expiration (90 days), and the permissions are filled in, and every permission is read-only: Contents, Issues, Pull requests. Under **Repository access**, choose **Only select repositories**, tick only the repositories StarBench should use, and select **Generate token**. You can change the expiration on that page. Once the token has expired, StarBench tells you to make a new one.
3. Step 2: paste the token and select **Connect**.

Once connected, the row shows the account, the number of tools, and about how many tokens the tools take. The account is the token's owner, as GitHub reported it when the connector was connected. StarBench keeps only the account name.

To let the model see other repositories, change the token in its settings on GitHub. There is no need to connect again.

#### The token

- Only fine-grained personal access tokens (beginning with `github_pat_…`) are accepted.
- Classic tokens (beginning with `ghp_`) are refused: one that can read private repositories can read and write all your repositories and cannot be limited to a few. Tokens meant for apps (beginning with `gho_`, `ghu_`, `ghs_`, or `ghr_`) are refused too. Nothing is sent for a refused token.
- The token is saved on this computer only, encrypted with your system credentials, in `connectors.json`. It is sent only to `api.githubcopilot.com`. It is not shown on the page again, and it is not sent to the model.
- If GitHub redirects a request to another address, StarBench does not follow it, so the token goes nowhere else.
- After you change computers or Windows accounts, the saved token cannot be read. Connect again.

#### How the model uses it

- The tools appear as `mcp__github__工具名`, where the last part is the tool's name. With every message, their names, descriptions, and parameter formats are sent to the model: they take up context and cost a little more. Turn the connector off when you do not need it.
- Whether StarBench asks before a call depends on the conversation's permission mode:
  - In **Ask every time** (每次询问) and **Workspace write** (工作区内修改), it asks before each call. A tool for which you chose **Don't ask again for "…" in this conversation** (本次会话不再询问「…」) in the approval dialog is not asked about again in that conversation until the app restarts.
  - In **Full access** (完全权限) the tools run without asking. In **View only** (仅可查看) they do not run.
- What the model reads, including the contents of private repositories, is sent to the model service that the conversation uses. With a local model it stays on this computer.
- Text in repositories, issues, and pull requests may have been written by others and may contain instructions for the model. In **Full access**, the model does not ask you before following them. When the model reads repositories that others can also write to, keep **Ask every time** and check what the model is about to do before you allow it.

#### Turning off, disconnecting, and errors

- Turning off the switch in the row turns the connector off: the token is kept, and its tools are no longer sent to the model.
- **Disconnect** (断开连接) closes the connection, removes the tools, cancels any **Don't ask again** choices for these tools in conversations, and deletes the token saved here. The token still exists on GitHub: revoke it in GitHub's token settings. The page links to them.
- When the token has expired or was revoked on GitHub, GitHub answers 401 and the row says so. Select **Replace token** (更换令牌). An answer of 403 usually means that the token's permissions are not enough, or that the organization that owns the repository does not allow this kind of token.
- StarBench does not retry or reconnect by itself: it connects once at startup, and after that only when you select **Retry** (重试), turn the connector back on, or replace the token.
- When you replace the token, the new one is saved only once it has connected. If it does not connect, the earlier token stays saved.
- If the **MCP** tab has a server called `github` (in any letter case), its tools would have the same names as the connector's. That server stays as it is, the connector does not connect, and the row says why.

#### Current limitations

- GitHub is the only connector, and it is read-only.
- Only a token can be used to connect. Signing in to GitHub in the browser is not supported.
- The address is fixed and cannot be changed. You can add other services yourself on the **MCP** tab.
