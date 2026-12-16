// Interface copy in Simplified Chinese, Traditional Chinese (Taiwan), and English.
// The connectors: their tab of the plugins page, and what the main process says of them.
export const connectors = [
  ['连接器', '連接器', 'Connectors'],
  [
    '连接器是预先配好的服务：连上以后，模型就多了一组可以用的工具。模型能做什么，由你给的令牌的权限决定。',
    '連接器是預先設定好的服務：連上以後，模型就多了一組可以使用的工具。模型能做什麼，由你提供的令牌的權限決定。',
    'Connectors are services set up in advance: once one is connected, the model has another set of tools to use. What the model can do is decided by the permissions of the token you give.'
  ],
  [
    '在“每次询问”和“工作区内修改”模式下，每次调用连接器的工具前都会先问你；在确认框里选了“本次会话不再询问”的那个工具，在那个对话里不再问，重启应用后恢复。在“完全权限”模式下直接执行，不再询问；在“仅可查看”模式下不执行。',
    '在「每次詢問」和「工作區內修改」模式下，每次呼叫連接器的工具前都會先問你；在確認對話方塊中選了「本次對話不再詢問」的那個工具，在那個對話裡不會再問，重新啟動應用程式後恢復。在「完全權限」模式下直接執行，不再詢問；在「僅可查看」模式下不執行。',
    'In Ask every time and Workspace write, StarBench asks you before each call of a connector’s tool; a tool for which you chose “Don’t ask again” in the approval dialog is not asked about again in that conversation until the app restarts. In Full access the tools run without asking; in View only they do not run.'
  ],
  [
    '模型读到的内容（包括私人仓库里的）会发给这个对话所用的模型服务；用本机或局域网里的模型时，会发到运行这个模型的机器：这台电脑，或者局域网里的另一台。',
    '模型讀到的內容（包括私人儲存庫中的）會傳給這個對話所使用的模型服務；使用本機或區域網路內的模型時，會傳到執行這個模型的電腦：這台電腦，或區域網路中的另一台。',
    'What the model reads, including the contents of private repositories, is sent to the model service that the conversation uses; with a model on this computer or the local network, it goes to the machine that runs the model: this computer, or another one on the local network.'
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
  ['更换令牌', '更換令牌', 'Replace token'],
  ['断开连接', '中斷連接', 'Disconnect'],
  ['管理 {0}', '管理 {0}', 'Manage {0}'],
  ['启用 {0} 连接器', '啟用 {0} 連接器', 'Turn the {0} connector on'],
  [
    '没有你要的服务？在“MCP”页可以自己添加任何 MCP 服务器。',
    '沒有你要的服務？在「MCP」頁可以自行新增任何 MCP 伺服器。',
    'Is the service you want not here? You can add any MCP server yourself on the MCP tab.'
  ],
  ['连接 {0}', '連接 {0}', 'Connect {0}'],
  ['更换 {0} 的令牌', '更換 {0} 的令牌', 'Replace the {0} token'],
  [
    '用这个令牌，模型只能读：能看仓库里的文件、Issue 和 Pull Request，不能改。真正起限制作用的是令牌本身：创建页面里预填的权限全部是只读。要让模型写，连上以后在这个连接器的管理里另外开启写入，那要用另一个令牌。',
    '用這個令牌，模型只能讀取：能查看儲存庫中的檔案、Issue 和 Pull Request，不能修改。真正發揮限制作用的是令牌本身：建立頁面中預先填好的權限全部是唯讀。要讓模型寫入，連上以後在這個連接器的管理中另外開啟寫入，那要用另一個令牌。',
    'With this token the model can only read: it can look at the files, issues and pull requests of a repository and cannot change them. What really sets the limit is the token itself: every permission filled in on the creation page is read-only. To let the model write, turn on writing separately in this connector’s settings once it is connected; that takes a second token.'
  ],
  ['第 1 步　在 {0} 创建访问令牌', '第 1 步　在 {0} 建立存取令牌', 'Step 1: Create an access token on {0}'],
  ['打开 {0} 的创建页面', '開啟 {0} 的建立頁面', 'Open the creation page on {0}'],
  [
    '名称、有效期（{0} 天）和权限（Contents、Issues、Pull requests：只读）已经填好；有效期可以在那个页面上改，到期后这里会提示你换一个新的。请在“Repository access”里选“Only select repositories”，只勾要让 StarBench 用的仓库，再点“Generate token”，把生成的令牌复制下来。',
    '名稱、有效期限（{0} 天）和權限（Contents、Issues、Pull requests：唯讀）已經填好；有效期限可以在那個頁面上修改，到期後這裡會提示你換一個新的。請在「Repository access」中選「Only select repositories」，只勾選要讓 StarBench 使用的儲存庫，再按「Generate token」，然後複製產生的令牌。',
    'The name, the expiration ({0} days) and the permissions (Contents, Issues, Pull requests: read-only) are filled in already; you can change the expiration on that page, and StarBench tells you here to make a new token once it has expired. Under “Repository access” choose “Only select repositories” and tick only the repositories StarBench is to use, then select “Generate token” and copy the token.'
  ],
  ['第 2 步　把令牌粘贴到这里', '第 2 步　把令牌貼到這裡', 'Step 2: Paste the token here'],
  [
    '只收细粒度令牌（fine-grained token，以 github_pat_ 开头）。令牌只保存在这台电脑上，用系统凭据加密；只发给 {0}，页面上不再显示，也不会发给模型。换电脑或换 Windows 账户后需要重新连接。',
    '只接受細粒度令牌（fine-grained token，以 github_pat_ 開頭）。令牌只儲存在這台電腦上，並用系統認證資訊加密；只會傳給 {0}，頁面上不會再顯示，也不會傳給模型。更換電腦或 Windows 帳戶後，必須重新連接。',
    'Only a fine-grained token (it begins with github_pat_) is accepted. The token is saved on this computer only, encrypted with your system credentials; it is sent to {0} and nowhere else, it is not shown on this page again, and it is not sent to the model. Connect again if you change computers or Windows accounts.'
  ],
  ['{0} 连接器', '{0} 連接器', '{0} connector'],
  ['账号', '帳號', 'Account'],
  ['连接时 {0} 说的：这个令牌的主人。', '連接時 {0} 回報的：這個令牌的擁有者。', 'As {0} said when it was connected: the owner of this token.'],
  ['{0} 没有说这个令牌是谁的。', '{0} 沒有回報這個令牌屬於誰。', '{0} did not say whose token this is.'],
  [
    '模型能做什么，由令牌的权限决定。想让模型看到别的仓库，到 {0} 的令牌设置里改，不用重新连接。',
    '模型能做什麼，由令牌的權限決定。想讓模型看到其他儲存庫，請到 {0} 的令牌設定中修改，不必重新連接。',
    'What the model can do is decided by the token’s permissions. To let the model see other repositories, change the token in its settings on {0}; there is no need to connect again.'
  ],
  ['打开 {0} 的令牌设置', '開啟 {0} 的令牌設定', 'Open the token settings on {0}'],
  ['访问令牌', '存取令牌', 'Access token'],
  [
    '断开 {0}？这里保存的令牌会删掉，模型不再有它的工具。{0} 那边的令牌还在：请到 {0} 的令牌设置里撤销它。',
    '要中斷 {0} 嗎？這裡儲存的令牌會刪除，模型不再有它的工具。{0} 那邊的令牌還在：請到 {0} 的令牌設定中撤銷它。',
    'Disconnect {0}? The token saved here is deleted, and the model no longer has its tools. The token still exists on {0}: revoke it in the token settings on {0}.'
  ],
  ['断开', '中斷', 'Disconnect'],
  ['先不断开', '先不中斷', 'Keep connected'],
  ['请先粘贴令牌。', '請先貼上令牌。', 'Paste the token first.'],
  [
    '这是旧式令牌（ghp_ 开头）。它只要能读私人仓库，就能读写你所有的仓库，没法只给几个仓库，所以这里不收。请在 GitHub 创建细粒度令牌（github_pat_ 开头）。',
    '這是舊式令牌（ghp_ 開頭）。它只要能讀取私人儲存庫，就能讀寫你所有的儲存庫，無法只開放幾個儲存庫，所以這裡不接受。請在 GitHub 建立細粒度令牌（github_pat_ 開頭）。',
    'This is a classic token (it begins with ghp_). One that can read private repositories can read and write all your repositories and cannot be limited to a few, so it is not accepted here. Create a fine-grained token on GitHub (it begins with github_pat_).'
  ],
  [
    '这种令牌是给应用用的，不是个人访问令牌，这里不收。请在 GitHub 创建细粒度令牌（github_pat_ 开头）。',
    '這種令牌是給應用程式使用的，不是個人存取令牌，這裡不接受。請在 GitHub 建立細粒度令牌（github_pat_ 開頭）。',
    'This kind of token is for apps, not a personal access token, and is not accepted here. Create a fine-grained token on GitHub (it begins with github_pat_).'
  ],
  [
    '这不像 GitHub 的细粒度令牌：它以 github_pat_ 开头，只有字母、数字和下划线。请检查是不是复制完整了。',
    '這不像 GitHub 的細粒度令牌：它以 github_pat_ 開頭，只有字母、數字和底線。請檢查是否複製完整。',
    'This does not look like a GitHub fine-grained token: one begins with github_pat_ and has only letters, digits and underscores. Check that all of it was copied.'
  ],
  [
    '{0} 没有接受这个令牌（401）：它可能到期了，或者已经在 {0} 上被撤销。请更换令牌。',
    '{0} 沒有接受這個令牌（401）：它可能已經到期，或已在 {0} 上被撤銷。請更換令牌。',
    '{0} did not accept this token (401): it may have expired, or it was revoked on {0}. Replace the token.'
  ],
  ['没有发送：要去的地址不是这个连接器的地址。', '沒有傳送：要前往的位址不是這個連接器的位址。', 'Not sent: the address is not this connector’s address.'],
  [
    '{0} 拒绝了请求（403）：可能是令牌的权限不够，或者仓库所属的组织不允许这种令牌。',
    '{0} 拒絕了請求（403）：可能是令牌的權限不足，或儲存庫所屬的組織不允許這種令牌。',
    '{0} refused the request (403): the token’s permissions may not be enough, or the organization that owns the repository does not allow this kind of token.'
  ],
  ['{0} 返回了错误（HTTP {1}），没有连上。', '{0} 傳回了錯誤（HTTP {1}），沒有連上。', '{0} answered with an error (HTTP {1}); not connected.'],
  ['{0} 返回了错误（MCP {1}），没有连上。', '{0} 傳回了錯誤（MCP {1}），沒有連上。', '{0} answered with an error (MCP {1}); not connected.'],
  ['{0} 没有在规定的时间内回应。', '{0} 沒有在規定的時間內回應。', '{0} did not answer in time.'],
  ['和 {0} 的连接断开了。', '和 {0} 的連線中斷了。', 'The connection to {0} was closed.'],
  [
    '{0} 把请求转到了别的地址。为了不把令牌发到别处，没有跟过去。',
    '{0} 把請求轉到了其他位址。為了不把令牌傳到別處，沒有跟過去。',
    '{0} redirected the request to another address. It was not followed, so that the token goes nowhere else.'
  ],
  ['连不上 {0}。请检查网络后重试。', '連不上 {0}。請檢查網路後重試。', 'Could not reach {0}. Check the network and try again.'],
  ['连不上 {0}（{1}）。请检查网络后重试。', '連不上 {0}（{1}）。請檢查網路後重試。', 'Could not reach {0} ({1}). Check the network and try again.'],
  ['连接 {0} 时出错了。', '連接 {0} 時出錯了。', 'Something went wrong while connecting to {0}.'],
  ['还没有连上。', '還沒有連上。', 'Not connected yet.'],
  [
    '这里保存的令牌读不出来：它是在另一台电脑或另一个 Windows 账户上保存的，或者文件被改过。请更换令牌。',
    '這裡儲存的令牌讀不出來：它是在另一台電腦或另一個 Windows 帳戶上儲存的，或者檔案被改過。請更換令牌。',
    'The token saved here cannot be read: it was saved on another computer or by another Windows account, or the file was changed. Replace the token.'
  ],
  [
    '新的令牌没有连上，保存的还是原来的令牌，点“重试”可以用它再连。原因：{0}',
    '新的令牌沒有連上，儲存的仍是原來的令牌，按「重試」可以用它再連一次。原因：{0}',
    'The new token did not connect, and the token saved is still the earlier one; select Retry to connect with it again. Reason: {0}'
  ],
  ['这个连接器还没有连接。', '這個連接器還沒有連接。', 'This connector is not connected yet.'],
  [
    '连接已经关掉，但这里保存的令牌没能删掉，下次启动应用时还会连上。请再点一次“断开连接”。',
    '連接已經關閉，但這裡儲存的令牌沒能刪除，下次啟動應用程式時還會連上。請再按一次「中斷連接」。',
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
    '連接器的設定檔已損毀，連接器已經中斷，必須重新連接。另存的那份檔案中可能還有加密儲存的令牌。',
    'The connectors’ settings file was damaged, so the connectors are disconnected and have to be connected again. The copy that was kept of it may still hold a token, encrypted.'
  ],
  // Writing through a connector: what the main process says of it, its part of the connectors tab, the question before it is
  // switched on, and the card that asks about each write.
  [
    '{0} 没有提供这些写入工具，或者它们和这一版认识的不一样，所以用不了：{1}',
    '{0} 沒有提供這些寫入工具，或者它們和這一版認得的不一樣，所以無法使用：{1}',
    '{0} does not offer these write tools, or offers them in a form this version does not know, so they cannot be used: {1}'
  ],
  [
    '“{0}”这个名字留给了 GitHub 连接器的写入工具，所以这个服务器没有连接。请给它改个名字。',
    '「{0}」這個名稱保留給 GitHub 連接器的寫入工具，所以這個伺服器沒有連線。請替它改個名稱。',
    'The name “{0}” is reserved for the write tools of the GitHub connector, so this server was not connected. Give it another name.'
  ],
  [
    '写入已经关掉，但这里保存的写入令牌没能删掉，下次启动应用时还会连上。请再点一次“关闭写入”。',
    '寫入已經關閉，但這裡儲存的寫入令牌沒能刪除，下次啟動應用程式時還會連上。請再按一次「關閉寫入」。',
    'Writing is turned off, but the write token saved here could not be deleted, so it will connect again the next time the app starts. Click “Turn off writing” once more.'
  ],
  [
    '新的写入令牌没有连上，保存的还是原来的写入令牌，点“重试”可以用它再连。原因：{0}',
    '新的寫入令牌沒有連上，儲存的仍是原來的寫入令牌，按「重試」可以用它再連一次。原因：{0}',
    'The new write token did not connect, so the previous write token is still the one saved; click “Retry” to connect with it again. Reason: {0}'
  ],
  ['没能确认这个写入令牌属于哪个账号，所以没有用它连接。', '無法確認這個寫入令牌屬於哪個帳號，所以沒有用它連線。', 'It could not be confirmed which account this write token belongs to, so it was not used to connect.'],
  ['请先连接这个连接器，再开启写入。', '請先連接這個連接器，再開啟寫入。', 'Connect this connector first, then turn on writing.'],
  ['读取的连接断开了，写入的连接也一起关掉了。', '讀取的連線中斷了，寫入的連線也一併關閉了。', 'The read connection ended, so the write connection was closed with it.'],
  ['读取的连接没有连上。请先让它连上，再开启写入。', '讀取的連線沒有連上。請先讓它連上，再開啟寫入。', 'The read connection is not connected. Get it connected first, then turn on writing.'],
  ['读取的连接没有连上，所以写入的连接也没有连。', '讀取的連線沒有連上，所以寫入的連線也沒有連。', 'The read connection is not connected, so the write connection was not connected either.'],
  ['这个令牌和读取用的令牌不是同一个账号，所以没有用它连接。', '這個令牌和讀取用的令牌不是同一個帳號，所以沒有用它連線。', 'This token and the token used for reading do not belong to the same account, so it was not used to connect.'],
  [
    '读取令牌属于哪个账号现在查不到，所以没有用这个写入令牌连接。请稍后再试。',
    '讀取令牌屬於哪個帳號現在查不到，所以沒有用這個寫入令牌連線。請稍後再試。',
    'StarBench could not find out which account the token used for reading belongs to, so this write token was not used to connect. Try again later.'
  ],
  ['这个令牌已经用在写入上了。读取要用另一个只能读的令牌。', '這個令牌已經用在寫入上了。讀取要用另一個只能讀取的令牌。', 'This token is already used for writing. Reading needs a different token, one that can only read.'],
  [
    '这个令牌已经用在读取上了。写入要用另一个令牌，请在 GitHub 上另外创建一个。',
    '這個令牌已經用在讀取上了。寫入要用另一個令牌，請在 GitHub 上另外建立一個。',
    'This token is already used for reading. Writing needs a different token; create another one on GitHub.'
  ],
  ['这个连接器现在是关着的。请先把它打开，再开启写入。', '這個連接器現在是關閉的。請先把它開啟，再開啟寫入。', 'This connector is switched off. Switch it on first, then turn on writing.'],
  [
    '这里保存的写入令牌读不出来：它是在另一台电脑或另一个 Windows 账户上保存的，或者文件被改过。请更换写入令牌。',
    '這裡儲存的寫入令牌讀不出來：它是在另一台電腦或另一個 Windows 帳戶上儲存的，或者檔案被改過。請更換寫入令牌。',
    'The write token saved here cannot be read: it was saved on another computer or by another Windows account, or the file was changed. Replace the write token.'
  ],
  [
    '写入 GitHub 的工具不一样：每次调用前都会先问你，在“完全权限”模式下也问，也没有“本次会话不再询问”。',
    '寫入 GitHub 的工具不一樣：每次呼叫前都會先問你，在「完全權限」模式下也會問，也沒有「本次對話不再詢問」。',
    'The tools that write to GitHub are different: StarBench asks you before every call, in Full access too, and there is no “Don’t ask again” for them.'
  ],
  ['可读写', '可讀寫', 'Read and write'],
  ['写入没有连上：{0}', '寫入沒有連上：{0}', 'Writing is not connected: {0}'],
  ['更换 {0} 的写入令牌', '更換 {0} 的寫入令牌', 'Replace the write token for {0}'],
  ['开启 {0} 写入', '開啟 {0} 寫入', 'Turn on writing to {0}'],
  ['第 1 步　在 {0} 创建写入用的令牌', '第 1 步　在 {0} 建立寫入用的令牌', 'Step 1: Create a token for writing on {0}'],
  [
    '名称、有效期（{0} 天）和权限（Contents、Issues、Pull requests：读写）已经填好；有效期可以在那个页面上改。请在“Repository access”里选“Only select repositories”，只勾要让模型写的仓库，再点“Generate token”，把生成的令牌复制下来。',
    '名稱、有效期限（{0} 天）和權限（Contents、Issues、Pull requests：讀寫）已經填好；有效期限可以在那個頁面上修改。請在「Repository access」中選「Only select repositories」，只勾選要讓模型寫入的儲存庫，再按「Generate token」，把產生的令牌複製下來。',
    'The name, the expiry ({0} days) and the permissions (Contents, Issues, Pull requests: read and write) are filled in; you can change the expiry on that page. Under “Repository access”, choose “Only select repositories” and tick only the repositories the model should write to, then click “Generate token” and copy the token it shows.'
  ],
  [
    'StarBench 看不出这个令牌勾的是全部仓库还是几个仓库，请在那个页面上自己看清楚。',
    'StarBench 看不出這個令牌勾選的是全部儲存庫還是幾個儲存庫，請在那個頁面上自己確認清楚。',
    'StarBench cannot tell whether this token covers all your repositories or only a few; check that yourself on that page.'
  ],
  ['第 2 步　把写入令牌粘贴到这里', '第 2 步　把寫入令牌貼到這裡', 'Step 2: Paste the write token here'],
  [
    '这是另一个令牌，不是读取用的那个，并且要和它属于同一个账号。只收细粒度令牌（以 github_pat_ 开头）。令牌只保存在这台电脑上，用系统凭据加密；只发给 {0}，页面上不再显示，也不会发给模型。',
    '這是另一個令牌，不是讀取用的那個，而且要和它屬於同一個帳號。只接受細粒度令牌（以 github_pat_ 開頭）。令牌只儲存在這台電腦上，並用系統認證資訊加密；只會傳給 {0}，頁面上不會再顯示，也不會傳給模型。',
    'This is a second token, not the one used for reading, and it has to belong to the same account. Only a fine-grained token (it begins with github_pat_) is accepted. The token is saved on this computer only, encrypted with your system credentials; it is sent to {0} and nowhere else, it is not shown on this page again, and it is not sent to the model.'
  ],
  ['开启写入', '開啟寫入', 'Turn on writing'],
  ['开启写入…', '開啟寫入…', 'Turn on writing…'],
  ['关闭写入', '關閉寫入', 'Turn off writing'],
  ['写入权限', '寫入權限', 'Writing'],
  [
    '没有开启：模型只能读。开启后，模型可以新建和修改 Issue、发表评论、在 starbench/ 开头的分支上新建、修改和删除文件、新建 Pull Request，每一次都会先问你。合并 Pull Request 要另外允许。',
    '沒有開啟：模型只能讀取。開啟後，模型可以建立和修改 Issue、發表留言、在 starbench/ 開頭的分支上建立、修改和刪除檔案、建立 Pull Request，每一次都會先問你。合併 Pull Request 要另外允許。',
    'Off: the model can only read. Once it is on, the model can create and edit issues, post comments, create, change and delete files on branches whose names begin with starbench/, and open pull requests; you are asked every time. Merging pull requests has to be allowed separately.'
  ],
  ['已开启。读取连上以后，写入才会连接。', '已開啟。讀取連上以後，寫入才會連線。', 'On. Writing connects once reading is connected.'],
  ['已开启', '已開啟', 'On'],
  ['每一次写入都会先问你，在“完全权限”模式下也问。', '每一次寫入都會先問你，在「完全權限」模式下也會問。', 'You are asked before every write, in Full access too.'],
  ['更换写入令牌', '更換寫入令牌', 'Replace write token'],
  [
    '关闭写入？这里保存的写入令牌会删掉，模型不再能写入。{0} 那边的令牌还在：请到 {0} 的令牌设置里撤销它。',
    '要關閉寫入嗎？這裡儲存的寫入令牌會刪除，模型不再能寫入。{0} 那邊的令牌還在：請到 {0} 的令牌設定中撤銷它。',
    'Turn off writing? The write token saved here is deleted, and the model can no longer write. The token still exists on {0}: revoke it in the token settings on {0}.'
  ],
  ['先不关闭', '先不關閉', 'Keep it on'],
  [
    '断开 {0}？这里保存的两个令牌（读取的和写入的）都会删掉，模型不再有它的工具。{0} 那边的令牌还在：请到 {0} 的令牌设置里把两个都撤销。',
    '要中斷 {0} 嗎？這裡儲存的兩個令牌（讀取的和寫入的）都會刪除，模型不再有它的工具。{0} 那邊的令牌還在：請到 {0} 的令牌設定中把兩個都撤銷。',
    'Disconnect {0}? Both tokens saved here, the one for reading and the one for writing, are deleted, and the model no longer has its tools. The tokens still exist on {0}: revoke both in the token settings on {0}.'
  ],
  ['要开启 {0} 写入吗？', '要開啟 {0} 寫入嗎？', 'Turn on writing to {0}?'],
  ['开启后，模型可以在写入令牌勾选的仓库里做这些事：', '開啟後，模型可以在寫入令牌勾選的儲存庫中做這些事：', 'Once it is on, the model can do the following in the repositories the write token covers:'],
  ['Issue 和评论', 'Issue 和留言', 'Issues and comments'],
  ['新建和修改 Issue，在 Issue 和 Pull Request 下发表评论', '建立和修改 Issue，在 Issue 和 Pull Request 下發表留言', 'Create and edit issues, and post comments on issues and pull requests'],
  ['分支和文件', '分支和檔案', 'Branches and files'],
  [
    '新建分支，新建、修改和删除文件，推送提交。只能在名字以 starbench/ 开头的分支上做，改不到默认分支和别的分支；.github 文件夹和常见的自动流程配置文件不会写，也不会删',
    '建立分支，建立、修改和刪除檔案，推送提交。只能在名稱以 starbench/ 開頭的分支上做，改不到預設分支和其他分支；.github 資料夾和常見的自動化流程設定檔不會寫入，也不會刪除',
    'Create branches, create, change and delete files, and push commits. Only on branches whose names begin with starbench/, never on the default branch or any other; the .github folder and the usual configuration files of automation are never written or deleted'
  ],
  [
    '从已有的分支新建 Pull Request。合并不包括在内：要另外允许，默认不允许',
    '從已有的分支建立 Pull Request。合併不包括在內：要另外允許，預設不允許',
    'Open pull requests from existing branches. Merging is not included: it has to be allowed separately, and is not allowed until then'
  ],
  [
    '每一次写入都会先问你，在“完全权限”模式下也问，也没有“本次会话不再询问”。请看清确认框里的仓库和内容再点允许。',
    '每一次寫入都會先問你，在「完全權限」模式下也會問，也沒有「本次對話不再詢問」。請看清楚確認對話方塊中的儲存庫和內容再按允許。',
    'You are asked before every write, in Full access too, and there is no “Don’t ask again”. Read the repository and the content in the approval dialog before you click Allow.'
  ],
  [
    '仓库、Issue 和 Pull Request 里别人写的文字，可能让模型去写你没让它写的东西。还有一种情况拦不住：如果仓库的自动流程（比如 GitHub Actions）在任何分支有推送时或者有 Pull Request 时都会运行，模型推上去的代码就会被它运行，流程能用到的 secrets 也可能被带走。',
    '儲存庫、Issue 和 Pull Request 中別人寫的文字，可能讓模型去寫你沒要它寫的東西。還有一種情況攔不住：如果儲存庫的自動化流程（例如 GitHub Actions）在任何分支有推送時或有 Pull Request 時都會執行，模型推送上去的程式碼就會被它執行，流程能用到的 secrets 也可能被帶走。',
    'Text that other people wrote in repositories, issues and pull requests may lead the model to write things you did not ask for. And one case cannot be prevented: if a repository’s automation (GitHub Actions, for example) runs on pushes to any branch or on pull requests, it runs the code the model pushed, and the secrets that automation can use may be taken out with it.'
  ],
  [
    '只勾要让模型写的仓库，并且只在你清楚自动流程怎么设置的仓库上开启。随时可以在这里关闭写入。',
    '只勾選要讓模型寫入的儲存庫，並且只在你清楚自動化流程如何設定的儲存庫上開啟。隨時可以在這裡關閉寫入。',
    'Tick only the repositories the model should write to, and turn this on only for repositories whose automation you know. You can turn off writing here at any time.'
  ],
  ['继续', '繼續', 'Continue'],
  ['允许写入 {0}？', '允許寫入 {0}？', 'Allow writing to {0}?'],
  ['这一轮第 {0} 次写入请求', '這一輪第 {0} 次寫入請求', 'Write request {0} of this turn'],
  ['这次调用的格式和预期的不一样，请看下面的完整参数再决定。', '這次呼叫的格式和預期的不一樣，請看下方的完整參數再決定。', 'This call is not in the expected form; read the complete arguments below before you decide.'],
  [
    '写进去以后，能看这个仓库的人都看得到；评论、指派、请人评审和 @ 可能会给别人发通知，发出去收不回。',
    '寫進去以後，能看這個儲存庫的人都看得到；留言、指派、請人審查和 @ 可能會傳通知給別人，送出後收不回來。',
    'Once written, it is visible to everyone who can see this repository; comments, assignments, review requests and @mentions may send notifications to other people, and those cannot be taken back.'
  ],
  [
    '新建分支和推送都可能触发这个仓库的自动流程，流程能用到仓库的 secrets。',
    '建立分支和推送都可能觸發這個儲存庫的自動化流程，流程能用到儲存庫的 secrets。',
    'Creating a branch and pushing can both start this repository’s automation, which can use the repository’s secrets.'
  ],
  [
    '新的 Issue、评论和 Pull Request 可能让这个仓库自己设的自动流程动起来，比如按评论里的命令办事的机器人。',
    '新的 Issue、留言和 Pull Request 可能讓這個儲存庫自己設定的自動化流程動起來，例如依留言中的指令辦事的機器人。',
    'New issues, comments and pull requests can set this repository’s own automation going, such as a bot that acts on commands in comments.'
  ],
  [
    '开了 Pull Request 以后，仓库的自动流程可能会运行这个分支上的代码。',
    '開了 Pull Request 以後，儲存庫的自動化流程可能會執行這個分支上的程式碼。',
    'Once the pull request is open, the repository’s automation may run the code on this branch.'
  ],
  ['仓库', '儲存庫', 'Repository'],
  ['操作', '操作', 'Action'],
  ['标题', '標題', 'Title'],
  ['正文', '內文', 'Body'],
  ['标签', '標籤', 'Labels'],
  ['指派', '指派', 'Assignees'],
  ['里程碑', '里程碑', 'Milestone'],
  ['分支', '分支', 'Branch'],
  ['提交说明', '提交說明', 'Commit message'],
  ['可能会通知到', '可能會通知到', 'May notify'],
  ['新建 Issue', '建立 Issue', 'Create an issue'],
  ['修改 Issue 或 Pull Request #{0}：{1}', '修改 Issue 或 Pull Request #{0}：{1}', 'Edit issue or pull request #{0}: {1}'],
  ['在 Issue 或 Pull Request #{0} 下发表评论', '在 Issue 或 Pull Request #{0} 下發表留言', 'Comment on issue or pull request #{0}'],
  ['新建 Pull Request（草稿）', '建立 Pull Request（草稿）', 'Open a draft pull request'],
  ['新建 Pull Request', '建立 Pull Request', 'Open a pull request'],
  ['新建分支', '建立分支', 'Create a branch'],
  ['修改 1 个文件，作为 1 个提交', '修改 1 個檔案，作為 1 個提交', 'Change 1 file, as 1 commit'],
  ['新建或替换 1 个文件，作为 1 个提交', '建立或取代 1 個檔案，作為 1 個提交', 'Create or replace 1 file, as 1 commit'],
  ['之前有一次同样的写入结果不明，可能已经做了。请先核对。', '之前有一次同樣的寫入結果不明，可能已經做了。請先核對。', 'An earlier identical write has an unknown result: it may already have been done. Check before you allow this one.'],
  ['推送 1 个提交，{0} 个文件', '推送 1 個提交，{0} 個檔案', 'Push 1 commit; files in it: {0}'],
  ['，从这个分支分出：', '，從這個分支分出：', ', created from: '],
  ['，从默认分支分出', '，從預設分支分出', ', created from the default branch'],
  ['（{0} 个字符）', '（{0} 個字元）', ' ({0} characters)'],
  ['全部去掉', '全部移除', 'Remove all'],
  ['去掉现在的类型', '移除現在的類型', 'Remove the current type'],
  ['删除这个路径，作为 1 个提交', '刪除這個路徑，作為 1 個提交', 'Delete this path, as 1 commit'],
  ['路径', '路徑', 'Path'],
  [
    '这里看不出它是文件还是文件夹；是文件夹的话，里面的东西可能一起删掉。',
    '這裡看不出它是檔案還是資料夾；如果是資料夾，裡面的東西可能會一起刪掉。',
    'It cannot be told here whether this is a file or a folder; if it is a folder, what is in it may be deleted with it.'
  ],
  ['请先开启写入，再允许合并。', '請先開啟寫入，再允許合併。', 'Turn on writing first, then allow merging.'],
  [
    '已经不再允许合并，但这一项没能保存，下次启动应用时还会是允许的。请再点一次“不再允许合并”。',
    '已經不再允許合併，但這一項沒能儲存，下次啟動應用程式時仍會是允許的。請再按一次「不再允許合併」。',
    'Merging is no longer allowed, but that could not be saved, so it will be allowed again the next time the app starts. Click “Stop allowing merges” once more.'
  ],
  ['没有允许合并：Pull Request 由你自己在 GitHub 上合并。', '沒有允許合併：Pull Request 由你自己在 GitHub 上合併。', 'Merging is not allowed: you merge pull requests yourself on GitHub.'],
  [
    '这里说的写入、合并和询问，只管连接器自己的工具。模型运行的命令用的是这台电脑上已经登录的账号（比如 gh、git），也可能写入 GitHub、合并 Pull Request；这些命令照这个对话的权限模式处理，在“完全权限”模式下不先问你。',
    '這裡說的寫入、合併和詢問，只管連接器自己的工具。模型執行的指令用的是這台電腦上已經登入的帳號（例如 gh、git），也可能寫入 GitHub、合併 Pull Request；這些指令照這個對話的權限模式處理，在「完全權限」模式下不會先問你。',
    'What is said here about writing, merging and asking covers only the connector’s own tools. Commands the model runs use the accounts signed in on this computer (gh or git, for example) and may also write to GitHub or merge pull requests; they go by the permission mode of the conversation, and in Full access you are not asked first.'
  ],
  ['允许合并…', '允許合併…', 'Allow merging…'],
  ['已允许合并', '已允許合併', 'Merging allowed'],
  [
    '每一次合并都会先问你，并且只合并这个账号从 starbench/ 分支开的 Pull Request。',
    '每一次合併都會先問你，而且只合併這個帳號從 starbench/ 分支開的 Pull Request。',
    'You are asked before every merge, and only pull requests that this account opened from a starbench/ branch are merged.'
  ],
  ['不再允许合并', '不再允許合併', 'Stop allowing merges'],
  ['要允许模型合并 Pull Request 吗？', '要允許模型合併 Pull Request 嗎？', 'Allow the model to merge pull requests?'],
  [
    '允许后，模型可以请求把 Pull Request 合并进它的目标分支，包括默认分支。每一次都会先问你，在“完全权限”模式下也问，也没有“本次会话不再询问”。',
    '允許後，模型可以要求把 Pull Request 合併進它的目標分支，包括預設分支。每一次都會先問你，在「完全權限」模式下也會問，也沒有「本次對話不再詢問」。',
    'Once allowed, the model can ask to merge a pull request into its target branch, the default branch included. You are asked every time, in Full access too, and there is no “Don’t ask again”.'
  ],
  [
    '只合并这样的 Pull Request：开着，不是草稿；是这个账号开的；从同一个仓库里名字以 starbench/ 开头的分支开的；GitHub 说可以直接合并（没有冲突，也没有被仓库的规则挡住）。',
    '只合併這樣的 Pull Request：開啟中，不是草稿；是這個帳號開的；從同一個儲存庫中名稱以 starbench/ 開頭的分支開的；GitHub 表示可以直接合併（沒有衝突，也沒有被儲存庫的規則擋住）。',
    'Only a pull request like this is merged: open and not a draft; opened by this account; from a branch whose name begins with starbench/, in the same repository; and one that GitHub says can be merged as it is (no conflicts, and not held back by the repository’s rules).'
  ],
  [
    '问你之前，StarBench 会自己向 GitHub 查一遍这个 Pull Request；查不到，或者不符合这些条件，就不问你，也不合并。',
    '問你之前，StarBench 會自己向 GitHub 查一遍這個 Pull Request；查不到，或者不符合這些條件，就不會問你，也不會合併。',
    'Before asking you, StarBench reads the pull request from GitHub itself; if it cannot, or the pull request does not meet these conditions, you are not asked and nothing is merged.'
  ],
  [
    '合并以后，Pull Request 的改动就进了目标分支；目标分支上要是有自动流程（比如发布、部署），就会运行，能用到仓库的 secrets。',
    '合併以後，Pull Request 的變更就進了目標分支；目標分支上要是有自動化流程（例如發布、部署），就會執行，能用到儲存庫的 secrets。',
    'Once a pull request is merged, its changes are in the target branch; any automation on that branch (a release or a deployment, for example) runs, and it can use the repository’s secrets.'
  ],
  [
    '这里看不到改了什么：请先在 GitHub 上看过 Pull Request 的改动，再点允许。',
    '這裡看不到改了什麼：請先在 GitHub 上看過 Pull Request 的變更，再按允許。',
    'What changed cannot be seen here: read the pull request’s changes on GitHub before you click Allow.'
  ],
  [
    '分支上的提交不一定都是在这里确认过的：别人、你自己、仓库的自动流程都可以往它上面推送，也可以改到 .github 这类 StarBench 自己不写的文件。',
    '分支上的提交不一定都是在這裡確認過的：別人、你自己、儲存庫的自動化流程都可以往它上面推送，也可以改到 .github 這類 StarBench 自己不寫的檔案。',
    'Some commits on the branch may not have been confirmed here: other people, you yourself and the repository’s automation can all push to it, and they can change files such as those under .github, which StarBench itself never writes.'
  ],
  ['合并撤不回，之后只能再提交一次把它改回去。', '合併無法撤回，之後只能再提交一次把它改回去。', 'A merge cannot be taken back; afterwards it can only be reverted with another commit.'],
  [
    '这一项对写入令牌能用到的所有仓库都有效：只在这些仓库目标分支上的自动流程会做什么你都清楚时才允许。随时可以在这里取消。',
    '這一項對寫入令牌能用到的所有儲存庫都有效：只在這些儲存庫目標分支上的自動化流程會做什麼你都清楚時才允許。隨時可以在這裡取消。',
    'This applies to every repository the write token can reach: allow it only if you know what the automation on the target branches of all of them does. You can take it back here at any time.'
  ],
  ['允许合并', '允許合併', 'Allow merging'],
  ['合并 Pull Request #{0}', '合併 Pull Request #{0}', 'Merge pull request #{0}'],
  ['最新提交', '最新提交', 'Latest commit'],
  ['提交 {0} 个', '提交 {0} 個', 'commits: {0}'],
  ['文件 {0} 个', '檔案 {0} 個', 'files: {0}'],
  ['发起人', '發起人', 'Opened by'],
  ['方式', '方式', 'Method'],
  ['合并提交（调用里没有指定，GitHub 默认用这种）', '合併提交（呼叫中沒有指定，GitHub 預設用這種）', 'Merge commit (the call names no method; this is GitHub’s default)'],
  ['合并提交', '合併提交', 'Merge commit'],
  ['压缩成一个提交', '壓縮成一個提交', 'Squash into one commit'],
  ['变基：把提交逐个接到目标分支上', '重定基底：把提交逐個接到目標分支上', 'Rebase: the commits are replayed onto the target branch'],
  ['GitHub 的判断', 'GitHub 的判斷', 'GitHub says'],
  ['可以直接合并', '可以直接合併', 'It can be merged as it is'],
  ['可以合并，但有不是必需的检查没通过', '可以合併，但有不是必需的檢查沒通過', 'It can be merged, but checks that are not required have not passed'],
  ['可以合并，仓库另外设了接收前的钩子', '可以合併，儲存庫另外設了接收前的掛鉤', 'It can be merged; the repository also has pre-receive hooks'],
  ['合并提交的标题', '合併提交的標題', 'Merge commit title'],
  ['合并提交的说明', '合併提交的說明', 'Merge commit message'],
  ['改动', '變更', 'Changes'],
  ['在 GitHub 上看改动', '在 GitHub 上查看變更', 'View the changes on GitHub']
] as const
