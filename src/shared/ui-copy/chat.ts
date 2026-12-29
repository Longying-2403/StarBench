// Interface copy in Simplified Chinese, Traditional Chinese (Taiwan), and English.
export const chat = [
  ['工具原文', '工具原文', 'Original tool output'],
  ['模型输入内容', '模型輸入內容', 'Model input'],
  ['原文未完整保存', '原文未完整保存', 'Original output incomplete'],
  ['无法读取已保存的原文', '無法讀取已儲存的原文', 'Saved output unavailable'],
  ['继续查看原文', '繼續查看原文', 'Next page of output'],
  ['收起原文', '收起原文', 'Hide original output'],
  ['未达到压缩目标', '未達到壓縮目標', 'Above target'],
  ['自动压缩触发', '自動壓縮觸發', 'Automatic'],
  ['手动压缩触发', '手動壓縮觸發', 'Manual'],
  ['超长重试触发', '超長重試觸發', 'Context retry'],
  ['正在切换模型…', '正在切換模型…', 'Switching models…'],
  ['这个对话原来的模型现在用不了', '這個對話原來的模型現在無法使用', 'This conversation’s model cannot be used right now'],
  ['原来是 {0}。接下来的消息会发给 {1}。', '原來是 {0}。接下來的訊息會傳給 {1}。', 'It was {0}. Messages from here on go to {1}.'],
  ['添加模型', '新增模型', 'Add a model'],
  ['用 API Key', '用 API Key', 'Use an API key'],
  ['已添加', '已新增', 'Added'],
  ['用账户登录', '用帳戶登入', 'Sign in with an account'],
  ['登录 OpenAI 账户', '登入 OpenAI 帳戶', 'Sign in to an OpenAI account'],
  [
    '再登录一个账号，用它的 ChatGPT 套餐额度',
    '再登入一個帳號，用它的 ChatGPT 方案額度',
    'Sign in to another account to use its ChatGPT plan allowance'
  ],
  [
    '用 ChatGPT 套餐的额度，不需要 API Key',
    '用 ChatGPT 方案的額度，不需要 API Key',
    'Use your ChatGPT plan allowance without an API key'
  ],
  ['已登录 {0} 个', '已登入 {0} 個', '{0} signed in'],
  ['已登录', '已登入', 'Signed in'],
  ['其他', '其他', 'Other'],
  ['本地模型', '本地模型', 'Local model'],
  ['其他服务', '其他服務', 'Other service'],
  ['自己填接口地址和 API Key', '自己填API 位址和 API Key', 'Enter an endpoint URL and API key'],
  ['找不到这个文件', '找不到這個檔案', 'File not found'],
  ['链接指向第 {0} 行', '連結指向第 {0} 行', 'The link points to line {0}'],
  ['这个文件只有 {0} 行，没有第 {1} 行', '這個檔案只有 {0} 行，沒有第 {1} 行', 'This file has only {0} lines, so it has no line {1}'],
  ['不在工作文件夹里，无法打开', '不在工作資料夾裡，無法開啟', 'Cannot open a file outside the working folder'],
  [
    '工作文件夹现在通向别处，没有打开',
    '工作資料夾現在通往別處，沒有開啟',
    'The working folder now points elsewhere. The file was not opened'
  ],
  [
    '路径里有名字以点、空格或 .{…} 结尾，Windows 可能会找到别的文件，没有打开',
    '路徑裡有名稱以點、空格或 .{…} 結尾，Windows 可能會找到別的檔案，沒有開啟',
    'A name in the path ends in a dot, space, or .{…}. Windows may open a different file. The file was not opened'
  ],
  [
    '可能会让 Windows 找到别的文件，没有打开',
    '可能會讓 Windows 找到別的檔案，沒有開啟',
    'Windows may resolve this path to a different file. The file was not opened'
  ],
  ['在另一台电脑上，没有打开', '在另一台電腦上，沒有開啟', 'The file is on another computer. It was not opened'],
  ['系统没能打开它', '系統沒能開啟它', 'The system could not open it'],
  ['打开 {0}', '開啟 {0}', 'Open {0}'],
  ['没有打开 {0}', '沒有開啟 {0}', 'Could not open {0}'],
  ['代码', '程式碼', 'Code'],
  ['已复制', '已複製', 'Copied'],
  ['网络图片加载失败：', '網路圖片載入失敗：', 'Could not load the online image: '],
  ['只加载 https 地址的图片：', '只載入 https 位址的圖片：', 'Only images with HTTPS URLs can be loaded: '],
  ['点击后从网络加载这张图片', '點選後從網路載入這張圖片', 'Click to load this image from the web'],
  ['网络图片，点击加载', '網路圖片，點選載入', 'Online image. Click to load'],
  ['网络图片“{0}”，点击加载', '網路圖片“{0}”，點選載入', 'Online image “{0}”. Click to load'],
  ['{0}（点击用默认程序打开）', '{0}（點選用預設程式開啟）', '{0} (click to open in the default app)'],
  ['正在载入图片…', '正在載入圖片…', 'Loading image…'],
  [
    '图片超过 20 MB，这里不预览：',
    '圖片超過 20 MB，這裡不預覽：',
    'This image is over 20 MB and cannot be previewed here: '
  ],
  ['这种文件无法在这里预览：', '這種檔案無法在這裡預覽：', 'This file type cannot be previewed here: '],
  ['找不到图片', '找不到圖片', 'Image not found'],
  ['图片不在工作文件夹里', '圖片不在工作資料夾裡', 'The image is outside the working folder'],
  [
    '工作文件夹现在通向别处，没有载入图片',
    '工作資料夾現在通往別處，沒有載入圖片',
    'The working folder now points elsewhere. The image was not loaded'
  ],
  ['图片读取失败', '圖片讀取失敗', 'Could not read image'],
  ['加载 Skill', '載入 Skill', 'Load Skill'],
  ['读取文件', '讀取檔案', 'Read file'],
  ['写入文件', '寫入檔案', 'Write file'],
  ['编辑文件', '編輯檔案', 'Edit file'],
  ['列出目录', '列出目錄', 'List directory'],
  ['搜索', '搜尋', 'Search'],
  ['执行命令', '執行指令', 'Run command'],
  ['查看 worktree 的状态', '查看 worktree 的狀態', 'View worktree status'],
  ['提交 worktree 里的改动', '提交 worktree 裡的改動', 'Commit worktree changes'],
  [
    '把主文件夹的提交并进 worktree',
    '把主資料夾的提交併進 worktree',
    'Merge the main folder’s commits into the worktree'
  ],
  ['给冲突的文件选定保留哪一边', '給衝突的檔案選定保留哪一邊', 'Choose which side to keep for conflicting files'],
  ['把 worktree 合并到主文件夹', '把 worktree 合併到主資料夾', 'Merge the worktree into the main folder'],
  ['这次调用不带参数。', '這次呼叫不帶參數。', 'This call has no arguments.'],
  ['运行中…', '執行中…', 'Running…'],
  ['存取被拒', '存取被拒', 'Access denied'],
  ['存取被拒（仅可查看）', '存取被拒（僅可查看）', 'Access denied (view only)'],
  ['已取消', '已取消', 'Canceled'],
  ['超时', '逾時', 'Timed out'],
  ['失败', '失敗', 'Failed'],
  ['完成', '完成', 'Done'],
  // A run of calls drawn as one line (ToolGroup in App.tsx); a group holds three or more.
  ['{0} 个操作', '{0} 個操作', 'Operations: {0}'],
  ['进行中…', '進行中…', 'In progress…'],
  ['{0} 个失败', '{0} 個失敗', 'Failed: {0}'],
  ['{0} 个存取被拒', '{0} 個存取被拒', 'Access denied: {0}'],
  ['{0} 个已取消', '{0} 個已取消', 'Canceled: {0}'],
  ['结果已清理', '結果已清理', 'Result cleared'],
  ['结果', '結果', 'Result'],
  [
    '为了给上下文腾出空间，这个结果已经不再发给模型；模型需要时会重新读取或执行。',
    '為了給上下文騰出空間，這個結果已經不再傳送給模型；模型需要時會重新讀取或執行。',
    'To make room in the context, this result is no longer sent to the model. When it needs the information again, the model will read it again or rerun the tool.'
  ],
  ['这一步能用的搜索次数用完了', '這一步能用的搜尋次數用完了', 'This step has used all its searches'],
  [
    '请求太频繁，服务暂时拒绝了',
    '請求太頻繁，服務暫時拒絕了',
    'Too many requests. The service temporarily refused the request'
  ],
  ['搜索词太长', '搜尋詞太長', 'The search query is too long'],
  ['服务认为输入无效', '服務認為輸入無效', 'The service rejected the input as invalid'],
  ['搜索服务暂时不可用', '搜尋服務暫時不可用', 'The search service is temporarily unavailable'],
  ['打不开这个网址', '無法開啟這個網址', 'Could not open this URL'],
  ['这个网址不允许读取', '這個網址不允許讀取', 'Reading this URL is not allowed'],
  ['网址太长', '網址太長', 'The URL is too long'],
  ['不支持这种网页内容', '不支援這種網頁內容', 'This type of web content is not supported'],
  ['Google 搜索建议', 'Google 搜尋建議', 'Google search suggestions'],
  ['读取中…', '讀取中…', 'Reading…'],
  ['搜索中…', '搜尋中…', 'Searching…'],
  ['已中断', '已中斷', 'Interrupted'],
  ['读取网页', '讀取網頁', 'Read webpage'],
  ['搜索网页', '搜尋網頁', 'Search the web'],
  ['原因', '原因', 'Reason'],
  ['读到的网页', '讀到的網頁', 'Pages read'],
  ['找到 {0} 个网页', '找到 {0} 個網頁', 'Pages found: {0}'],
  ['服务没有列出找到的网页。', '服務沒有列出找到的網頁。', 'The service did not list any pages.'],
  ['{0} 个来源', '{0} 個來源', 'Sources: {0}'],
  ['来源 {0}：{1}', '來源 {0}：{1}', 'Source {0}: {1}'],
  ['没有可以打开的网址', '沒有可以開啟的網址', 'No address to open'],
  ['没有标题', '沒有標題', 'Untitled'],
  ['以上 {0} 条消息已压缩为摘要', '以上 {0} 條訊息已壓縮為摘要', 'Earlier messages summarized: {0}'],
  ['已清理 {0} 个较早的工具结果', '已清理 {0} 個較早的工具結果', 'Older tool results cleared: {0}'],
  ['图片太多，较早的 {0} 张不再发给模型', '圖片太多，較早的 {0} 張不再傳給模型', 'Too many images. Older ones no longer sent to the model: {0}'],
  ['约 ', '約 ', 'about '],
  [' token', ' token', ' tokens'],
  ['{0}，上下文占用 {1}', '{0}，上下文使用量 {1}', '{0}, context usage {1}'],
  ['收起摘要', '收起摘要', 'Hide summary'],
  ['查看摘要', '查看摘要', 'Show summary'],
  ['决策历史', '決策歷史', 'Decision history'],
  ['已确认', '已確認', 'Confirmed'],
  ['决定已撤销', '決定已撤銷', 'Withdrawn'],
  ['历史版本', '歷史版本', 'Historical'],
  ['未解析 {0} · 省略字段 {1} · 交接约 {2} token', '未解析 {0} · 省略欄位 {1} · 交接約 {2} token', 'Unresolved {0} · Fields omitted {1} · Handover ~{2} tokens'],
  ['仅本机', '僅本機', 'Local only'],
  ['未解析', '未解析', 'Unresolved'],
  ['省略 {0} 版', '省略 {0} 版', '{0} versions omitted'],
  ['引用 v{0}', '引用 v{0}', 'From v{0}'],
  ['展开全文', '展開全文', 'Show more'],
  ['收起全文', '收起全文', 'Show less'],
  [
    '摘要后面还附有你说过的 {0} 条原话',
    '摘要後面還附有你說過的 {0} 條原文',
    ' The summary also includes {0} of your messages in their original wording'
  ],
  ['，以及', '，以及', ' and '],
  ['摘要后面还附有', '摘要後面還附有', ' The summary also includes '],
  ['读过、改过的 {0} 个文件的清单', '讀過、改過的 {0} 個檔案的清單', 'a list of the files read or changed ({0} in total)'],
  [
    '这是模型现在看到的摘要，代替上面的消息。{0}{1}{2}{3}{4}',
    '這是模型現在看到的摘要，代替上面的訊息。{0}{1}{2}{3}{4}',
    'The model now sees this summary in place of the messages above.{0}{1}{2}{3}{4}'
  ],
  [
    '这条消息是以纯对话发出的：没有给模型任何工具，也没有带 StarBench 的提示词、Skills 列表和记忆。',
    '這條訊息是以純對話發出的：沒有給模型任何工具，也沒有帶 StarBench 的提示詞、Skills 清單和記憶。',
    'This message was sent as plain chat. The model received no tools, StarBench instructions, Skills list, or memories.'
  ],
  ['纯对话', '純對話', 'Plain chat'],
  ['发送于', '傳送於', 'Sent'],
  ['写入于', '寫入於', 'Written'],
  ['完成于', '完成於', 'Completed'],
  ['思考过程', '思考過程', 'Reasoning'],
  [
    '这条消息是插件写进对话的，不是你发的，也不是模型的回答',
    '這條訊息是外掛程式寫進對話的，不是你發的，也不是模型的回答',
    'A plugin added this message to the conversation. It was neither sent by you nor written by the model'
  ],
  ['插件：{0}', '外掛程式：{0}', 'Plugin: {0}'],
  ['账号 {0}：', '帳號 {0}：', 'Account {0}: '],
  ['ChatGPT 套餐：已达到用量上限', 'ChatGPT 方案：已達到使用量上限', 'ChatGPT plan usage limit reached'],
  [
    '{0}请到 ChatGPT 的设置里查看你的套餐用量，或者给这个应用设置的用量上限。',
    '{0}請到 ChatGPT 的設定裡查看你的方案使用量，或者給這個應用程式設定的使用量上限。',
    '{0}In ChatGPT settings, check your plan usage or the usage limit set for this app.'
  ],
  ['管理用量', '管理使用量', 'Manage usage'],
  ['ChatGPT 登录已失效', 'ChatGPT 登入已失效', 'ChatGPT sign-in expired'],
  [
    '{0}需要重新用 ChatGPT 登录，才能继续使用套餐额度。',
    '{0}需要重新用 ChatGPT 登入，才能繼續使用方案額度。',
    '{0}Sign in to ChatGPT again to keep using your plan allowance.'
  ],
  ['打开设置重新登录', '開啟設定重新登入', 'Open Settings to sign in again'],
  ['权限确认', '權限確認', 'Permission request'],
  ['允许{0}？', '允許{0}？', 'Allow “{0}”?'],
  ['允许调用工具 {0}？', '允許呼叫工具 {0}？', 'Allow the tool “{0}”?'],
  ['（未选择）', '（未選擇）', '(none selected)'],
  ['工作文件夹：{0}', '工作資料夾：{0}', 'Working folder: {0}'],
  [
    '这次调用里有看不见的字符，已用红框标出。显示出来的内容可能和实际执行的不一样，看清楚再决定。',
    '這次呼叫裡有看不見的字元，已用紅框標出。顯示出來的內容可能和實際執行的不一樣，看清楚再決定。',
    'This call contains invisible characters, outlined in red. What you see may differ from what actually runs. Check carefully before deciding.'
  ],
  [
    '要改的文件在 {0} 文件夹里。git 和编辑器会自己运行这类文件夹里写的命令（编辑器打开文件夹时就会运行 git），所以这类改动在“工作区内修改”模式下也会先问你。',
    '要改的檔案在 {0} 資料夾裡。git 和編輯器會自己執行這類資料夾裡寫的指令（編輯器開啟資料夾時就會執行 git），所以這類改動在「工作區內修改」模式下也會先問你。',
    'The file to be changed is in a {0} folder. Git and editors automatically run commands defined in folders like this (an editor runs Git as soon as it opens a folder), so changes like this ask you first even in “Workspace write” mode.'
  ],
  ['允许', '允許', 'Allow'],
  [
    '这个对话里之后同类的调用都直接放行，重启应用后恢复询问。',
    '這個對話裡之後同類的呼叫都直接放行，重新啟動應用程式後恢復詢問。',
    'Automatically allow future calls of this kind in this conversation. StarBench will ask again after you restart the app.'
  ],
  ['本次会话不再询问「{0}」', '本次對話不再詢問「{0}」', 'Don’t ask again for “{0}” in this conversation'],
  ['拒绝', '拒絕', 'Deny'],
  [
    '提示词：给当前模型服务写一段固定的要求',
    '提示詞：給目前模型服務寫一段固定的要求',
    'Prompt: set instructions for the current model service'
  ],
  ['提示词：已设置，替换了内置提示', '提示詞：已設定，替換了內建提示', 'Prompt set: replaces the built-in instructions'],
  ['提示词：已设置，加在内置提示后面', '提示詞：已設定，加在內建提示後面', 'Prompt set: added after the built-in instructions'],
  ['提示词', '提示詞', 'Prompt'],
  ['有对话在等你确认', '有對話在等你確認', 'A conversation needs your approval'],
  [
    '{0}要调用一个需要你允许的工具，打开它就能看到。',
    '{0}要呼叫一個需要你允許的工具，開啟它就能看到。',
    '{0} wants to use a tool that needs your permission. Open the conversation to review it.'
  ],
  ['另一个对话', '另一個對話', 'Another conversation'],
  ['打开对话', '開啟對話', 'Open conversation'],
  ['已合并到 {0}', '已合併到 {0}', 'Merged into {0}'],
  ['来自 worktree {0}：{1} 个文件，{2} 个提交', '來自 worktree {0}：{1} 個檔案，{2} 個提交', 'From worktree {0} · Files: {1} · Commits: {2}'],
  ['查看', '查看', 'View'],
  ['撤回', '復原', 'Undo'],
  ['没有打开这个对话', '沒有開啟這個對話', 'Conversation was not opened'],
  ['没有选择这个文件夹', '沒有選擇這個資料夾', 'Folder was not selected'],
  [
    '没有删除：这个仓库里现在不能运行 git',
    '沒有刪除：這個儲存庫中現在不能執行 git',
    'Nothing was deleted. Git cannot run in this repository right now'
  ],
  ['打开会话', '開啟對話', 'Open conversation'],
  ['没有删除这个会话', '沒有刪除這個對話', 'Conversation was not deleted'],
  ['已移到“{0}”', '已移到「{0}」', 'Moved to “{0}”'],
  ['之后的消息在这个文件夹里进行：{0}', '之後的訊息在這個資料夾裡進行：{0}', 'Future messages will use this folder: {0}'],
  ['没有撤销', '未能復原', 'Could not undo'],
  ['权限设置没有保存', '權限設定沒有儲存', 'Permission setting was not saved'],
  ['刚才的消息没有发送', '剛才的訊息沒有傳送', 'Your message was not sent'],
  ['{0}你写的内容放回输入框了。', '{0}你寫的內容放回輸入框了。', '{0} Your text is back in the message box.'],
  ['你写的内容放回输入框了。', '你寫的內容放回輸入框了。', 'Your text is back in the message box.'],
  [
    '那个对话的工作文件夹还没有得到你的信任。',
    '那個對話的工作資料夾還沒有得到你的信任。',
    'You have not trusted that conversation’s working folder yet.'
  ],
  [
    '文件夹已经信任了，但你已经切换到别的对话，正在使用的模型可能不同，所以没有自动发送。',
    '資料夾已經信任了，但你已經切換到別的對話，正在使用的模型可能不同，所以沒有自動傳送。',
    'The folder is now trusted, but you have switched conversations and the model may have changed. Your message was not sent automatically.'
  ],
  [
    '工作文件夹现在不是 git 仓库的主文件夹，建不了 worktree。',
    '工作資料夾現在不是 git 儲存庫的主資料夾，建不了 worktree。',
    'The working folder is no longer the main folder of a Git repository. A worktree cannot be created.'
  ],
  [
    '要先允许在那个仓库里运行 git，才能建 worktree。',
    '要先允許在那個儲存庫中執行 git，才能建 worktree。',
    'Allow Git to run in that repository before creating a worktree.'
  ],
  ['这个 worktree 改叫 {0}', '這個 worktree 改叫 {0}', 'Worktree renamed to {0}'],
  [
    '名字 {0} 已经被占用（有同名的 worktree 或 git 分支），换成了下一个空闲的名字。',
    '名稱 {0} 已經被佔用（有同名的 worktree 或 git 分支），換成了下一個空閒的名稱。',
    'The name {0} is already taken by a worktree or Git branch. The next available name was used.'
  ],
  ['没有合并', '沒有合併', 'Merge did not go through'],
  ['已撤回这次合并', '已復原這次合併', 'Merge undone'],
  [
    '主文件夹的 {0} 回到了合并之前，worktree 里的提交没有动。',
    '主資料夾的 {0} 回到了合併之前，worktree 裡的提交沒有動。',
    '{0} in the main folder is back where it was before the merge. The worktree’s commits were preserved.'
  ],
  ['没有撤回', '沒有復原', 'Could not undo'],
  ['没能写出摘要', '沒能寫出摘要', 'Could not generate summary'],
  [
    '较早的工具结果已经清理。服务返回：{0}',
    '較早的工具結果已經清理。服務傳回：{0}',
    'Older tool results were cleared. The service returned: {0}'
  ],
  ['服务返回：{0}', '服務傳回：{0}', 'The service returned: {0}'],
  [
    '为了保护记忆，前面的对话不交给「{0}」压缩；能交给它的部分还不长，或者已经压缩过了。',
    '為了保護記憶，前面的對話不交給「{0}」壓縮；能交給它的部分還不長，或者已經壓縮過了。',
    'To protect your memories, earlier messages are withheld from “{0}” during summarization. The part it can receive is still short or has already been summarized.'
  ],
  [
    '对话还不长，或者较早的部分已经压缩过了。',
    '對話還不長，或者較早的部分已經壓縮過了。',
    'The conversation is still short, or the earlier part has already been summarized.'
  ],
  ['没有可以压缩的内容', '沒有可以壓縮的內容', 'Nothing to summarize'],
  ['压缩没有完成', '壓縮沒有完成', 'Summarization did not finish'],
  ['请先选择工作文件夹', '請先選擇工作資料夾', 'Select a working folder first'],
  ['正在使用 ChatGPT 套餐', '正在使用 ChatGPT 方案', 'Using your ChatGPT plan'],
  ['消息会计入你的套餐额度。', '訊息會計入你的方案額度。', 'Messages count toward your plan allowance.'],
  ['未选择工作文件夹', '未選擇工作資料夾', 'No working folder selected'],
  ['选择文件夹', '選擇資料夾', 'Choose folder'],
  ['正在压缩上下文…', '正在壓縮上下文…', 'Compacting context…'],
  ['工作中…', '工作中…', 'Working…'],
  ['你正在使用 ChatGPT 套餐', '你正在使用 ChatGPT 方案', 'You are using your ChatGPT plan'],
  [
    '在 StarBench 里用这个 ChatGPT 账号发出的请求，会计入你的 ChatGPT 套餐额度。用量可以在 ChatGPT 的设置里查看和管理。',
    '在 StarBench 裡用這個 ChatGPT 帳號發出的請求，會計入你的 ChatGPT 方案額度。使用量可以在 ChatGPT 的設定裡查看和管理。',
    'Requests you send from StarBench with this ChatGPT account count toward your plan allowance. You can view and manage usage in ChatGPT settings.'
  ],
  ['知道了', '知道了', 'Got it'],
  ['是文件夹，目前只能添加文件', '是資料夾，目前只能新增檔案', 'is a folder. Only files can be added'],
  ['不是普通的文件', '不是普通的檔案', 'is not a regular file'],
  ['读取不了', '讀取不了', 'could not be read'],
  ['一条消息最多带 {0} 个文件', '一條訊息最多帶 {0} 個檔案', 'A message can include up to {0} files'],
  ['内容不发送，只告诉模型文件的位置', '內容不傳送，只告訴模型檔案的位置', 'Only the file’s location is sent to the model'],
  [
    '内容不发送，应用也不知道文件在哪里，模型读不到它',
    '內容不傳送，應用程式也不知道檔案在哪裡，模型讀不到它',
    'The contents are not sent, and StarBench does not know the file’s location. The model cannot read it'
  ],
  ['超过 {0} MB', '超過 {0} MB', 'over {0} MB'],
  ['超过 {0} 万个字符', '超過 {0} 萬個字元', 'exceeds the limit of {0} × 10,000 characters'],
  [
    '{0} · {1}{2} · Claude、Gemini、GPT 的官方接口直接读，其他模型只收到文件的位置',
    '{0} · {1}{2} · Claude、Gemini、GPT 的官方介面直接讀，其他模型只收到檔案的位置',
    '{0} · {1}{2} · Official Claude, Gemini and GPT APIs read the file directly. Other models receive only its location'
  ],
  [' · {0} 页', ' · {0} 頁', ' · Pages: {0}'],
  ['文件过大，', '檔案過大，', 'File too large. '],
  ['移除 {0}', '移除 {0}', 'Remove {0}'],
  ['移除', '移除', 'Remove'],
  ['{0}（没读到）', '{0}（沒讀到）', '{0} (not read)'],
  [
    '这张图片没有读到：文件可能正被别的程序占用，也可能已经不在了。对话里还记着它，下次打开这个对话时会再读一次。',
    '這張圖片沒有讀到：檔案可能正被別的程式佔用，也可能已經不在了。對話裡還記著它，下次開啟這個對話時會再讀一次。',
    'This picture could not be read: another program may be using its file, or the file may be gone. The conversation still has it and will try again the next time it is opened.'
  ],
  ['指令', '指令', 'Instructions'],
  ['{0} 个文件没有添加', '{0} 個檔案沒有新增', 'Files not added: {0}'],
  ['有一个文件没有添加', '有一個檔案沒有新增', 'One file was not added'],
  ['另外还有 {0} 个文件也没有添加', '另外還有 {0} 個檔案也沒有新增', 'Other files not added: {0}'],
  ['{0} 个文件过大', '{0} 個檔案過大', 'Files over the size limit: {0}'],
  ['文件过大', '檔案過大', 'File too large'],
  ['添加文件没有成功', '新增檔案沒有成功', 'Could not add files'],
  // Sent while files are still being put with the message (Composer.tsx, A31).
  ['还没有发送', '還沒有傳送', 'Not sent yet'],
  ['文件还没添加好，等它们出现在输入框里再发送。', '檔案還沒新增好，等它們出現在輸入框裡再傳送。', 'Your files are still being added. Send once they appear in the message box.'],
  ['模型只会拿到文件的位置', '模型只會拿到檔案的位置', 'Only the file’s location reaches the model'],
  ['模型只会拿到 {0} 个文件的位置', '模型只會拿到 {0} 個檔案的位置', 'Files of which only the location reaches the model: {0}'],
  ['{0}（当前模型收不到 PDF 原文）', '{0}（目前模型收不到 PDF 原檔）', '{0} (this model is not sent PDFs as they are)'],
  ['{0}（应用不知道它在哪里，模型读不到）', '{0}（應用程式不知道它在哪裡，模型讀不到）', '{0} (StarBench does not know its location, so the model cannot read it)'],
  [
    '内容不会发给模型，模型只拿到文件的位置，要靠它自己用工具去读；Word、PDF 这类文件往往读不出来，里面的图片也看不到。',
    '內容不會傳給模型，模型只拿到檔案的位置，要靠它自己用工具去讀；Word、PDF 這類檔案往往讀不出來，裡面的圖片也看不到。',
    'The contents are not sent. The model gets only the location and has to read the file with its tools; Word documents, PDFs and the like often cannot be read that way, and pictures in them cannot be seen.'
  ],
  ['PDF 换成 Claude、Gemini 或 GPT 的官方接口时会原样发送。', 'PDF 改用 Claude、Gemini 或 GPT 的官方介面時會原樣傳送。', 'Official Claude, Gemini and GPT APIs are sent PDFs as they are.'],
  [
    '还没有 Skill。在“插件”页的 Skills 里可以打开文件夹添加。',
    '還沒有 Skill。在「外掛程式」頁的 Skills 裡可以開啟資料夾新增。',
    'No Skills yet. Open the folder from the Skills tab of the Plugins page to add one.'
  ],
  ['没有匹配的 Skill', '沒有相符的 Skill', 'No matching Skills'],
  [
    '输入消息，{0}，输入 / 选择 Skill',
    '輸入訊息，{0}，輸入 / 選擇 Skill',
    'Write a message, {0}, or type / to choose a Skill'
  ],
  ['{0} 换行', '{0} 換行', '{0} for a new line'],
  ['{0} 发送', '{0} 傳送', '{0} to send'],
  ['消息', '訊息', 'Message'],
  ['取消使用 Skill {0}', '取消使用 Skill {0}', 'Remove Skill {0}'],
  ['停止', '停止', 'Stop'],
  ['发送', '傳送', 'Send'],
  ['发送（{0}）', '傳送（{0}）', 'Send ({0})'],
  ['选择工作文件夹', '選擇工作資料夾', 'Choose working folder'],
  ['工作文件夹', '工作資料夾', 'Working folder'],
  ['用过的文件夹', '用過的資料夾', 'Recent folders'],
  ['新增文件夹…', '新增資料夾…', 'Add folder…'],
  [
    '系统没能打开这个网址。可以复制网址，自己在浏览器里打开。',
    '系統沒能開啟這個網址。可以複製網址，自己在瀏覽器裡開啟。',
    'The system could not open this URL. You can copy it and open it in your browser.'
  ],
  ['没能复制网址。', '沒能複製網址。', 'Could not copy the URL.'],
  ['要在浏览器里打开这个网址吗？', '要在瀏覽器裡開啟這個網址嗎？', 'Open this URL in your browser?'],
  [
    '链接上的文字是模型写的。实际要去的是上面这个网址，亮着的一段是网站。',
    '連結上的文字是模型寫的。實際要去的是上面這個網址，亮著的一段是網站。',
    'The model wrote the link text. The URL above is the actual destination. The highlighted portion is the website.'
  ],
  [
    '来源的标题是网页自己写的。实际要去的是上面这个网址，亮着的一段是网站。',
    '來源的標題是網頁自己寫的。實際要去的是上面這個網址，亮著的一段是網站。',
    'The page itself wrote the title of this source. The URL above is the actual destination. The highlighted portion is the website.'
  ],
  [
    '这个网址在网站前面还写了一段名字（@ 之前的部分），这是把一个网站写得像另一个网站的常见手法。亮着的那一段才是要去的网站。',
    '這個網址在網站前面還寫了一段名稱（@ 之前的部分），這是把一個網站寫得像另一個網站的常見手法。亮著的那一段才是要去的網站。',
    'This URL includes a name before the website (the part before @). This is a common way to make one website look like another. The highlighted portion is the website you will actually visit.'
  ],
  ['不再询问 {0} 的链接', '不再詢問 {0} 的連結', 'Don’t ask again for links to {0}'],
  ['复制网址', '複製網址', 'Copy URL'],
  ['打开', '開啟', 'Open'],
  ['仅可查看', '僅可查看', 'View only'],
  ['只读取和搜索文件，不修改、不执行', '只讀取和搜尋檔案，不修改、不執行', 'Read and search files. No edits or commands'],
  ['每次询问', '每次詢問', 'Ask every time'],
  ['修改文件、执行命令前都先问你', '修改檔案、執行指令前都先問你', 'Ask before changing files or running commands'],
  ['工作区内修改', '工作區內修改', 'Workspace write'],
  [
    '改工作文件夹里的文件不再问（.git、.vscode、.idea 里的除外），命令仍然先问',
    '修改工作資料夾內的檔案不再詢問（.git、.vscode、.idea 內的檔案除外），執行指令前仍會詢問',
    'Edit files in the working folder without asking, except in .git, .vscode, and .idea. Commands still require approval'
  ],
  ['完全权限', '完全權限', 'Full access'],
  [
    '全部直接执行，不再询问（StarBench 内置的 GitHub 连接器写入时除外）；命令不限于工作文件夹',
    '所有操作都直接執行，不再詢問（StarBench 內建的 GitHub 連接器寫入時除外）。指令的執行範圍不限於工作資料夾',
    'Run everything without asking, except writes through StarBench’s built-in GitHub connector. Commands are not limited to the working folder'
  ],
  ['要开启“完全权限”吗？', '要開啟「完全權限」嗎？', 'Turn on Full access?'],
  [
    '开启后，在这个对话里，模型做下面这些事之前都不会再问你：',
    '開啟後，在這個對話裡，模型做下面這些事之前都不會再問你：',
    'Once it is on, the model does the following in this conversation without asking you first:'
  ],
  ['文件', '檔案', 'Files'],
  ['读取、创建、修改和删除工作文件夹里的文件', '讀取、建立、修改和刪除工作資料夾中的檔案', 'Read, create, change and delete files in the working folder'],
  ['终端命令', '終端機指令', 'Terminal commands'],
  [
    '运行任何命令，不限于工作文件夹：可以改动这台电脑上你有权限的文件、安装软件、上网。命令用的是这台电脑上已经登录的账号（比如 gh、git），也可能写入 GitHub、合并 Pull Request，不管连接器那边允不允许',
    '執行任何指令，不限於工作資料夾：可以改動這台電腦上你有權限的檔案、安裝軟體、上網。指令用的是這台電腦上已經登入的帳號（例如 gh、git），也可能寫入 GitHub、合併 Pull Request，不管連接器那邊允不允許',
    'Run any command, not only in the working folder: change any file you have access to on this computer, install software, use the internet. Commands use the accounts signed in on this computer (gh or git, for example) and may also write to GitHub or merge pull requests, whatever the connector allows'
  ],
  ['MCP、连接器和插件', 'MCP、連接器和外掛程式', 'MCP, connectors and plugins'],
  [
    '直接调用 MCP 服务器、连接器和插件提供的工具。StarBench 内置的 GitHub 连接器的写入工具除外：那些每次都会先问你；别的 MCP 服务器和插件就算能写 GitHub，也直接调用',
    '直接呼叫 MCP 伺服器、連接器和外掛程式提供的工具。StarBench 內建的 GitHub 連接器的寫入工具除外：那些每次都會先問你；其他 MCP 伺服器和外掛程式就算能寫入 GitHub，也會直接呼叫',
    'Call the tools of MCP servers, connectors and plugins. The tools of StarBench’s built-in GitHub connector that write are the exception: you are asked before every one of those calls. Other MCP servers and plugins are called without asking, even where they can write to GitHub'
  ],
  [
    '这可能导致文件被删、资料外泄。文件、网页和仓库里别人写的文字，也可能让模型去做你没让它做的事（提示注入）。',
    '這可能導致檔案被刪除、資料外洩。檔案、網頁和儲存庫中別人寫的文字，也可能讓模型去做你沒要它做的事（提示注入）。',
    'Files can be deleted and data can leak. Text that others wrote in files, web pages and repositories can also lead the model to do things you did not ask for (prompt injection).'
  ],
  [
    '只对这个对话有效。随时可以在消息框左下角换回其他模式。',
    '只對這個對話有效。隨時可以在訊息框左下角換回其他模式。',
    'This applies to this conversation only. You can switch back to another mode at any time at the lower left of the message box.'
  ],
  ['开启完全权限', '開啟完全權限', 'Turn on Full access'],
  ['权限：{0}', '權限：{0}', 'Permissions: {0}'],
  ['权限：{0}。{1}', '權限：{0}。{1}', 'Permissions: {0}. {1}'],
  ['模型可以做什么', '模型可以做什麼', 'What the model can do'],
  ['关闭', '關閉', 'Close'],
  ['每千次搜索 10 美元，另加 Token', '每千次搜尋 10 美元，另加 Token', '$10 per 1,000 searches, plus tokens'],
  ['每千次搜索 5 美元，另加 Token', '每千次搜尋 5 美元，另加 Token', '$5 per 1,000 searches, plus tokens'],
  [
    '每千次搜索 10 美元，读网页不另收费，都另加 Token',
    '每千次搜尋 10 美元，讀網頁不另收費，都另加 Token',
    '$10 per 1,000 searches. Page reads have no separate charge. Tokens are billed for both'
  ],
  ['搜索不按次收费，只算 Token', '搜尋不按次收費，只算 Token', 'No per-search fee. Only tokens are billed'],
  [
    '每月前 5,000 次搜索免费，之后每千次 14 美元，读网页不另收费，都另加 Token；免费层级的 API Key 不能用',
    '每月前 5,000 次搜尋免費，之後每千次 14 美元，讀網頁不另收費，都另加 Token；免費層級的 API Key 不能用',
    'First 5,000 searches per month free, then $14 per 1,000. Page reads have no separate charge. Tokens are billed for both. Free-tier API keys are not eligible'
  ],
  ['要用 Gemini 原生接口连接，才能联网搜索', '要用 Gemini 原生介面連線，才能連網搜尋', 'Web search requires the native Gemini API'],
  [
    'Gemini 2.5 及更早的模型不能一边联网搜索一边调用工具',
    'Gemini 2.5 及更早的模型不能一邊連網搜尋一邊呼叫工具',
    'Gemini 2.5 and earlier cannot use web search and tools together'
  ],
  ['要用 Responses 格式连接 xAI 才能联网搜索', '要用 Responses 格式連線 xAI 才能連網搜尋', 'Web search with xAI requires the Responses API'],
  ['当前模型不支持联网搜索', '目前模型不支援連網搜尋', 'This model does not support web search'],
  ['默认', '預設', 'Default'],
  ['选择模型', '選擇模型', 'Choose model'],
  ['消耗的套餐用量约为 2 倍', '消耗的方案使用量約為 2 倍', 'uses about twice the plan allowance'],
  ['价格约为 2 倍', '價格約為 2 倍', 'costs about twice as much'],
  ['当前模型不支持 Fast Mode', '目前模型不支援 Fast Mode', 'This model does not support Fast Mode'],
  [
    'Fast Mode 已开启：回答更快，{0}。点击关闭',
    'Fast Mode 已開啟：回答更快，{0}。點選關閉',
    'Fast Mode is on. It {0} and gives faster answers. Click to turn off'
  ],
  ['开启 Fast Mode：回答更快，{0}', '開啟 Fast Mode：回答更快，{0}', 'Enable Fast Mode for faster answers. It {0}'],
  ['算在 ChatGPT 套餐额度里', '算在 ChatGPT 方案額度裡', 'Usage counts toward your ChatGPT plan allowance'],
  [
    '模型用 {0} 自带的搜索查网页、读网页，{1}',
    '模型用 {0} 自帶的搜尋查網頁、讀網頁，{1}',
    'The model uses {0}’s built-in search to find and read webpages. {1}'
  ],
  ['{0} 关闭思考时不能联网搜索{1}', '{0} 關閉思考時不能連網搜尋{1}', '{0} cannot search the web with reasoning off{1}'],
  ['，打开思考后会照常搜索', '，開啟思考後會照常搜尋', '. Search resumes when reasoning is on'],
  ['联网搜索已开启：{0}。点击关闭', '連網搜尋已開啟：{0}。點選關閉', 'Web search is on: {0}. Click to turn off'],
  ['开启联网搜索：{0}', '開啟連網搜尋：{0}', 'Enable web search: {0}'],
  ['没勾选', '沒勾選', 'Not selected'],
  ['还没有启用套餐额度', '還沒有啟用方案額度', 'Plan allowance not enabled yet'],
  ['还没有登录', '還沒有登入', 'Not signed in'],
  ['无法获取模型列表', '無法取得模型清單', 'Could not fetch model list'],
  [
    '服务不再列出勾过的模型，请在设置里重新勾选',
    '服務不再列出勾過的模型，請在設定裡重新勾選',
    'The service no longer lists your selected models. Choose models again in Settings'
  ],
  [
    '服务没有列出模型，请在设置里填写模型名',
    '服務沒有列出模型，請在設定裡填寫模型名',
    'The service did not list any models. Enter a model name in Settings'
  ],
  ['切换模型（当前：{0}）', '切換模型（目前：{0}）', 'Switch model (current: {0})'],
  ['联网搜索', '連網搜尋', 'Web search'],
  ['思考强度', '思考強度', 'Reasoning effort'],
  ['切换模型', '切換模型', 'Switch model'],
  ['管理模型服务', '管理模型服務', 'Manage model services'],
  ['没勾选的', '沒勾選的', 'Unselected'],
  [
    '没有可用的模型，点右上角的按钮去勾选',
    '沒有可用的模型，點右上角的按鈕去勾選',
    'No models available. Select models using the button in the upper right'
  ],
  [
    '模型 {0}，思考强度 {1}{2}{3}，点击调整',
    '模型 {0}，思考強度 {1}{2}{3}，點選調整',
    'Model {0}, reasoning effort {1}{2}{3}. Click to adjust'
  ],
  ['，Fast Mode 已开启', '，Fast Mode 已開啟', ', Fast Mode on'],
  ['，联网搜索已开启', '，連網搜尋已開啟', ', web search on'],
  [
    '模型：{0}\n思考强度：{1}{2}{3}（从下一条消息开始生效）',
    '模型：{0}\n思考強度：{1}{2}{3}（從下一條訊息開始生效）',
    'Model: {0}\nReasoning effort: {1}{2}{3} (applies from the next message)'
  ],
  ['\nFast Mode：已开启', '\nFast Mode：已開啟', '\nFast Mode: on'],
  ['\n联网搜索：已开启', '\n連網搜尋：已開啟', '\nWeb search: on'],
  ['调整思考强度', '調整思考強度', 'Adjust reasoning effort'],
  ['星标', '星標', 'Star'],
  ['喜欢', '喜歡', 'Favorite'],
  ['旗标', '旗標', 'Flag'],
  ['书签', '書簽', 'Bookmark'],
  ['图钉', '圖釘', 'Pin'],
  ['闪电', '閃電', 'Lightning'],
  ['想法', '想法', 'Idea'],
  ['发布', '發佈', 'Release'],
  ['排错', '疑難排解', 'Debugging'],
  ['终端', '終端機', 'Terminal'],
  ['实验', '實驗', 'Experiment'],
  ['文档', '文件', 'Document'],
  ['写作', '寫作', 'Writing'],
  ['讨论', '討論', 'Discussion'],
  ['网络', '網路', 'Network'],
  ['看不见的字符', '看不見的字元', 'Invisible character'],
  ['这段里有 {0} 个看不见的字符', '這段裡有 {0} 個看不見的字元', 'Invisible characters here: {0}'],
  [
    '复制时这些字符会原样带上，贴到别处时可能和这里看到的不一样。',
    '複製時這些字元會原樣帶上，貼到別處時可能和這裡看到的不一樣。',
    'They are copied as they are, so pasted elsewhere the text may not be what it looks like here.'
  ],
  ['已复制，其中有 {0} 个看不见的字符', '已複製，其中有 {0} 個看不見的字元', 'Copied. Invisible characters in it: {0}'],
  ['侧边栏宽度', '側邊欄寬度', 'Sidebar width'],
  [
    '拖动调整侧边栏宽度，双击恢复默认',
    '拖曳調整側邊欄寬度，按兩下還原預設',
    'Drag to resize the sidebar. Double-click to restore the default'
  ],
  [
    '在 worktree 里进行的对话不能移到别的工作区：它的文件属于所在的仓库',
    '在 worktree 裡進行的對話不能移到別的工作區：它的檔案屬於所在的儲存庫',
    'A worktree conversation cannot move to another workspace. Its files belong to its repository'
  ],
  [
    '没有别的工作区。先点“工作区”旁边的 + 添加一个',
    '沒有別的工作區。先點「工作區」旁邊的 + 新增一個',
    'No other workspaces. Use the + beside Workspaces to add one'
  ],
  ['等你确认', '等你確認', 'Awaiting approval'],
  [
    '等你确认：模型要调用一个需要你允许的工具',
    '等你確認：模型要呼叫一個需要你允許的工具',
    'Awaiting approval: the model wants to use a tool that needs your permission'
  ],
  ['正在工作', '正在工作', 'Working'],
  ['有新内容，还没看过', '有新內容，還沒看過', 'Unread activity'],
  [
    '你在看别的对话时，这里有了新内容（一轮结束了，或者插件写了消息），打开看看',
    '你在看別的對話時，這裡有了新內容（一輪結束了，或者外掛程式寫了訊息），開啟看看',
    'There was new activity while you were in another conversation: a turn finished or a plugin posted a message. Open it to view'
  ],
  ['最后更新：{0}', '最後更新：{0}', 'Last updated: {0}'],
  ['在 worktree {0} 里进行', '在 worktree {0} 裡進行', 'Using worktree {0}'],
  ['在 worktree 里进行：{0}', '在 worktree 裡進行：{0}', 'Using worktree: {0}'],
  ['会话名称', '對話名稱', 'Conversation name'],
  ['点一下改名', '點一下改名', 'Click to rename'],
  ['没有改名', '沒有改名', 'Conversation was not renamed'],
  [
    '这个对话正在工作，结束后才能改名、归档或删除',
    '這個對話正在工作，結束後才能改名、封存或刪除',
    'This conversation is busy. Wait for it to finish before renaming, archiving, or deleting it'
  ],
  ['更多操作', '更多操作', 'More actions'],
  ['会话"{0}"的更多操作', '對話"{0}"的更多操作', 'More actions for conversation “{0}”'],
  ['移到工作区', '移到工作區', 'Move to workspace'],
  ['图标', '圖示', 'Icon'],
  ['不用图标', '不用圖示', 'No icon'],
  ['重命名', '重新命名', 'Rename'],
  [
    '移到另一个工作区：之后在那个文件夹里进行',
    '移到另一個工作區：之後在那個資料夾裡進行',
    'Move to another workspace and use that folder from now on'
  ],
  ['移到…', '移到…', 'Move to…'],
  ['取消归档', '取消封存', 'Unarchive'],
  ['归档', '封存', 'Archive'],
  // The categories of the archived conversations (GitHub issue #6).
  ['归档到…', '封存到…', 'Archive to…'],
  ['归档到分类', '封存到分類', 'Archive to a category'],
  ['移到分类…', '移到分類…', 'Move to category…'],
  ['移到分类', '移到分類', 'Move to a category'],
  ['不分类', '不分類', 'No category'],
  ['未分类', '未分類', 'Uncategorized'],
  ['新分类…', '新分類…', 'New category…'],
  ['分类名称', '分類名稱', 'Category name'],
  ['分类"{0}"的更多操作', '分類"{0}"的更多操作', 'More actions for category “{0}”'],
  ['删除分类', '刪除分類', 'Delete category'],
  ['确认删除分类？', '確認刪除分類？', 'Delete this category?'],
  [
    '只拿掉这个分类，里面的对话留在“已归档”，不会删除对话',
    '只拿掉這個分類，裡面的對話留在「已封存」，不會刪除對話',
    'Removes only the category. Its conversations stay in Archived and are not deleted'
  ],
  ['工作区名称', '工作區名稱', 'Workspace name'],
  ['工作区"{0}"的更多操作', '工作區"{0}"的更多操作', 'More actions for workspace “{0}”'],
  ['在 {0} 里开始新对话', '在 {0} 裡開始新對話', 'Start a new conversation in {0}'],
  ['在这个文件夹里开始新对话', '在這個資料夾裡開始新對話', 'Start a new conversation in this folder'],
  [
    '只改这里显示的名字，磁盘上的文件夹不改名',
    '只改這裡顯示的名稱，磁碟上的資料夾不改名',
    'Change only the display name. The folder on disk keeps its name'
  ],
  [
    '把这个工作区列出的对话都收进“已归档”',
    '把這個工作區列出的對話都收進「已封存」',
    'Move every conversation listed in this workspace to Archived'
  ],
  ['全部归档', '全部封存', 'Archive all'],
  [
    '删除这个工作区列出的对话，并把它从列表里拿掉。有 worktree 的对话，worktree 和它的 git 分支也一起删掉；文件夹里的其他文件不动，已归档的对话保留。',
    '刪除這個工作區列出的對話，並把它從清單裡拿掉。有 worktree 的對話，worktree 和它的 git 分支也一起刪掉；資料夾裡的其他檔案不動，已封存的對話保留。',
    'Delete the conversations listed in this workspace and remove the workspace from the list. For conversations that have a worktree, the worktree and its Git branch are deleted too. Other files in the folder and archived conversations are kept.'
  ],
  ['确认删除 {0} 个对话？', '確認刪除 {0} 個對話？', 'Delete every listed conversation ({0} in total)?'],
  ['确认删除这个工作区？', '確認刪除這個工作區？', 'Delete this workspace?'],
  ['删除工作区', '刪除工作區', 'Delete workspace'],
  ['收起侧边栏', '收起側邊欄', 'Collapse sidebar'],
  ['收起侧边栏（{0}）', '收起側邊欄（{0}）', 'Collapse sidebar ({0})'],
  ['展开侧边栏', '展開側邊欄', 'Expand sidebar'],
  ['展开侧边栏（{0}）', '展開側邊欄（{0}）', 'Expand sidebar ({0})'],
  ['新对话', '新對話', 'New conversation'],
  ['搜索对话的标题和内容', '搜尋對話的標題與內容', 'Search conversation titles and contents'],
  ['清除搜索', '清除搜尋', 'Clear search'],
  ['会话', '對話', 'Conversations'],
  ['找到 {0} 个对话', '找到 {0} 個對話', 'Conversations found: {0}'],
  ['没有找到包含“{0}”的对话', '沒有找到包含「{0}」的對話', 'No conversations contain “{0}”'],
  ['工作区', '工作區', 'Workspaces'],
  ['新增工作区', '新增工作區', 'Add workspace'],
  ['新增工作区：选一个文件夹', '新增工作區：選一個資料夾', 'Add workspace: choose a folder'],
  [
    '还没有对话。点 + 开始新对话，或者把别的对话拖到这里。',
    '還沒有對話。點 + 開始新對話，或者把別的對話拖到這裡。',
    'No conversations yet. Click + to start one or drag a conversation here.'
  ],
  [
    '还没有对话。点上面的 + 添加一个工作区，或者选一个工作文件夹，发出第一条消息后会出现在这里。',
    '還沒有對話。點上面的 + 新增一個工作區，或者選一個工作資料夾，發出第一條訊息後會出現在這裡。',
    'No conversations yet. Use the + above to add a workspace or choose a working folder. Your conversation appears here after the first message.'
  ],
  ['已归档', '已封存', 'Archived'],
  ['有新版本 {0}，查看', '有新版本 {0}，查看', 'Version {0} available. View'],
  ['有新版本 {0}', '有新版本 {0}', 'Version {0} available'],
  ['通知', '通知', 'Notifications'],
  ['关闭通知', '關閉通知', 'Dismiss notification'],
  [
    '模型可以直接读取这个文件夹里的文件，读到的内容会发给模型服务。修改文件和执行命令，按消息框左下角的权限设置进行。',
    '模型可以直接讀取這個資料夾裡的檔案，讀取到的內容會傳送給模型服務。修改檔案和執行指令時，會遵照訊息框左下角的權限設定。',
    'The model can read files in this folder directly. What it reads is sent to the model service. Changes to files and commands follow the permission setting at the lower left of the message box.'
  ],
  [
    'git pull、切换分支都可能把文件夹换成链接，或者改掉原来的链接，而且不会提示。',
    'git pull、切換分支都可能把資料夾換成連結，或者改掉原本的連結，而且不會提示。',
    ' Running git pull or switching branches can replace a folder with a link or change an existing link without warning.'
  ],
  ['不能用这个文件夹', '不能用這個資料夾', 'This folder cannot be used'],
  [
    '去这里的路上有一个链接，看不出它通向哪里。请直接选择它真正所在的文件夹。',
    '去這裡的路上有一個連結，看不出它通往哪裡。請直接選擇它真正所在的資料夾。',
    'A link on the path to this folder has an unknown destination. Select its actual location directly.'
  ],
  [
    '已有的对话可以移过去：用“工作区”旁边的 + 添加那个文件夹，再把对话拖到那里，或者用对话菜单里的“移到…”。在 worktree 里进行的对话不能移，要把这个链接改回原来的样子。',
    '已有的對話可以移過去：用「工作區」旁邊的 + 新增那個資料夾，再把對話拖到那裡，或者用對話選單裡的「移到…」。在 worktree 裡進行的對話不能移，要把這個連結改回原本的樣子。',
    'You can move existing conversations there. Use the + beside Workspaces to add the folder, then drag the conversation there or use “Move to…” in its menu. Conversations in a worktree cannot move. For those, restore the link to its original state.'
  ],
  [
    '你信任它时，去那里要经过链接；现在不经过了，它就在上面这个路径。',
    '你信任它時，去那裡要經過連結；現在不經過了，它就在上面這個路徑。',
    'When you trusted this folder, reaching it required a link. Now it is reached directly at the path above.'
  ],
  [
    '你信任它时，去那里不经过链接；现在要经过了，它实际在上面写的位置。',
    '你信任它時，去那裡不經過連結；現在要經過了，它實際在上面寫的位置。',
    'When you trusted this folder, reaching it did not require a link. Now it does. The actual location is shown above.'
  ],
  [
    '去这个文件夹的路上，链接和你信任它时不一样了。',
    '去這個資料夾的路上，連結和你信任它時不一樣了。',
    'The links on the path to this folder have changed since you trusted it.'
  ],
  [
    '这个文件夹的实际位置变了，还信任吗？',
    '這個資料夾的實際位置變了，還信任嗎？',
    'This folder’s actual location has changed. Do you still trust it?'
  ],
  ['你信任它时的实际位置', '你信任它時的實際位置', 'Actual location when you trusted it'],
  ['现在的实际位置', '現在的實際位置', 'Current actual location'],
  [
    '如果不是你自己改的，先点“取消”，检查一下这个文件夹。',
    '如果不是你自己改的，先點「取消」，檢查一下這個資料夾。',
    'If you did not make this change yourself, select Cancel and check the folder first.'
  ],
  ['信任现在的位置', '信任現在的位置', 'Trust current location'],
  ['它的实际位置（去那里要经过链接）', '它的實際位置（去那裡要經過連結）', 'Actual location (reached through a link)'],
  ['再确认一次：信任这个文件夹吗？', '再確認一次：信任這個資料夾嗎？', 'Confirm again: do you trust this folder?'],
  [
    '你以前信任过它，但那时还没有记下它的实际位置。现在去那里要经过链接，分不清是你早就建好的，还是后来才有的：{0}',
    '你以前信任過它，但那時還沒有記下它的實際位置。現在去那裡要經過連結，分不清是你早就建好的，還是後來才有的：{0}',
    'You trusted this folder before StarBench recorded its actual location. It is now reached through a link. StarBench cannot tell whether you created the link earlier or it appeared later:{0}'
  ],
  [
    '如果链接是你自己建的，可以信任，以后位置不变就不再问。如果不是，先点“取消”，检查一下这个文件夹。',
    '如果連結是你自己建的，可以信任，以後位置不變就不再問。如果不是，先點「取消」，檢查一下這個資料夾。',
    'If you created the link yourself, you can trust it. StarBench will not ask again unless the location changes. Otherwise, select Cancel and check the folder first.'
  ],
  ['信任这个文件夹吗？', '信任這個資料夾嗎？', 'Do you trust this folder?'],
  [
    '只信任你了解其内容的文件夹。之后可以在侧栏里把这个工作区删除，下次再选它时会重新询问。',
    '只信任你瞭解其內容的資料夾。之後可以在側邊欄裡把這個工作區刪除，下次再選它時會重新詢問。',
    'Trust only folders whose contents you know. You can delete this workspace in the sidebar later; StarBench will ask again the next time you choose it.'
  ],
  ['信任文件夹', '信任資料夾', 'Trust folder'],
  [
    '这个位置在另一台电脑上。在你点“{0}”之前，StarBench 不会去连接它。',
    '這個位置在另一台電腦上。在你點「{0}」之前，StarBench 不會去連線它。',
    'This location is on another computer. StarBench will not connect to it until you select “{0}”.'
  ],
  ['修改文件、执行命令', '修改檔案、執行指令', 'modify files and run commands'],
  ['修改文件', '修改檔案', 'modify files'],
  [
    '这个对话的权限是“{0}”：一旦信任，模型就可以直接在这里{1}，不再问你。',
    '這個對話的權限為「{0}」。一旦信任，模型就能直接在這裡{1}，不會再詢問你。',
    'This conversation is set to “{0}”. Once you trust the folder, the model can {1} here without asking again.'
  ],
  [
    '点“{0}”会接着发送刚才的消息。点“取消”不会发送，消息会放回输入框。',
    '點「{0}」會接著傳送剛才的訊息。點「取消」不會傳送，訊息會放回輸入框。',
    'Selecting “{0}” will send your pending message. Cancel returns it to the message box without sending.'
  ],
  [
    '刚才的消息没有发送，会放回输入框。',
    '剛才的訊息沒有傳送，會放回輸入框。',
    'Your pending message was not sent and will return to the message box.'
  ],
  ['对话记录', '對話紀錄', 'Conversation history'],
  ['第 {0} 条：{1}', '第 {0} 條：{1}', 'Message {0}: {1}'],
  ['（没有文字）', '（沒有文字）', '(no text)'],
  [
    '这个模型在当前账户下不支持 Fast Mode，已经自动关闭，这条消息按普通速度发送。',
    '這個模型在目前帳戶下不支援 Fast Mode，已經自動關閉，這條訊息按普通速度傳送。',
    'This model does not support Fast Mode on the current account. It was turned off automatically, and this message was sent at normal speed.'
  ],
  [
    '模型服务不接受给这个模型选的思考档位，所以这条消息没有带档位发出，选的档位也已经取消。',
    '模型服務不接受給這個模型選的思考等級，所以這條訊息沒有帶等級發出，選的等級也已經取消。',
    'The model service does not accept the selected reasoning effort for this model. This message was sent without an effort setting and the selection was cleared.'
  ],
  [
    '这个模型服务不接受工具定义，所以改用文字方式调用工具：工具的说明写进了提示词，模型在回答里写出的调用由应用识别并执行。没有学过工具调用的模型可能用不好。',
    '這個模型服務不接受工具定義，所以改用文字方式呼叫工具：工具的說明寫進了提示詞，模型在回答裡寫出的呼叫由應用程式識別並執行。沒有學過工具呼叫的模型可能用不好。',
    'This model service does not accept tool definitions. StarBench is using text-based tool calls: tool descriptions go in the prompt, and StarBench recognizes and executes calls in the model’s answer. Models without tool-calling training may have difficulty with this.'
  ],
  [
    '这个模型服务在使用工具时不能边生成边显示，所以每次回答会在生成完之后一次出现。中间一段时间没有动静是正常的。',
    '這個模型服務在使用工具時不能邊生成邊顯示，所以每次回答會在生成完之後一次出現。中間一段時間沒有動靜是正常的。',
    'This model service cannot stream answers when tools are in use. Each answer appears once it is complete. A pause before it appears is normal.'
  ],
  [
    '上下文快满了，但没能让模型把较早的对话写成摘要，对话按现在的样子继续。',
    '上下文快滿了，但沒能讓模型把較早的對話寫成摘要，對話按現在的樣子繼續。',
    'The context is nearly full, but the model could not summarize earlier messages. The conversation continues as it is.'
  ],
  [
    '这个模型不能看图片，所以图片没有发给它，只告诉了它图片的文件名。换成能看图的模型后，这个对话里的图片会照常发送。',
    '這個模型不能看圖片，所以圖片沒有傳送給它，只告訴了它圖片的檔名。換成能看圖的模型後，這個對話裡的圖片會照常傳送。',
    'This model cannot view images. Only the filenames were sent. If you switch to a model that can view images, images in this conversation will be sent normally.'
  ],
  [
    '模型服务没有接受 PDF（常见原因是页数太多、请求太大、文件损坏，或者这个模型不读 PDF，以服务的原话为准），所以这次改成只告诉模型 PDF 文件的位置，重新发了一次。这个对话里，这个模型之后也只收到位置；换成别的模型后，PDF 会照常直接发送。',
    '模型服務沒有接受 PDF（常見原因是頁數太多、請求太大、檔案損壞，或者這個模型不讀 PDF，以服務的原文為準），所以這次改成只告訴模型 PDF 檔案的位置，重新發了一次。這個對話裡，這個模型之後也只收到位置；換成別的模型後，PDF 會照常直接傳送。',
    'The model service rejected the PDF. Common reasons include too many pages, a request that is too large, a damaged file, or a model that cannot read PDFs. See the service’s exact response. StarBench retried with just the file’s location. For this conversation, this model will continue to receive only the location. If you switch models, the PDF will be sent directly again.'
  ],
  [
    '这条消息里有一份 PDF 页数太多，估计放不进这个模型的上下文，所以没有直接发送，只告诉了模型文件的位置（模型可以用工具分段去读）。换成上下文更大的模型后，它会照常直接发送。',
    '這條訊息裡有一份 PDF 頁數太多，估計放不進這個模型的上下文，所以沒有直接傳送，只告訴了模型檔案的位置（模型可以用工具分段去讀）。換成上下文更大的模型後，它會照常直接傳送。',
    'A PDF in this message has too many pages to fit in the estimated context for this model. Only its location was sent. The model can use tools to read it in sections. If you switch to a model with a larger context, the PDF will be sent directly again.'
  ],
  [
    '这条消息是以纯对话发出的，没有给模型任何工具，但它的回应里仍然带了工具调用。纯对话不执行工具调用，这次调用已经丢弃。',
    '這條訊息是以純對話發出的，沒有給模型任何工具，但它的回應裡仍然帶了工具呼叫。純對話不執行工具呼叫，這次呼叫已經丟棄。',
    'This message used plain chat and gave the model no tools, but its response contained a tool call anyway. Tool calls do not run in plain chat. This call was discarded.'
  ],
  ['{0}（服务返回：{1}）', '{0}（服務傳回：{1}）', '{0} (service response: {1})'],
  ['搜索对话', '搜尋對話', 'Search conversations'],
  ['收起或展开侧边栏', '收起或展開側邊欄', 'Collapse or expand sidebar'],
  ['重新发送', '重新傳送', 'Send again'],
  ['没能复制。', '沒能複製。', 'Could not copy.'],
  ['修改这条消息', '修改這則訊息', 'Edit this message'],
  [
    '发送后，原来的回答和后面的 {0} 轮对话都会移除，模型从这里重新回答。已经做过的事不会撤销，比如改过的文件、运行过的命令。',
    '傳送後，原來的回答和後面的 {0} 輪對話都會移除，模型從這裡重新回答。已經做過的事不會復原，例如改過的檔案、執行過的指令。',
    'Once sent, the old answer and the later turns ({0}) are removed, and the model answers again from here. Things already done, such as changed files and commands that ran, are not undone.'
  ],
  [
    '发送后，模型重新回答这条消息，原来的回答会被换掉。已经做过的事不会撤销，比如改过的文件、运行过的命令。',
    '傳送後，模型會重新回答這則訊息，原來的回答會被換掉。已經做過的事不會復原，例如改過的檔案、執行過的指令。',
    'Once sent, the model answers this message again, and the old answer is replaced. Things already done, such as changed files and commands that ran, are not undone.'
  ],
  ['确认重新发送', '確認重新傳送', 'Confirm sending again'],
  [
    '重新发送会移除后面的 {0} 轮对话，已经做过的事不会撤销，比如改过的文件、运行过的命令。',
    '重新傳送會移除後面的 {0} 輪對話，已經做過的事不會復原，例如改過的檔案、執行過的指令。',
    'Sending again removes the later turns ({0}). Things already done, such as changed files and commands that ran, are not undone.'
  ],
  ['这条消息没有重新发送', '這則訊息沒有重新傳送', 'The message was not sent again'],
  [
    '这条消息和你看到的不一样了（可能刚改过或删掉了），没有重新发送。',
    '這則訊息和你看到的不一樣了（可能剛改過或刪掉了），沒有重新傳送。',
    'This message is no longer what you saw (it may have just been changed or deleted), so it was not sent again.'
  ],
  ['这条消息已经压缩进摘要，不能再修改或重新发送。', '這則訊息已經壓縮進摘要，不能再修改或重新傳送。', 'This message is part of a summary now and can no longer be edited or sent again.'],
  // 插话: what the person sends into a conversation at work (main/interjections.ts, Waiting.tsx).
  ['已经有 {0} 条消息在等模型了，等它看到一些再发。', '已經有 {0} 則訊息在等模型了，等它看到一些再傳送。', '{0} messages are already waiting for the model. Send more once it has read some.'],
  [
    '等着的消息里已经带了不少文件，加上这条就超过 {0} 个了。等模型看到一些再发。',
    '等著的訊息裡已經帶了不少檔案，加上這則就超過 {0} 個了。等模型看到一些再傳送。',
    'The waiting messages already carry files, and this one would bring them past {0}. Send it once the model has read some.'
  ],
  ['等着交给模型的话', '等著交給模型的話', 'Messages waiting for the model'],
  ['等模型做完这一步就交给它', '等模型做完這一步就交給它', 'Goes to the model after this step'],
  ['已换模型：这一轮结束后发给新选的模型', '已換模型：這一輪結束後傳給新選的模型', 'Model changed: goes to the newly picked model after this turn'],
  [
    '模型正在工作。这些话排在这里，等它做完手上这一步（正在跑的工具调用结束）就一起交给它，它会接着往下做。这一轮自己正常结束、你正看着这个对话时还没交出去的，会在结束后当作新消息发出；按了停止或出错时就留在这里，由你决定发不发。中途换了模型的话，这些话不会交给正在工作的模型，而是等这一轮结束后发给新选的模型。想让它马上看到，点“立即发送”。',
    '模型正在工作。這些話排在這裡，等它做完手上這一步（正在執行的工具呼叫結束）就一起交給它，它會接著往下做。這一輪自己正常結束、你正看著這個對話時還沒交出去的，會在結束後當作新訊息傳送；按了停止或出錯時就留在這裡，由你決定要不要傳送。中途換了模型的話，這些話不會交給正在工作的模型，而是等這一輪結束後傳給新選的模型。想讓它馬上看到，點「立即傳送」。',
    'The model is at work. These messages wait here and go to it together once it has finished the step it is on (once the running tool calls are done); it then carries on. What has not reached it when the turn ends by itself, while you are looking at this conversation, is sent as a new message right after; after a stop or an error it stays here, and you decide whether to send it. If you picked another model meanwhile, they are not given to the model at work: they go to the newly picked one once this turn is over. To have it read them right away, press "Send now".'
  ],
  ['这个对话正在工作。', '這個對話正在工作。', 'This conversation is at work.'],
  ['没有收回', '沒有收回', 'Not taken back'],
  [
    '一条消息最多带 {0} 个文件。输入框里已经有 {1} 个，要收回的还带着 {2} 个，放不下。先把输入框里的发出去，或者去掉几个文件，再收回。',
    '一條訊息最多帶 {0} 個檔案。輸入框裡已經有 {1} 個，要收回的還帶著 {2} 個，放不下。先把輸入框裡的傳送出去，或者移除幾個檔案，再收回。',
    'A message can include up to {0} files. The message box already holds {1}, and what you are taking back brings {2} more. Send what is in the box, or remove some files, then take it back.'
  ],
  [
    '这些话一共带着 {0} 个文件，输入框最多放 {1} 个，放不下。可以一条一条收回，或者点“发送”，会分成几条发。',
    '這些話一共帶著 {0} 個檔案，輸入框最多放 {1} 個，放不下。可以一則一則收回，或者點「傳送」，會分成幾則傳送。',
    'These messages carry {0} files together, and the message box holds up to {1}. Take them back one at a time, or press "Send": they then go as several messages.'
  ],
  [
    '文件一共 {0} 个，一条消息最多带 {1} 个。会分成几条，按顺序发；这次发不完的还留在这里。',
    '檔案一共 {0} 個，一則訊息最多帶 {1} 個。會分成幾則，按順序傳送；這次傳不完的還留在這裡。',
    '{0} files in all, and a message can include up to {1}. They go as several messages, in order; what does not go this time stays here.'
  ],
  ['这些话还留在输入框上面。{0}', '這些話還留在輸入框上面。{0}', 'Your messages are still here, above the message box. {0}'],
  ['这些话还留在那个对话里。{0}', '這些話還留在那個對話裡。{0}', 'Your messages are still in that conversation. {0}'],
  ['有 {0} 个文件放不下', '有 {0} 個檔案放不下', '{0} files did not fit'],
  ['有一个文件放不下', '有一個檔案放不下', 'One file did not fit'],
  ['一条消息最多带 {0} 个文件。没有留在输入框里的：{1}', '一條訊息最多帶 {0} 個檔案。沒有留在輸入框裡的：{1}', 'A message can include up to {0} files. Not kept in the message box: {1}'],
  ['收回', '收回', 'Take back'],
  ['收回这条，放回输入框', '收回這則，放回輸入框', 'Take this one back into the message box'],
  ['全部收回', '全部收回', 'Take all back'],
  ['全部收回，放回输入框', '全部收回，放回輸入框', 'Take them all back into the message box'],
  ['这些话还没有发出', '這些話還沒有傳送', 'Not sent yet'],
  [
    '这一轮已经结束或停止，这些话没有交给模型。可以现在发送，或者收回到输入框。',
    '這一輪已經結束或停止，這些話沒有交給模型。可以現在傳送，或者收回到輸入框。',
    'The turn has ended or was stopped, and the model never got these. Send them now, or take them back into the message box.'
  ],
  ['（只有文件）', '（只有檔案）', '(files only)'],
  ['正在工作，可以插话：模型做完这一步就会看到', '正在工作，可以插話：模型做完這一步就會看到', 'Working. You can add a message: the model reads it after this step'],
  ['已换模型：现在插话，这一轮结束后发给新选的模型', '已換模型：現在插話，這一輪結束後傳給新選的模型', 'Model changed: a message added now goes to the newly picked model after this turn'],
  ['插话（{0}）：模型做完这一步就会看到', '插話（{0}）：模型做完這一步就會看到', 'Add a message ({0}): the model reads it after this step'],
  ['插话（{0}）：已换模型，这一轮结束后发给新选的模型', '插話（{0}）：已換模型，這一輪結束後傳給新選的模型', 'Add a message ({0}): model changed, it goes to the newly picked model after this turn'],
  ['带 Skill 的消息要等这一轮结束再发', '帶 Skill 的訊息要等這一輪結束再傳送', 'A message with a Skill has to wait until this turn is over'],
  ['插话', '插話', 'Mid-turn'],
  [
    '这条是在模型工作途中发的，已经加进对话：模型的下一次请求就会读到它。',
    '這則是在模型工作途中傳送的，已經加進對話：模型的下一次請求就會讀到它。',
    'Sent while the model was at work and added to the conversation: the model’s next request reads it.'
  ],
  ['这句话没有排上', '這句話沒有排上', 'Your message was not queued'],
  ['{0} 你写的内容放回输入框了。', '{0} 你寫的內容放回輸入框了。', '{0} Your text is back in the message box.'],
  // 立即发送: what waits goes to the model at once, which is cut short in what it is at.
  ['立即发送', '立即傳送', 'Send now'],
  [
    '不等这一步做完，现在就交给模型：它正在想或正在写的内容会被打断，已经写出的部分留在对话里，然后它带着这些话接着做。',
    '不等這一步做完，現在就交給模型：它正在想或正在寫的內容會被打斷，已經寫出的部分留在對話裡，然後它帶著這些話接著做。',
    'Hand these to the model now instead of after this step: what it is thinking or writing is cut short, what it has written so far stays in the conversation, and it carries on with your messages.'
  ],
  [
    '现在没法立即交给模型：它正在执行工具、在等你回答询问、正在压缩上下文，或者这个对话换了模型。这些话仍然排着。',
    '現在沒辦法立即交給模型：它正在執行工具、在等你回答詢問、正在壓縮上下文，或者這個對話換了模型。這些話仍然排著。',
    'These cannot go to the model right now: it is running a tool, waiting for your answer to a question, or compacting the context, or you picked another model for this conversation. They stay queued.'
  ],
  ['没能立即发送', '沒能立即傳送', 'Not sent right away'],
  [
    '模型这会儿没有在想或在写，或者这个对话换了模型。这些话仍然排着。',
    '模型這會兒沒有在想或在寫，或者這個對話換了模型。這些話仍然排著。',
    'The model is not thinking or writing just now, or you picked another model for this conversation. Your messages stay queued.'
  ],
  // What was left in a conversation the person is not in: a notice in the corner, which opens it and does no more.
  ['有几句话还没有发出', '有幾句話還沒有傳送', 'Some messages were not sent'],
  [
    '{0}的工作结束了，你途中发的话还没有交给模型。打开它，可以发送或收回。',
    '{0}的工作結束了，你途中傳送的話還沒有交給模型。開啟它，可以傳送或收回。',
    '{0} has finished working, and what you sent meanwhile has not reached the model. Open it to send your messages or take them back.'
  ]
] as const
