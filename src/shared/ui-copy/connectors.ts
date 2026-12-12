// Interface copy in Simplified Chinese, Traditional Chinese (Taiwan), and English.
// The connectors: their tab of the plugins page, and what the main process says of them.
export const connectors = [
  ['连接器', '連接器', 'Connectors'],
  [
    '连接器是预先配好的服务：连上以后，模型就多了一组可以用的工具。模型能做什么，由你给的令牌的权限决定。',
    '連接器是預先設定好的服務：連上以後，模型就多了一組可以使用的工具。模型能做什麼，由你提供的權杖的權限決定。',
    'Connectors are services set up in advance: once one is connected, the model has another set of tools to use. What the model can do is decided by the permissions of the token you give.'
  ],
  [
    '在“每次询问”和“工作区内修改”模式下，每次调用连接器的工具前都会先问你；在确认框里选了“本次会话不再询问”的那个工具，在那个对话里不再问，重启应用后恢复。在“完全权限”模式下直接执行，不再询问；在“仅可查看”模式下不执行。',
    '在「每次詢問」和「工作區內修改」模式下，每次呼叫連接器的工具前都會先問你；在確認對話方塊中選了「本次對話不再詢問」的那個工具，在那個對話裡不會再問，重新啟動應用程式後恢復。在「完全權限」模式下直接執行，不再詢問；在「僅可查看」模式下不執行。',
    'In Ask every time and Workspace write, StarBench asks you before each call of a connector’s tool; a tool for which you chose “Don’t ask again” in the approval dialog is not asked about again in that conversation until the app restarts. In Full access the tools run without asking; in View only they do not run.'
  ],
  [
    '模型读到的内容（包括私人仓库里的）会发给这个对话所用的模型服务；用本地模型时留在这台电脑上。',
    '模型讀到的內容（包括私人儲存庫中的）會傳給這個對話所使用的模型服務；使用本地模型時則留在這台電腦上。',
    'What the model reads, including the contents of private repositories, is sent to the model service that the conversation uses; with a local model it stays on this computer.'
  ],
  [
    '仓库、Issue 和 Pull Request 里的文字可能是别人写的，里面可能夹着让模型去做别的事的话；在“完全权限”模式下，模型照着做之前不会先问你。',
    '儲存庫、Issue 和 Pull Request 中的文字可能是別人寫的，裡面可能夾帶要模型去做其他事的話；在「完全權限」模式下，模型照著做之前不會先問你。',
    'Text in repositories, issues and pull requests may be written by other people and may contain instructions telling the model to do something else; in Full access, the model does not ask you before following them.'
  ],
  ['现在每条消息都会带上连接器的 {0}，约 {1} Token。', '現在每則訊息都會帶上連接器的 {0}，約 {1} Token。', 'Every message now carries {0} from connectors, about {1} tokens.'],
  ['现在没有连接器的工具会发给模型。', '現在沒有連接器的工具會傳給模型。', 'No connector tools are sent to the model right now.'],
  [
    '连接器的设置文件现在读不到，读到后会自动恢复。在那之前不能连接，也不能更改。',
    '連接器的設定檔現在讀不到，讀到後會自動恢復。在那之前不能連線，也不能變更。',
    'The connectors’ settings file cannot be read right now; it recovers by itself once it can be. Until then nothing can be connected or changed.'
  ],
  ['可以连接的服务', '可以連接的服務', 'Services you can connect'],
  [
    '让模型读你的仓库、Issue 和 Pull Request，包括私人仓库。',
    '讓模型讀取你的儲存庫、Issue 和 Pull Request，包括私人儲存庫。',
    'Lets the model read your repositories, issues and pull requests, private repositories included.'
  ],
  ['还没有连接', '還沒有連接', 'Not connected'],
  ['已连接', '已連接', 'Connected'],
  ['连接', '連接', 'Connect'],
  ['更换令牌', '更換權杖', 'Replace token'],
  ['断开连接', '中斷連接', 'Disconnect'],
  ['管理 {0}', '管理 {0}', 'Manage {0}'],
  ['启用 {0} 连接器', '啟用 {0} 連接器', 'Turn the {0} connector on'],
  [
    '没有你要的服务？在“MCP”页可以自己添加任何 MCP 服务器。',
    '沒有你要的服務？在「MCP」頁可以自行新增任何 MCP 伺服器。',
    'Is the service you want not here? You can add any MCP server yourself on the MCP tab.'
  ],
  ['连接 {0}', '連接 {0}', 'Connect {0}'],
  ['更换 {0} 的令牌', '更換 {0} 的權杖', 'Replace the {0} token'],
  [
    '这一版只读：模型能看仓库里的文件、Issue 和 Pull Request，不能改。真正起限制作用的是令牌本身：创建页面里预填的权限全部是只读。',
    '這一版是唯讀：模型能查看儲存庫中的檔案、Issue 和 Pull Request，不能修改。真正發揮限制作用的是權杖本身：建立頁面中預先填好的權限全部是唯讀。',
    'This version is read-only: the model can look at the files, issues and pull requests of a repository and cannot change them. What really sets the limit is the token itself: every permission filled in on the creation page is read-only.'
  ],
  ['第 1 步　在 {0} 创建访问令牌', '第 1 步　在 {0} 建立存取權杖', 'Step 1: Create an access token on {0}'],
  ['打开 {0} 的创建页面', '開啟 {0} 的建立頁面', 'Open the creation page on {0}'],
  [
    '名称、有效期（{0} 天）和权限（Contents、Issues、Pull requests：只读）已经填好；有效期可以在那个页面上改，到期后这里会提示你换一个新的。请在“Repository access”里选“Only select repositories”，只勾要让 StarBench 用的仓库，再点“Generate token”，把生成的令牌复制下来。',
    '名稱、有效期限（{0} 天）和權限（Contents、Issues、Pull requests：唯讀）已經填好；有效期限可以在那個頁面上修改，到期後這裡會提示你換一個新的。請在「Repository access」中選「Only select repositories」，只勾選要讓 StarBench 使用的儲存庫，再按「Generate token」，然後複製產生的權杖。',
    'The name, the expiration ({0} days) and the permissions (Contents, Issues, Pull requests: read-only) are filled in already; you can change the expiration on that page, and StarBench tells you here to make a new token once it has expired. Under “Repository access” choose “Only select repositories” and tick only the repositories StarBench is to use, then select “Generate token” and copy the token.'
  ],
  ['第 2 步　把令牌粘贴到这里', '第 2 步　把權杖貼到這裡', 'Step 2: Paste the token here'],
  [
    '只收细粒度令牌（fine-grained token，以 github_pat_ 开头）。令牌只保存在这台电脑上，用系统凭据加密；只发给 {0}，页面上不再显示，也不会发给模型。换电脑或换 Windows 账户后需要重新连接。',
    '只接受細粒度權杖（fine-grained token，以 github_pat_ 開頭）。權杖只儲存在這台電腦上，並用系統認證資訊加密；只會傳給 {0}，頁面上不會再顯示，也不會傳給模型。更換電腦或 Windows 帳戶後，必須重新連接。',
    'Only a fine-grained token (it begins with github_pat_) is accepted. The token is saved on this computer only, encrypted with your system credentials; it is sent to {0} and nowhere else, it is not shown on this page again, and it is not sent to the model. Connect again if you change computers or Windows accounts.'
  ],
  ['{0} 连接器', '{0} 連接器', '{0} connector'],
  ['账号', '帳號', 'Account'],
  ['连接时 {0} 说的：这个令牌的主人。', '連接時 {0} 回報的：這個權杖的擁有者。', 'As {0} said when it was connected: the owner of this token.'],
  ['{0} 没有说这个令牌是谁的。', '{0} 沒有回報這個權杖屬於誰。', '{0} did not say whose token this is.'],
  [
    '模型能做什么，由令牌的权限决定。想让模型看到别的仓库，到 {0} 的令牌设置里改，不用重新连接。',
    '模型能做什麼，由權杖的權限決定。想讓模型看到其他儲存庫，請到 {0} 的權杖設定中修改，不必重新連接。',
    'What the model can do is decided by the token’s permissions. To let the model see other repositories, change the token in its settings on {0}; there is no need to connect again.'
  ],
  ['打开 {0} 的令牌设置', '開啟 {0} 的權杖設定', 'Open the token settings on {0}'],
  ['访问令牌', '存取權杖', 'Access token'],
  [
    '断开 {0}？这里保存的令牌会删掉，模型不再有它的工具。{0} 那边的令牌还在：请到 {0} 的令牌设置里撤销它。',
    '要中斷 {0} 嗎？這裡儲存的權杖會刪除，模型不再有它的工具。{0} 那邊的權杖還在：請到 {0} 的權杖設定中撤銷它。',
    'Disconnect {0}? The token saved here is deleted, and the model no longer has its tools. The token still exists on {0}: revoke it in the token settings on {0}.'
  ],
  ['断开', '中斷', 'Disconnect'],
  ['先不断开', '先不中斷', 'Keep connected'],
  ['请先粘贴令牌。', '請先貼上權杖。', 'Paste the token first.'],
  [
    '这是旧式令牌（ghp_ 开头）。它只要能读私人仓库，就能读写你所有的仓库，没法只给几个仓库，所以这里不收。请在 GitHub 创建细粒度令牌（github_pat_ 开头）。',
    '這是舊式權杖（ghp_ 開頭）。它只要能讀取私人儲存庫，就能讀寫你所有的儲存庫，無法只開放幾個儲存庫，所以這裡不接受。請在 GitHub 建立細粒度權杖（github_pat_ 開頭）。',
    'This is a classic token (it begins with ghp_). One that can read private repositories can read and write all your repositories and cannot be limited to a few, so it is not accepted here. Create a fine-grained token on GitHub (it begins with github_pat_).'
  ],
  [
    '这种令牌是给应用用的，不是个人访问令牌，这里不收。请在 GitHub 创建细粒度令牌（github_pat_ 开头）。',
    '這種權杖是給應用程式使用的，不是個人存取權杖，這裡不接受。請在 GitHub 建立細粒度權杖（github_pat_ 開頭）。',
    'This kind of token is for apps, not a personal access token, and is not accepted here. Create a fine-grained token on GitHub (it begins with github_pat_).'
  ],
  [
    '这不像 GitHub 的细粒度令牌：它以 github_pat_ 开头，只有字母、数字和下划线。请检查是不是复制完整了。',
    '這不像 GitHub 的細粒度權杖：它以 github_pat_ 開頭，只有字母、數字和底線。請檢查是否複製完整。',
    'This does not look like a GitHub fine-grained token: one begins with github_pat_ and has only letters, digits and underscores. Check that all of it was copied.'
  ],
  [
    '{0} 没有接受这个令牌（401）：它可能到期了，或者已经在 {0} 上被撤销。请更换令牌。',
    '{0} 沒有接受這個權杖（401）：它可能已經到期，或已在 {0} 上被撤銷。請更換權杖。',
    '{0} did not accept this token (401): it may have expired, or it was revoked on {0}. Replace the token.'
  ],
  ['没有发送：要去的地址不是这个连接器的地址。', '沒有傳送：要前往的位址不是這個連接器的位址。', 'Not sent: the address is not this connector’s address.'],
  [
    '{0} 拒绝了请求（403）：可能是令牌的权限不够，或者仓库所属的组织不允许这种令牌。',
    '{0} 拒絕了請求（403）：可能是權杖的權限不足，或儲存庫所屬的組織不允許這種權杖。',
    '{0} refused the request (403): the token’s permissions may not be enough, or the organization that owns the repository does not allow this kind of token.'
  ],
  ['{0} 返回了错误（HTTP {1}），没有连上。', '{0} 傳回了錯誤（HTTP {1}），沒有連上。', '{0} answered with an error (HTTP {1}); not connected.'],
  ['{0} 返回了错误（MCP {1}），没有连上。', '{0} 傳回了錯誤（MCP {1}），沒有連上。', '{0} answered with an error (MCP {1}); not connected.'],
  ['{0} 没有在规定的时间内回应。', '{0} 沒有在規定的時間內回應。', '{0} did not answer in time.'],
  ['和 {0} 的连接断开了。', '和 {0} 的連線中斷了。', 'The connection to {0} was closed.'],
  [
    '{0} 把请求转到了别的地址。为了不把令牌发到别处，没有跟过去。',
    '{0} 把請求轉到了其他位址。為了不把權杖傳到別處，沒有跟過去。',
    '{0} redirected the request to another address. It was not followed, so that the token goes nowhere else.'
  ],
  ['连不上 {0}。请检查网络后重试。', '連不上 {0}。請檢查網路後重試。', 'Could not reach {0}. Check the network and try again.'],
  ['连不上 {0}（{1}）。请检查网络后重试。', '連不上 {0}（{1}）。請檢查網路後重試。', 'Could not reach {0} ({1}). Check the network and try again.'],
  ['连接 {0} 时出错了。', '連接 {0} 時出錯了。', 'Something went wrong while connecting to {0}.'],
  ['还没有连上。', '還沒有連上。', 'Not connected yet.'],
  [
    '这里保存的令牌读不出来：它是在另一台电脑或另一个 Windows 账户上保存的，或者文件被改过。请更换令牌。',
    '這裡儲存的權杖讀不出來：它是在另一台電腦或另一個 Windows 帳戶上儲存的，或者檔案被改過。請更換權杖。',
    'The token saved here cannot be read: it was saved on another computer or by another Windows account, or the file was changed. Replace the token.'
  ],
  [
    '新的令牌没有连上，保存的还是原来的令牌，点“重试”可以用它再连。原因：{0}',
    '新的權杖沒有連上，儲存的仍是原來的權杖，按「重試」可以用它再連一次。原因：{0}',
    'The new token did not connect, and the token saved is still the earlier one; select Retry to connect with it again. Reason: {0}'
  ],
  ['这个连接器还没有连接。', '這個連接器還沒有連接。', 'This connector is not connected yet.'],
  [
    '连接已经关掉，但这里保存的令牌没能删掉，下次启动应用时还会连上。请再点一次“断开连接”。',
    '連接已經關閉，但這裡儲存的權杖沒能刪除，下次啟動應用程式時還會連上。請再按一次「中斷連接」。',
    'The connection is closed, but the token saved here could not be deleted, and the connector will connect again the next time the app starts. Select Disconnect once more.'
  ],
  [
    'MCP 页里有一个叫“{0}”的服务器，它的工具会和这个连接器的工具同名，所以连接器没有连接。请在 MCP 页给那个服务器改名或把它删掉，然后再连一次。',
    'MCP 頁中有一個叫「{0}」的伺服器，它的工具會和這個連接器的工具同名，所以連接器沒有連接。請在 MCP 頁為那個伺服器改名或把它刪除，然後再連一次。',
    'A server called “{0}” on the MCP tab would have tools of the same names as this connector’s, so the connector was not connected. Rename or remove that server on the MCP tab, then connect again.'
  ],
  [
    '{0}连接器的设置文件（connectors.json）写不进去（{1}）。',
    '{0}連接器的設定檔（connectors.json）寫不進去（{1}）。',
    '{0}The connectors settings file (connectors.json) could not be written ({1}).'
  ],
  [
    '工具的名称、说明和参数格式加起来，按字数估算。每发一条消息，这些都会一起发给模型：会占上下文，也会多花一点钱。用不到的连接器停用就能省下来。',
    '工具的名稱、說明和參數格式加起來，依字數估算。每傳一則訊息，這些都會一起傳給模型：會佔用上下文，也會多花一點錢。用不到的連接器停用就能省下來。',
    'Estimated from the length of the tools’ names, descriptions, and parameter formats. All of this is sent to the model with every message, so it takes up context and costs a little more. Turn off connectors you don’t need to save it.'
  ],
  ['连接器的设置文件（connectors.json）', '連接器的設定檔（connectors.json）', 'Connectors settings file (connectors.json)'],
  ['连接器还没有连接', '連接器還沒有連接', 'Connectors have not connected'],
  [
    '连接器的设置文件坏了，连接器已经断开，需要重新连接。另存的那份文件里可能还有加密保存的令牌。',
    '連接器的設定檔已損毀，連接器已經中斷，必須重新連接。另存的那份檔案中可能還有加密儲存的權杖。',
    'The connectors’ settings file was damaged, so the connectors are disconnected and have to be connected again. The copy that was kept of it may still hold a token, encrypted.'
  ]
] as const
