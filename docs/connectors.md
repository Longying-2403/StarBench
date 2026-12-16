# 连接器 · Connectors

[简体中文](#简体中文) · [English](#english)

<a name="连接器"></a>

## 简体中文

连接器是预先配好的服务：连上以后，模型就多了一组可以用的工具。连接器在侧边栏"插件"页的"连接器"标签里，目前只有 GitHub 一个。它底层是由应用代管的 MCP 服务器，不出现在"MCP"标签的列表里（MCP 见 [mcp.md](mcp.md)）。

### GitHub

连上 GitHub 以后，模型能读你的仓库、Issue 和 Pull Request，包括私人仓库。连接时用的令牌只能读：模型能看，不能改。真正起限制作用的是令牌本身，创建页面里预填的权限全部是只读。连的是 GitHub 官方远程 MCP 服务器的只读地址（`api.githubcopilot.com`），这个地址写在应用里，不能改。

要让模型写，连上以后另外开启写入，那要用另一个令牌，见下面的"写入"。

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
- 调用前问不问，按对话的权限模式（写入的工具不一样，见下面的"写入"）：
  - "每次询问"和"工作区内修改"下，每次调用前都先问。在确认框里选了"本次会话不再询问「工具名」"的工具，在那个对话里不再问，重启应用后恢复。
  - "完全权限"下直接执行，不再询问；"仅可查看"下不执行。
- 模型读到的内容，包括私人仓库里的，会发给这个对话所用的模型服务；用本机或局域网里的模型时，会发到运行这个模型的机器：这台电脑，或者局域网里的另一台。
- 仓库、Issue 和 Pull Request 里的文字可能是别人写的，里面可能夹着让模型去做别的事的话。"完全权限"下，模型照着做之前不会先问。读别人也能写的仓库时，请保持"每次询问"，在允许之前看一下模型要做什么。

#### 写入

开启写入以后，模型能用连接器在写入令牌勾选的仓库里做这些事，每一次都先问你：

- **Issue 和评论**：新建和修改 Issue（Pull Request 的标题、正文、标签、指派和里程碑也能这样改），在 Issue 和 Pull Request 下发表评论。
- **分支和文件**：新建分支，在分支上新建、修改和删除文件，推送提交。只能在名字以 `starbench/` 开头的分支上做。
- **Pull Request**：从已有的分支新建 Pull Request。
- **合并 Pull Request**：要再另外允许，默认不允许，见下面的"合并"。

这一版不提供：改 Issue 的状态（关闭、重开、锁定）和子 Issue，关闭或重开 Pull Request、改它的目标分支或更新它的分支，评审，改或删评论，以及新建、复刻（fork）或删除仓库。

##### 开启

1. 打开 GitHub 这个连接器的管理（那一行的编辑按钮），在"访问令牌"那一行点"开启写入…"。要先连上读取，才能开启写入。
2. 先看一遍写入能做什么、有什么拦不住（见下面的"拦不住的"），点"继续"。
3. 第 1 步：点"打开 GitHub 的创建页面"。名称（StarBench write）、有效期（30 天）和权限已经填好，权限是读写：Contents、Issues、Pull requests。在"Repository access"里选"Only select repositories"，只勾要让模型写的仓库，再点"Generate token"。
4. 第 2 步：把写入令牌粘贴进来，点"开启写入"。

写入用的令牌：

- 是另一个令牌：不能和读取用的是同一个，但要属于同一个账号。连接时应用会向 GitHub 问两个令牌各属于哪个账号：不是同一个账号，或者有一个问不到，就不用写入令牌。
- 同样只收细粒度令牌，用系统凭据加密后保存在这台电脑上，只发给 `api.githubcopilot.com`（同一个服务不带只读限制的地址）；页面上不再显示，也不会发给模型。
- 应用看不出这个令牌勾的是全部仓库还是几个仓库，请在 GitHub 的页面上自己看清楚。
- 读取连上以后，写入才会连接；读取断开或者停用时，写入也一起关掉。

##### 连接器的写入每一次都先问

- 写入的工具以 `mcp__github-write__工具名` 的形式出现。每次调用前都先问你，在"完全权限"下也问，也没有"本次会话不再询问"；"仅可查看"下不执行。
- 这里说的写入、合并和询问，只管连接器自己的工具。模型运行的命令用的是这台电脑上已经登录的账号（例如 gh、git），也可能写入 GitHub、合并 Pull Request；这些命令照对话的权限模式处理，在"完全权限"下不先问你。
- 确认框写明仓库、要做的事（例如"新建 Issue"、"推送 1 个提交，3 个文件"）、要写的全部内容（每个文件的路径和内容都列出来，不省略），这是这一轮的第几次写入，以及可能会通知到谁。
- 写进去以后，能看这个仓库的人都看得到；评论、指派、请人评审和 @ 可能会给别人发通知，发出去收不回。
- 调用的格式和预期的不一样时，确认框会说明，并列出完整的参数。之前有一次同样的写入结果不明时（例如连接中断），确认框会提醒它可能已经做了，请你先核对。
- 不合下面这些规定的调用，应用不问你，也不发出去，模型会被告知原因。发出以前，应用还会照同样的规定再看一遍。

##### 规定

- 文件只写在名字以 `starbench/`（小写）开头的分支上，改不到默认分支和别的分支：默认分支的名字就算也以 `starbench/` 开头，也不写。哪个是默认分支，应用在问你以前和你允许以后各向 GitHub 查一次，查不到就不写，也不删。
- 分支要先建好：分支不存在，或者仓库还没有任何提交时，不写，也不删。
- 这些路径不写也不删（不分大小写）：
  - 第一层是 `.github`、`.git`、`.vscode`、`.idea`、`.devcontainer`、`.circleci`、`.buildkite`、`.husky` 的；
  - 仓库最上层的 CI 配置（`.gitlab-ci.yml`、`.travis.yml`、`azure-pipelines.yml`、`bitbucket-pipelines.yml`、`.drone.yml`、`appveyor.yml`、`.appveyor.yml`、`Jenkinsfile`），以及 `.gitmodules`、`.lfsconfig`、`.devcontainer.json`、`.gitpod.yml`、`CODEOWNERS`（还有 `docs/CODEOWNERS`）、`.pre-commit-config.yaml` 和 Renovate 的配置；
  - 任何位置的 `action.yml`、`action.yaml`、`.npmrc`、`.yarnrc`、`.yarnrc.yml`、`netlify.toml`、`vercel.json`。
- 一次调用最多写 20 个文件、200,000 个字符。标题、正文和提交说明也有长度上限。
- 删除一次删一个路径，作为一个提交。确认框里看不出这个路径是文件还是文件夹；是文件夹的话，里面的东西可能一起删掉。

##### 合并

- 写入连上以后，在管理里"访问令牌"那一行点"允许合并…"，看过说明以后点"允许合并"。这一项对写入令牌能用到的所有仓库都有效；随时可以点"不再允许合并"取消。
- 允许以后，模型可以请求把 Pull Request 合并进它的目标分支，包括默认分支。每一次都先问你，在"完全权限"下也问，也没有"本次会话不再询问"。这只管连接器自己的合并工具。模型运行的命令用的是这台电脑上已经登录的账号（例如 gh、git），不管这里允不允许合并，也可能合并 Pull Request；这些命令照对话的权限模式处理，在"完全权限"下不先问你。
- 只合并这样的 Pull Request：开着，不是草稿；是这个账号开的；从同一个仓库里名字以 `starbench/` 开头的分支开的；GitHub 说可以直接合并（没有冲突，也没有被仓库的规则挡住）。
- 问你以前，应用自己向 GitHub 读一遍这个 Pull Request，读不到或者不符合这些条件，就不问你，也不合并。确认框写出读到的：从哪个分支合并进哪个分支、最新的提交、提交和文件的个数、增删的行数、发起人、合并的方式，以及 GitHub 的判断。合并的只是读到的那个最新提交。
- 你允许以后、发出以前，应用会再读一遍：和卡上写的有任何不一样（最新提交、分支、发起人、标题、提交数、文件数、增删的行数），或者 GitHub 对能不能合并说得比卡上差，这次就不合并；模型会被告知重新读一遍，还要合并就再问你一次。
- 确认框里看不到改了什么：请先在 GitHub 上看过改动（确认框里有链接）再允许。分支上的提交不一定都是在 StarBench 里确认过的：别人、你自己、仓库的自动流程都可以往上推送，也可以改到 `.github` 这类 StarBench 自己不写的文件。
- 合并撤不回，之后只能再提交一次把它改回去。

##### 拦不住的

- 仓库的自动流程（例如 GitHub Actions）如果在任何分支有推送时、或者有 Pull Request 时都会运行，模型推上去的代码就会被它运行，流程能用到的 secrets 也可能被带走。StarBench 不写 `.github` 和常见的 CI 配置，可是挡不住流程去运行仓库里别的文件，例如测试和脚本。
- 新建分支和推送都可能触发自动流程；新的 Issue、评论和 Pull Request，也可能让仓库自己设的自动流程动起来，例如按评论里的命令办事的机器人。
- 合并以后，目标分支上要是有自动流程（例如发布、部署），也会运行，能用到仓库的 secrets。
- 仓库、Issue 和 Pull Request 里别人写的文字，可能让模型去写你没让它写的东西。
- 所以只勾要让模型写的仓库，并且只在你清楚自动流程怎么设置的仓库上开启写入；允许以前，看清确认框里的仓库和内容。

##### 关闭写入

- "关闭写入"会关掉写入的连接，删掉这里保存的写入令牌；读取照旧。GitHub 上的令牌还在，请到 GitHub 的令牌设置里撤销。
- "更换写入令牌"时，新的令牌连上了才保存；没连上的话，保存的还是原来的那个。
- "MCP"标签里如果有叫 `github-write` 的服务器（不分大小写），它不会连接：这个名字留给了写入的工具，请给它改个名字。插件也不能注册以 `mcp__github-write__` 开头的工具。

#### 停用、断开和出错

- 关掉那一行的开关就是停用：令牌留着，工具不再发给模型。
- "断开连接"会关掉连接、收回工具，对话里对这些工具选过的"本次会话不再询问"也一起作废，并删掉这里保存的令牌（开着写入时，读取和写入的两个都删掉）。GitHub 上的令牌还在，请到 GitHub 的令牌设置里撤销，页面上有链接。
- 令牌到期或在 GitHub 上被撤销时，GitHub 回答 401，那一行会写明，请点"更换令牌"。回答 403 时，多半是令牌的权限不够，或者仓库所属的组织不允许这种令牌。
- 应用不会自己重试，也不会自己重连：启动时连一次，之后只在你点"重试"、重新打开开关或更换令牌时再连。
- 更换令牌时，新的令牌连上了才保存；没连上的话，保存的还是原来的那个。
- "MCP"标签里如果有叫 `github` 的服务器（不分大小写），它的工具会和连接器的同名，所以那个服务器照旧，连接器不连接，并写明原因。

#### 目前的限制

- 只有 GitHub 一个连接器。
- 写入不能改 Issue 的状态，不能评审，也不能删除分支或仓库；文件只写在 `starbench/` 开头的分支上。
- 只能用令牌连接，不能用浏览器登录 GitHub。
- 地址固定，不能改。别的服务可以在"MCP"标签里自己添加。

<a name="connectors"></a>

## English

Connectors are services set up in advance: once one is connected, the model has another set of tools to use. They are on the **Connectors** (连接器) tab of the sidebar's **Plugins** (插件) page, and GitHub is the only one so far. Underneath, connectors are MCP servers that StarBench manages. They are not listed on the **MCP** tab (for MCP, see [Using MCP servers](mcp.md#english)).

### GitHub

Once GitHub is connected, the model can read your repositories, issues, and pull requests, private repositories included. The token used to connect can only read: the model can look but cannot change anything. What really sets the limit is the token itself: every permission filled in on the creation page is read-only. StarBench connects to the read-only address of GitHub's official remote MCP server (`api.githubcopilot.com`). The address is built into StarBench and cannot be changed.

To let the model write, turn on writing separately once connected. That takes another token; see “Writing” below.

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

- The tools appear as `mcp__github__<tool name>`. With every message, their names, descriptions, and parameter formats are sent to the model: they take up context and cost a little more. Turn the connector off when you do not need it.
- Whether StarBench asks before a call depends on the conversation's permission mode (write tools are different; see “Writing” below):
  - In **Ask every time** (每次询问) and **Workspace write** (工作区内修改), it asks before each call. A tool for which you chose **Don't ask again for "…" in this conversation** (本次会话不再询问「…」) in the approval dialog is not asked about again in that conversation until the app restarts.
  - In **Full access** (完全权限) the tools run without asking. In **View only** (仅可查看) they do not run.
- What the model reads, including the contents of private repositories, is sent to the model service that the conversation uses. With a model on this computer or the local network, it goes to the machine that runs the model: this computer, or another one on the local network.
- Text in repositories, issues, and pull requests may have been written by others and may contain instructions for the model. In **Full access**, the model does not ask you before following them. When the model reads repositories that others can also write to, keep **Ask every time** and check what the model is about to do before you allow it.

#### Writing

Once writing is turned on, the model can do the following through the connector in the repositories the write token covers, and it asks you first every time:

- **Issues and comments**: create and edit issues (the title, body, labels, assignees, and milestone of pull requests can be edited this way too), and comment on issues and pull requests.
- **Branches and files**: create branches, create, edit, and delete files on branches, and push commits. Only on branches whose names start with `starbench/`.
- **Pull requests**: create a pull request from an existing branch.
- **Merging pull requests**: needs another permission, off by default. See “Merging” below.

Not offered in this version: changing an issue's state (closing, reopening, locking) and sub-issues; closing or reopening a pull request, changing its base branch, or updating its branch; reviews; editing or deleting comments; and creating, forking, or deleting repositories.

##### Turning it on

1. Open the management of the GitHub connector (the edit button in its row), and in the **Access token** (访问令牌) row, select **Turn on writing…** (开启写入…). Reading must be connected first.
2. Read what writing can do and what it cannot stop (see “What cannot be stopped” below), then select **Continue** (继续).
3. Step 1: select **Open the creation page on GitHub** (打开 GitHub 的创建页面). The name (StarBench write), the expiration (30 days), and the permissions are filled in, and the permissions are read and write: Contents, Issues, Pull requests. Under **Repository access**, choose **Only select repositories**, tick only the repositories the model should write to, and select **Generate token**.
4. Step 2: paste the write token and select **Turn on writing** (开启写入).

The write token:

- It is another token: it cannot be the same one as for reading, but it must belong to the same account. When connecting, StarBench asks GitHub which account each of the two tokens belongs to. If they belong to different accounts, or the owner of either cannot be found out, the write token is not used.
- As for reading, only fine-grained tokens are accepted. It is saved on this computer only, encrypted with your system credentials, and sent only to `api.githubcopilot.com` (the address of the same service without the read-only limit). It is not shown on the page again, and it is not sent to the model.
- StarBench cannot tell whether the token covers all repositories or only some. Check this yourself on GitHub's page.
- Writing connects only once reading is connected. When reading is disconnected or turned off, writing is turned off with it.

##### Connector writes ask every time

- The write tools appear as `mcp__github-write__<tool name>`. StarBench asks before every call, in **Full access** too, and there is no **Don't ask again**. In **View only** they do not run.
- What is said here about writing, merging, and asking covers only the connector's own tools. Commands the model runs use the accounts signed in on this computer (gh or git, for example) and may also write to GitHub or merge pull requests; they go by the conversation's permission mode, and in **Full access** you are not asked first.
- The approval dialog shows the repository, what will be done (for example, “Create an issue” or “Push 1 commit; files in it: 3”), everything that will be written (the path and contents of every file, with nothing left out), which write of this turn it is, and who may be notified.
- Once written, it can be seen by everyone who can see the repository. Comments, assignments, review requests, and @-mentions may notify other people and cannot be taken back once sent.
- When a call's format is not what StarBench expects, the approval dialog says so and lists all the parameters. When the result of the same write was unknown once before (for example, because the connection broke), the dialog warns that it may already have been done and asks you to check first.
- A call that breaks the rules below is not sent, and StarBench does not ask you about it; the model is told why. Before sending, StarBench checks the same rules once more.

##### Rules

- Files are written only on branches whose names start with `starbench/` (lowercase); the default branch and other branches cannot be changed. Even if the default branch's name starts with `starbench/`, nothing is written to it. StarBench asks GitHub which branch is the default once before asking you and once after you allow, and writes or deletes nothing if it cannot find out.
- The branch must exist first: if it does not, or the repository has no commits yet, nothing is written or deleted.
- These paths are neither written nor deleted (in any letter case):
  - paths whose first folder is `.github`, `.git`, `.vscode`, `.idea`, `.devcontainer`, `.circleci`, `.buildkite`, or `.husky`;
  - CI configuration at the top of the repository (`.gitlab-ci.yml`, `.travis.yml`, `azure-pipelines.yml`, `bitbucket-pipelines.yml`, `.drone.yml`, `appveyor.yml`, `.appveyor.yml`, `Jenkinsfile`), as well as `.gitmodules`, `.lfsconfig`, `.devcontainer.json`, `.gitpod.yml`, `CODEOWNERS` (and `docs/CODEOWNERS`), `.pre-commit-config.yaml`, and Renovate's configuration;
  - `action.yml`, `action.yaml`, `.npmrc`, `.yarnrc`, `.yarnrc.yml`, `netlify.toml`, and `vercel.json` anywhere.
- One call writes at most 20 files and 200,000 characters. Titles, bodies, and commit messages have length limits too.
- A delete removes one path, as one commit. The approval dialog does not show whether the path is a file or a folder; if it is a folder, its contents may be deleted with it.

##### Merging

- Once writing is connected, select **Allow merging…** (允许合并…) in the **Access token** row of the management, read the explanation, and select **Allow merging** (允许合并). This applies to every repository the write token can reach. You can cancel it at any time with **Stop allowing merges** (不再允许合并).
- Once allowed, the model can ask to merge a pull request into its base branch, the default branch included. Every merge asks you first, in **Full access** too, and there is no **Don't ask again**. This covers only the connector's own merge tool. Commands the model runs use the accounts signed in on this computer (gh or git, for example) and may merge pull requests whether or not merging is allowed here; they go by the conversation's permission mode, and in **Full access** you are not asked first.
- StarBench merges only a pull request that is open and not a draft, was opened by this account, comes from a branch in the same repository whose name starts with `starbench/`, and that GitHub says can be merged directly (no conflicts, and not blocked by the repository's rules).
- Before asking you, StarBench reads the pull request from GitHub itself. If it cannot read it, or the pull request does not meet these conditions, StarBench neither asks nor merges. The approval dialog shows what it read: which branch is merged into which, the latest commit, the number of commits and files, the lines added and removed, who opened it, the merge method, and GitHub's verdict. Only the latest commit that was read is merged.
- After you allow and before sending, StarBench reads the pull request once more. If anything differs from what the dialog showed (the latest commit, the branches, who opened it, the title, the number of commits or files, or the lines added and removed), or GitHub now says less about whether it can be merged, nothing is merged this time; the model is told to read it again and to ask you again if it still wants to merge.
- The approval dialog does not show what changed: look at the changes on GitHub first (the dialog has a link), then allow. Not every commit on the branch was necessarily approved in StarBench: other people, you, and the repository's automation can push to it, and can change files such as `.github` that StarBench itself does not write.
- A merge cannot be undone; afterwards, you can only make another commit that changes it back.

##### What cannot be stopped

- If the repository's automation (for example, GitHub Actions) runs on pushes to any branch or on pull requests, the code the model pushes is run by it, and secrets the workflow can use may be taken. StarBench does not write `.github` or common CI configuration, but it cannot stop a workflow from running other files in the repository, such as tests and scripts.
- Creating branches and pushing can both trigger automation. New issues, comments, and pull requests can also set off automation the repository has set up, for example bots that act on commands in comments.
- After a merge, any automation on the base branch (for example, releases or deployments) runs too and can use the repository's secrets.
- Text that others wrote in repositories, issues, and pull requests may make the model write things you did not ask for.
- So tick only the repositories the model should write to, and turn on writing only for repositories whose automation you understand. Before you allow a write, check the repository and the contents in the approval dialog.

##### Turning off writing

- **Turn off writing** (关闭写入) closes the write connection and deletes the write token saved here; reading goes on as before. The token still exists on GitHub: revoke it in GitHub's token settings.
- When you select **Replace write token** (更换写入令牌), the new token is saved only once it has connected. If it does not connect, the earlier one stays saved.
- If the **MCP** tab has a server called `github-write` (in any letter case), it does not connect: the name is kept for the write tools. Please rename it. Plugins cannot register tools whose names start with `mcp__github-write__` either.

#### Turning off, disconnecting, and errors

- Turning off the switch in the row turns the connector off: the token is kept, and its tools are no longer sent to the model.
- **Disconnect** (断开连接) closes the connection, removes the tools, cancels any **Don't ask again** choices for these tools in conversations, and deletes the token saved here (both the read and the write tokens, if writing is on). The tokens still exist on GitHub: revoke them in GitHub's token settings. The page links to them.
- When the token has expired or was revoked on GitHub, GitHub answers 401 and the row says so. Select **Replace token** (更换令牌). An answer of 403 usually means that the token's permissions are not enough, or that the organization that owns the repository does not allow this kind of token.
- StarBench does not retry or reconnect by itself: it connects once at startup, and after that only when you select **Retry** (重试), turn the connector back on, or replace the token.
- When you replace the token, the new one is saved only once it has connected. If it does not connect, the earlier token stays saved.
- If the **MCP** tab has a server called `github` (in any letter case), its tools would have the same names as the connector's. That server stays as it is, the connector does not connect, and the row says why.

#### Current limitations

- GitHub is the only connector.
- Writing cannot change the state of issues, cannot review, and cannot delete branches or repositories. Files are written only on branches whose names start with `starbench/`.
- Only a token can be used to connect. Signing in to GitHub in the browser is not supported.
- The address is fixed and cannot be changed. You can add other services yourself on the **MCP** tab.
