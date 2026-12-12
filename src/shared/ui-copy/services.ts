// Interface copy in Simplified Chinese, Traditional Chinese (Taiwan), and English.
export const services = [
  ['这个服务在 {0} 秒内没有列完它的模型。', '這個服務在 {0} 秒內沒有列完它的模型。', 'The service did not finish listing its models within {0} seconds.'],
  ['这个服务列出的模型超过 {0} 个。', '這個服務列出的模型超過 {0} 個。', 'The service lists more than {0} models.'],
  ['这个服务的模型列表没有尽头：它两次指向同一个下一页。', '這個服務的模型清單沒有盡頭：它兩次指向同一個下一頁。', 'The service’s list of models does not end: it named the same next page twice.'],
  ['这个服务的模型列表超过 {0} 页。', '這個服務的模型清單超過 {0} 頁。', 'The service’s list of models has more than {0} pages.'],
  [
    '模型服务返回的不是回答，而是：{0}',
    '模型服務傳回的不是回答，而是：{0}',
    'The model service returned this instead of an answer: {0}'
  ],
  [
    '模型服务返回的不是回答，接口地址或接口类型可能不对。',
    '模型服務傳回的不是回答，API 位址或介面類型可能不對。',
    'The model service did not return an answer. Check the endpoint URL and API type.'
  ],
  ['这不是当前的登录请求', '這不是目前的登入請求', 'This sign-in request is not the current one'],
  ['请回到 StarBench，从那里重新开始登录。', '請回到 StarBench，從那裡重新開始登入。', 'Return to StarBench and start signing in again.'],
  ['这个登录请求已经用过了', '這個登入請求已經用過了', 'This sign-in request has already been used'],
  ['请回到 StarBench 查看结果。', '請回到 StarBench 查看結果。', 'Return to StarBench to see the result.'],
  ['登录完成', '登入完成', 'Signed in'],
  [
    '可以关闭这个页面，回到 StarBench 了。',
    '可以關閉這個頁面，回到 StarBench 了。',
    'You can close this page and return to StarBench.'
  ],
  ['没有授权', '沒有授權', 'Not authorized'],
  [
    '你在登录页面上选择了不授权。可以关闭这个页面，回到 StarBench。',
    '你在登入頁面上選擇了不授權。可以關閉這個頁面，回到 StarBench。',
    'You chose not to grant access on the sign-in page. You can close this page and return to StarBench.'
  ],
  ['登录没有完成', '登入沒有完成', 'Sign-in did not finish'],
  ['请回到 StarBench 重试。（{0}）', '請回到 StarBench 重試。（{0}）', 'Return to StarBench and try again. ({0})'],
  ['这里没有内容', '這裡沒有內容', 'There is nothing here'],
  [
    '这个地址只用于 StarBench 的登录。',
    '這個位址只用於 StarBench 的登入。',
    'This address is only used for StarBench’s sign-in.'
  ],
  ['请回到 StarBench 重试。', '請回到 StarBench 重試。', 'Return to StarBench and try again.'],
  ['复制', '複製', 'Copy'],
  ['粘贴到输入框', '貼上到輸入框', 'Paste into message box'],
  ['撤销', '復原', 'Undo'],
  ['重做', '重做', 'Redo'],
  ['剪切', '剪下', 'Cut'],
  ['粘贴', '貼上', 'Paste'],
  ['全选', '全選', 'Select all'],
  [
    '去这个文件夹的路上有一个链接，看不出它通向哪里，所以不能用。请直接选择它真正所在的文件夹。',
    '去這個資料夾的路上有一個連結，看不出它通往哪裡，所以不能用。請直接選擇它真正所在的資料夾。',
    'A link on the path to this folder has an unknown destination, so the folder cannot be used. Select its actual location directly.'
  ],
  [
    '这个文件夹的实际位置刚刚又变了，所以没有记下来。先点“取消”，再重新选择它，看清楚现在的位置再决定。',
    '這個資料夾的實際位置剛剛又變了，所以沒有記下來。先點「取消」，再重新選擇它，看清楚現在的位置再決定。',
    'The actual location of this folder changed again, so it was not saved. Select Cancel, choose it again, and check its current location before deciding.'
  ],
  ['StarBench 出错了', 'StarBench 出錯了', 'StarBench encountered an error'],
  ['还没有填写 API Key', '還沒有填寫 API Key', 'No API key entered'],
  [
    '这个会话的 worktree「{0}」里有{1}从这个会话自己的菜单里删除它：那里会问你要不要连同这些内容一起删除。',
    '這個對話的 worktree「{0}」裡有{1}從這個對話自己的選單裡刪除它：那裡會問你要不要連同這些內容一起刪除。',
    'This conversation’s worktree “{0}” contains {1} Delete it from the conversation’s own menu. You will be asked whether to delete those contents as well.'
  ],
  [
    '这个会话的 worktree「{0}」{1}从这个会话自己的菜单里删除它：那里会问你要不要一起删除。',
    '這個對話的 worktree「{0}」{1}從這個對話自己的選單裡刪除它：那裡會問你要不要一起刪除。',
    'This conversation’s worktree “{0}”{1} Delete it from the conversation’s own menu. You will be asked whether to delete it anyway.'
  ],
  [
    '这个会话的 worktree「{0}」里有还没合并的改动（{1} 个文件，{2} 个提交）。{3}{4}{5}先合并，或者从这个会话自己的菜单里删除它：那里会问你要不要丢弃这些改动。',
    '這個對話的 worktree「{0}」裡有還沒合併的改動（{1} 個檔案，{2} 個提交）。{3}{4}{5}先合併，或者從這個對話自己的選單裡刪除它：那裡會問你要不要丟棄這些改動。',
    'This conversation’s worktree “{0}” has unmerged changes (files: {1}, commits: {2}).{3}{4}{5} Merge first, or delete it from the conversation’s own menu. You will be asked whether to discard these changes.'
  ],
  ['里面还有{0}', '裡面還有{0}', ' It also contains {0}'],
  ['，它的 git 分支上还有 {0} 个还没合并的提交', '，它的 git 分支上還有 {0} 個還沒合併的提交', ' (unmerged commits on its Git branch: {0})'],
  [
    '这个会话的 worktree「{0}」已经失效，但它的文件夹里还留着 {1}{2}。从这个会话自己的菜单里删除它：那里会问你要不要连同{3}一起删掉。',
    '這個對話的 worktree「{0}」已經失效，但它的資料夾裡還留著 {1}{2}。從這個對話自己的選單裡刪除它：那裡會問你要不要連同{3}一起刪掉。',
    'This conversation’s worktree “{0}” is no longer valid, but its folder still contains {1}{2}. Delete it from the conversation’s own menu. You will be asked whether to delete {3} as well.'
  ],
  ['这些文件和提交', '這些檔案和提交', 'these files and commits'],
  ['这些文件', '這些檔案', 'these files'],
  [
    '这个会话的 worktree「{0}」被你用 git worktree lock 锁住了。从这个会话自己的菜单里删除它：那里会问你要不要解锁并删除。',
    '這個對話的 worktree「{0}」被你用 git worktree lock 鎖住了。從這個對話自己的選單裡刪除它：那裡會問你要不要解鎖並刪除。',
    'You locked this conversation’s worktree “{0}” with git worktree lock. Delete it from the conversation’s own menu. You will be asked whether to unlock and delete it.'
  ],
  [
    '这个文件夹已经不在了（可能被删掉或改了名字）。',
    '這個資料夾已經不在了（可能被刪掉或改了名稱）。',
    'This folder is no longer here. It may have been deleted or renamed.'
  ],
  [
    '这是 StarBench 为一个对话建的 worktree 的文件夹，它属于所在的仓库，不能单独作为工作区。',
    '這是 StarBench 為一個對話建的 worktree 的資料夾，它屬於所在的儲存庫，不能單獨作為工作區。',
    'StarBench created this worktree folder for a conversation. It belongs to its repository and cannot serve as a separate workspace.'
  ],
  [
    '这个文件夹还没有被信任。用“工作区”旁边的 + 选它，会问你是否允许模型读取里面的文件。',
    '這個資料夾還沒有被信任。用「工作區」旁邊的 + 選它，會問你是否允許模型讀取裡面的檔案。',
    'This folder is not trusted yet. Select it with the + beside Workspaces. You will be asked whether the model may read its files.'
  ],
  [
    '这个文件夹现在通向别处，和你信任它时不一样。用“工作区”旁边的 + 重新选它，会让你看到它现在的实际位置，再问你是否信任。',
    '這個資料夾現在通往別處，和你信任它時不一樣。用「工作區」旁邊的 + 重新選它，會讓你看到它現在的實際位置，再問你是否信任。',
    'This folder now points somewhere different from the location you trusted. Select it again with the + beside Workspaces to see its actual location and decide whether to trust it.'
  ],
  [
    '这个对话正在工作，等这一轮结束再移动。',
    '這個對話正在工作，等這一輪結束再移動。',
    'This conversation is busy. Wait for the current turn to finish before moving it.'
  ],
  ['里面有还没合并的改动', '裡面有還沒合併的改動', 'it has unmerged changes'],
  [
    '它所在的仓库用 reftable 保存 git 引用，应用数不到只属于它的引用（例如 bisect、rebase 留下的）指着哪些提交，可能有只在这里的提交',
    '它所在的儲存庫用 reftable 儲存 git 參照，應用程式數不到只屬於它的參照（例如 bisect、rebase 留下的）指著哪些提交，可能有只在這裡的提交',
    'its repository keeps Git references in reftable, so StarBench cannot count which commits the references of this worktree alone (such as those left by bisect or rebase) point to, and some commits may exist only there'
  ],
  [
    '里面有子模块的内容，或者已经暂存的子模块改动',
    '裡面有子模組的內容，或者已經暫存的子模組改動',
    'it contains submodule contents or staged submodule changes'
  ],
  ['它被你用 git worktree lock 锁住了', '它被你用 git worktree lock 鎖住了', 'you locked it with git worktree lock'],
  [
    '它已经失效，但文件夹里还留着 {0}',
    '它已經失效，但資料夾裡還留著 {0}',
    'it is no longer valid, but its folder still contains {0}'
  ],
  ['合并，或者从它自己的菜单里删除', '合併，或者從它自己的選單裡刪除', 'merge it or delete it from its own menu'],
  ['从它自己的菜单里删除', '從它自己的選單裡刪除', 'delete it from its own menu'],
  [
    '会话“{0}”在 worktree「{1}」里进行，{2}。先单独处理这个会话（{3}），再删除这个工作区。',
    '對話「{0}」在 worktree「{1}」裡進行，{2}。先單獨處理這個對話（{3}），再刪除這個工作區。',
    'Conversation “{0}” uses worktree “{1}”, and {2}. Handle the conversation first ({3}), then delete this workspace.'
  ],
  ['请先在右下角选择模型', '請先在右下角選擇模型', 'Select a model in the lower right first'],
  [
    '当前的模型服务还不能用。打开设置，检查它的 API Key 或登录。',
    '目前的模型服務還不能用。開啟設定，檢查它的 API Key 或登入。',
    'The current model service is unavailable. Open Settings and check its API key or sign-in.'
  ],
  [
    '这个文件夹已经不在了（可能被删掉或改了名字）。重新选择工作文件夹，再发送。',
    '這個資料夾已經不在了（可能被刪掉或改了名稱）。重新選擇工作資料夾，再傳送。',
    'This folder is no longer here. It may have been deleted or renamed. Select the working folder again before sending.'
  ],
  [
    '这个对话已经被删掉了，消息没有发送。',
    '這個對話已經被刪掉了，訊息沒有傳送。',
    'This conversation has been deleted. The message was not sent.'
  ],
  [
    'worktree 的名字只能用小写字母、数字和连字符，最多 40 个字符，开头和结尾要是字母或数字。',
    'worktree 的名稱只能用小寫字母、數字和連字元，最多 40 個字元，開頭和結尾要是字母或數字。',
    'A worktree is named with small letters, digits and hyphens, at most 40 of them, beginning and ending with a letter or a digit.'
  ],
  [
    '{0}，所以请求没有发出去。请到设置里修改这个服务。',
    '{0}，所以請求沒有發出去。請到設定裡修改這個服務。',
    '{0}, so the request was not sent. Edit this service in Settings.'
  ],
  ['接口地址写得不对', 'API 位址寫得不對', 'The endpoint URL is invalid'],
  ['地址里不能带用户名和密码', '位址裡不能帶使用者名稱和密碼', 'The URL cannot contain a username or password'],
  [
    'API Key 里有不能用的字符（例如换行、中文或全角字符）',
    'API Key 裡有不能用的字元（例如換行、中文或全形字元）',
    'The API key contains unsupported characters, such as a line break, Chinese character, or full-width character'
  ],
  ['这个地址写得不对', '這個位址寫得不對', 'The address is invalid'],
  ['余额不足', '餘額不足', 'Insufficient balance'],
  ['API Key 无效', 'API Key 無效', 'Invalid API key'],
  ['这个服务需要 API Key', '這個服務需要 API Key', 'This service requires an API key'],
  ['这个模型不能用这种接口类型', '這個模型不能用這種介面類型', 'This model does not support this API type'],
  ['没有这个模型', '沒有這個模型', 'Model not found'],
  ['没有权限', '沒有權限', 'Permission denied'],
  ['这个地址没有模型列表', '這個位址沒有模型清單', 'This address has no model list'],
  [
    '没有这个接口，接口地址或接口类型可能不对',
    '沒有這個介面，API 位址或介面類型可能不對',
    'Endpoint not found. Check the endpoint URL and API type'
  ],
  ['额度用完了，或者请求太频繁', '額度用完了，或者請求太頻繁', 'Quota exhausted or too many requests'],
  ['服务太忙', '服務太忙', 'The service is busy'],
  ['服务出了问题', '服務出了問題', 'The service encountered an error'],
  ['服务拒绝了请求', '服務拒絕了請求', 'The service refused the request'],
  ['这个地址转到了别处', '這個位址轉到了別處', 'This address redirects elsewhere'],
  ['找不到这个地址', '找不到這個位址', 'Address not found'],
  [
    '这个地址的证书有问题，没有连接',
    '這個位址的證書有問題，沒有連線',
    'There is a problem with the certificate for this address. No connection was made'
  ],
  ['一直没有回应', '一直沒有回應', 'No response received'],
  ['连接中途断了', '連線中途斷了', 'The connection dropped'],
  ['连不上这个地址', '連不上這個位址', 'Could not connect to this address'],
  ['登录已经失效，需要重新登录', '登入已經失效，需要重新登入', 'Your sign-in has expired. Sign in again'],
  ['返回的不是模型列表', '傳回的不是模型清單', 'The service did not return a model list'],
  [
    '返回的不是完整的回答，接口地址或接口类型可能不对',
    '傳回的不是完整的回答，API 位址或介面類型可能不對',
    'The service did not return a complete answer. Check the endpoint URL and API type'
  ],
  ['请求没有成功', '請求沒有成功', 'Request failed'],
  [
    '这个服务的地址用的是 http://，又不是本机或局域网的 IP 地址，所以 API Key 不会发往这里，也不会为它保存：Key 会明文经过网络，按名字找到的电脑也可能被同一网络里的其他电脑冒充。请在设置里把地址改成 https://；局域网里的服务器可以改填它的 IP 地址。',
    '這個服務使用 http://，位址又不是本機或區域網路的 IP 位址，因此 StarBench 不會將 API Key 傳送到這裡，也不會為這個服務儲存金鑰：否則金鑰會以明文經過網路，同一網路上的其他電腦也可能冒充透過名稱找到的主機。請到設定將位址改為 https://。區域網路內的伺服器也可以填入 IP 位址。',
    'This service uses http:// and its address does not point to this computer or to a local network IP address. StarBench will not send or save an API key for it. The key would travel over the network in plain text, and another computer on the same network could impersonate a host reached by name. Change the address to https:// in Settings. For a local network server, you can enter its IP address.'
  ],
  [
    '保存的 API Key 在这台电脑上解不开（设置可能是从别的电脑或别的 Windows 用户拷过来的）。在设置里重新填写这个服务的 API Key。',
    '儲存的 API Key 在這台電腦上無法解密（設定可能是從別的電腦或別的 Windows 使用者拷過來的）。在設定裡重新填寫這個服務的 API Key。',
    'The saved API key cannot be decrypted on this computer. The settings may have been copied from another computer or Windows user. Re-enter this service’s API key in Settings.'
  ],
  [
    '这个仓库的文件夹还没有被信任，或者它不在了、现在通向别处，所以还不能允许运行 git。在这个仓库的对话里发一条消息，或者重新选择这个文件夹，会先问你是否信任它。',
    '這個儲存庫的資料夾還沒有被信任，或者它不在了、現在通往別處，所以還不能允許執行 git。在這個儲存庫的對話裡發一條訊息，或者重新選擇這個資料夾，會先問你是否信任它。',
    'Git cannot be allowed yet. The repository folder is untrusted, missing, or now points elsewhere. Send a message in a conversation in this repository, or select the folder again. You will first be asked whether you trust it.'
  ],
  ['这个对话已经不在了。', '這個對話已經不在了。', 'This conversation no longer exists.'],
  [
    '在 worktree 里进行的对话不能移到别的工作区：它的文件在所属仓库的 worktree 里，合并和删除都要用到那个仓库。',
    '在 worktree 裡進行的對話不能移到別的工作區：它的檔案在所屬儲存庫的 worktree 裡，合併和刪除都要用到那個儲存庫。',
    'A conversation in a worktree cannot move to another workspace. Its files are in its repository’s worktree, and merging and deleting both need that repository.'
  ],
  ['等了 {0} 秒，还没有回答', '等了 {0} 秒，還沒有回答', 'No answer after {0} s'],
  ['测试中断了', '測試中斷了', 'Test interrupted'],
  [
    '连不上，本地的模型服务启动了吗？',
    '連不上，本地的模型服務啟動了嗎？',
    'Could not connect. Is your local model service running?'
  ],
  ['请先在设置中填写 API Key', '請先在設定中填寫 API Key', 'Enter an API key in Settings first'],
  [
    '请先在设置中启用 ChatGPT 套餐额度',
    '請先在設定中啟用 ChatGPT 方案額度',
    'Enable your ChatGPT plan allowance in Settings first'
  ],
  ['请先在设置中用 ChatGPT 登录', '請先在設定中用 ChatGPT 登入', 'Sign in to ChatGPT in Settings first']
] as const
