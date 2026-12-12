// Interface copy in Simplified Chinese, Traditional Chinese (Taiwan), and English.
export const files = [
  ['文件写入中断，已保留恢复副本', '檔案寫入中斷，已保留復原副本', 'File write interrupted. A recovery copy is available.'],
  ['恢复文件夹里的 destination.txt 记录了文件位置。original 是写入前的完整内容，new-content 是新建文件的完整内容。请先核对，再把需要的内容复制回去。恢复后可以删除这份副本。', '復原資料夾裡的 destination.txt 記錄了檔案位置。original 是寫入前的完整內容，new-content 是新建檔案的完整內容。請先核對，再把需要的內容複製回去。復原後可以刪除這份副本。', 'In the recovery folder, destination.txt identifies the file. An original file contains the complete previous contents. A new-content file contains the full contents of a new file. Check the destination before copying the contents back. After recovery, you can delete that copy.'],
  ['打开恢复文件夹', '開啟復原資料夾', 'Open recovery folder'],
  ['稍后处理', '稍後處理', 'Later'],
  ['设置文件（settings.json）', '設定檔（settings.json）', 'Settings file (settings.json)'],
  ['插件的设置文件（plugins.json）', '外掛程式的設定檔（plugins.json）', 'Plugin settings file (plugins.json)'],
  [
    '记忆的设置文件（memory 文件夹里的 settings.json）',
    '記憶的設定檔（memory 資料夾裡的 settings.json）',
    'Memory settings file (settings.json in the memory folder)'
  ],
  ['用量记录（usage.json）', '使用量紀錄（usage.json）', 'Usage records (usage.json)'],
  ['检查更新的记录（updates.json）', '檢查更新的紀錄（updates.json）', 'Update check records (updates.json)'],
  ['MCP 的设置文件（mcp.json）', 'MCP 的設定檔（mcp.json）', 'MCP settings file (mcp.json)'],
  [
    '可能正被别的程序占用，比如杀毒、备份或同步软件',
    '可能正被別的程式佔用，比如防毒、備份或同步軟體',
    'Another program such as antivirus, backup, or sync software may be using it'
  ],
  ['没有保存：', '沒有儲存：', 'Not saved: '],
  [
    '{0}{1}现在用不了，{2}。原来的内容没有变，请稍后再试。',
    '{0}{1}現在用不了，{2}。原本的內容沒有變，請稍後重試。',
    '{0}{1} is unavailable right now. {2}. The original contents are intact. Try again later.'
  ],
  [
    '{0}现在读不到，{1}。里面的内容没有变。{2}',
    '{0}現在讀不到，{1}。裡面的內容沒有變。{2}',
    '{0} cannot be read right now. {1}. Its contents are intact.{2}'
  ],
  [
    '{0}坏了，原来的内容又没能另存，所以没有改动它：{1}',
    '{0}壞了，原本的內容又沒能另存，所以沒有改動它：{1}',
    '{0} is damaged and its original contents could not be saved separately, so it was left untouched: {1}'
  ],
  [
    '这个对话还在，只是它的文件暂时打不开，{0}。文件没有改动，请稍后再试。',
    '這個對話還在，只是它的檔案暫時無法開啟，{0}。檔案沒有改動，請稍後重試。',
    'This conversation is still here, but its file cannot be opened right now. {0}. The file has not been changed. Try again later.'
  ],
  [
    '对话暂时读不到，读到后会自动列出来。',
    '對話暫時讀不到，讀到後會自動列出來。',
    'Conversations are temporarily unreadable. They will be listed automatically when readable.'
  ],
  ['消息没有发送。', '訊息沒有傳送。', 'Your message was not sent.'],
  [
    '这个对话的文件坏了，读不出里面的内容。文件没有改动，还在应用数据文件夹的 sessions 里。',
    '這個對話的檔案壞了，讀不出裡面的內容。檔案沒有改動，還在應用程式資料目錄的 sessions 裡。',
    'This conversation file is damaged and cannot be read. It is untouched and remains under sessions in the app data folder.'
  ],
  [
    '这条记忆没有改动：要把它改成「仅本地」，应用得先在一个文件里记下来（memory 文件夹里的 tightened.json），这个文件现在用不了，{0}。请稍后再试。',
    '這條記憶沒有改動：要把它改成「僅本地」，應用程式得先在一個檔案裡記下來（memory 資料夾裡的 tightened.json），這個檔案現在用不了，{0}。請稍後重試。',
    'This memory was not changed. Before a memory is changed to Local only, StarBench records that in a file (tightened.json in the memory folder), and that file is unavailable right now. {0}. Try again later.'
  ],
  [
    '这条记忆还在，只是它的文件暂时打不开，{0}。文件没有改动，请稍后再试。',
    '這條記憶還在，只是它的檔案暫時無法開啟，{0}。檔案沒有改動，請稍後重試。',
    'This memory is still here, but its file cannot be opened right now. {0}. The file has not been changed. Try again later.'
  ],
  [
    '要移过去的地方已经有一个同名的文件，这次没有移动。请在记忆页看一下全局和工作区两边的记忆，处理掉重名的再试。',
    '要移過去的地方已經有一個同名的檔案，這次沒有移動。請在記憶頁看一下全域和工作區兩邊的記憶，解決重名問題後再試。',
    'A file with the same name already exists at the destination. Nothing was moved. Check both global and workspace memories on the Memory page, resolve the name conflict, then try again.'
  ],
  [
    '这条记忆刚才又被改过，这次没有移动。请看过现在的内容再试。',
    '這條記憶剛才又被改過，這次沒有移動。請確認目前的內容後再試。',
    'This memory changed again before it could be moved. Nothing was moved. Review its current contents and try again.'
  ],
  ['插件还没有启动', '外掛程式還沒有啟動', 'Plugins have not started'],
  ['记忆按关闭处理', '記憶按關閉處理', 'Memory is treated as off'],
  [
    '新的用量先记在内存里，之后再和以前的合并',
    '新的使用量先記在記憶體中，之後再和以前的合併',
    'New usage is being held in RAM until it can be merged with earlier records'
  ],
  ['MCP 服务器还没有连接', 'MCP 伺服器還沒有連線', 'MCP servers have not connected'],
  ['对话还没有列出来', '對話還沒有列出來', 'Conversations have not been listed yet'],
  ['列表里少了 {0} 个对话', '清單裡少了 {0} 個對話', 'Conversations missing from the list: {0}'],
  ['有文件暂时读不到', '有檔案暫時讀不到', 'Some files are temporarily unreadable'],
  [
    '{0}。StarBench 会一直重试，读到后自动恢复。在那之前：\n{1}',
    '{0}。StarBench 會一直重試，讀到後自動恢復。在那之前：\n{1}',
    '{0}. StarBench will keep trying and recover automatically when the files are readable. Until then:\n{1}'
  ],
  [
    '设置文件坏了，已经换成默认设置。模型服务、API Key 和信任的文件夹等需要重新设置。',
    '設定檔壞了，已經換成預設設定。模型服務、API Key 和信任的資料夾等需要重新設定。',
    'The settings file was damaged. It has been replaced with default settings. Set up your model services, API keys, trusted folders, and other settings again.'
  ],
  [
    '插件的设置文件坏了，插件已经全部停用。需要的插件请重新启用和设置。',
    '外掛程式的設定檔壞了，外掛程式已經全部停用。需要的外掛程式請重新啟用和設定。',
    'The plugin settings file was damaged. All plugins have been disabled. Enable and configure the ones you need again.'
  ],
  [
    '记忆的设置文件坏了，记忆已经关闭，记下的内容还在。重新启用前，请检查每个模型服务能不能用记忆。',
    '記憶的設定檔壞了，記憶已經關閉，記下的內容還在。重新啟用前，請檢查每個模型服務能不能用記憶。',
    'The memory settings file was damaged. Memory has been turned off, but your memories are intact. Check which model services may use memory before enabling it again.'
  ],
  [
    '用量记录坏了，从现在起重新统计。查询余额的开关和提醒金额需要重新设置。',
    '使用量紀錄壞了，從現在起重新統計。查詢餘額的開關和提醒金額需要重新設定。',
    'The usage records were damaged. Tracking starts again now. Set up balance checks and alert amounts again.'
  ],
  [
    '检查更新的记录坏了，自动检查更新已经关闭。',
    '檢查更新的紀錄壞了，自動檢查更新已經關閉。',
    'The update records were damaged. Automatic update checks are off.'
  ],
  [
    '设置文件坏了，已经用之前读到的设置恢复，没有丢东西。',
    '設定檔壞了，已經用之前讀到的設定還原，沒有丟東西。',
    'The settings file was damaged. The last settings read successfully were restored without data loss.'
  ],
  [
    '有文件坏了，原来的内容已另存',
    '有檔案壞了，原本的內容已另存',
    'Damaged file. Original contents saved separately'
  ]
] as const
