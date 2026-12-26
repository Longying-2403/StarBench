// Interface copy in Simplified Chinese, Traditional Chinese (Taiwan), and English.
export const usage = [
  ['会话统计', '對話統計', 'Conversation statistics'],
  ['{0} 轮 {1} 步', '{0} 輪 {1} 步', 'Turns: {0} · Steps: {1}'],
  ['模型用时', '模型耗時', 'Model time'],
  ['工具调用用时', '工具呼叫耗時', 'Tool time'],
  ['首 token 平均', '首個 token 的平均等待時間', 'Average time to first token'],
  ['输出速度', '輸出速度', 'Output speed'],
  ['上下文压缩', '上下文壓縮', 'Context compaction'],
  ['{0} 次', '{0} 次', '{0}×'],
  [
    '这个对话在开始统计之前就有了，数字从那之后算起。',
    '這個對話在開始統計之前就有了，數字從那之後算起。',
    'This conversation predates usage tracking. Figures start when tracking began.'
  ],
  ['Token 用量', 'Token 使用量', 'Token usage'],
  ['缓存命中', '快取命中', 'Cache hits'],
  ['未缓存输入', '未快取輸入', 'Uncached input'],
  ['输入', '輸入', 'Input'],
  ['缓存读取', '快取讀取', 'Cache reads'],
  ['缓存写入', '快取寫入', 'Cache writes'],
  ['输出', '輸出', 'Output'],
  ['其中思考', '其中用於推理', 'Of which reasoning'],
  ['这个模型服务没有报告用量。', '這個模型服務沒有報告使用量。', 'This model service did not report usage.'],
  ['这个模型服务不报告缓存。', '這個模型服務不會回報快取用量。', 'This model service does not report cache usage.'],
  ['总量是手动填写的。', '總量是手動填寫的。', 'The total was entered manually.'],
  ['总量由模型服务报告。', '總量由模型服務報告。', 'The model service reported the total.'],
  [
    '总量来自应用内置的常见模型表。',
    '總量來自應用程式內建的常見模型表。',
    'The total comes from StarBench’s built-in list of common models.'
  ],
  ['对话消息', '對話訊息', 'Conversation messages'],
  ['思考', '思考', 'Reasoning'],
  ['思考和搜索内容', '思考和搜尋內容', 'Reasoning and search'],
  ['压缩摘要', '壓縮摘要', 'Compaction summary'],
  ['工具调用和结果', '工具呼叫和結果', 'Tool calls and results'],
  ['内置工具', '內建工具', 'Built-in tools'],
  ['插件工具', '外掛程式工具', 'Plugin tools'],
  ['MCP 工具', 'MCP 工具', 'MCP tools'],
  ['系统提示词', '系統提示詞', 'System instructions'],
  ['自定义提示词', '自訂提示詞', 'Custom prompt'],
  ['Skills 列表', 'Skills 清單', 'Skills list'],
  ['自动压缩已关闭', '自動壓縮已關閉', 'Automatic compaction is off'],
  [
    '不知道上下文长度，不会自动压缩',
    '不知道上下文長度，不會自動壓縮',
    'Context length unknown. Automatic compaction is unavailable'
  ],
  ['到 {0}% 时自动压缩', '到 {0}% 時自動壓縮', 'Automatically compact at {0}%'],
  ['超过 {0} 时自动压缩', '超過 {0} 時自動壓縮', 'Automatically compact above {0}'],
  ['写成 128K、1M 或 32768 这样的数字。', '寫成 128K、1M 或 32768 這樣的數字。', 'Enter a number such as 128K, 1M, or 32768.'],
  ['上下文', '上下文', 'Context'],
  ['已用 {0}', '已用 {0}', '{0} used'],
  ['剩余空间', '剩餘空間', 'Space remaining'],
  [
    '各部分按文字长度估算，合计与模型服务报告的用量一致。',
    '各部分按文字長度估算，合計與模型服務報告的使用量一致。',
    'Each part is estimated from text length. The total matches usage reported by the model service.'
  ],
  [
    '模型服务没有报告用量，全部按文字长度估算。',
    '模型服務沒有報告使用量，全部按文字長度估算。',
    'The model service did not report usage. All figures are estimated from text length.'
  ],
  [
    ' “思考”是报告的用量里超出文字的部分：随回复一起带回去的思考。',
    ' 「思考」是報告的使用量裡超出文字的部分：隨回覆一起帶回去的思考。',
    ' “Reasoning” is the usage beyond the visible text: reasoning sent back with the answer.'
  ],
  [
    ' “思考和搜索内容”是报告的用量里超出文字的部分：随回复一起带回去的思考，和联网搜索找到的内容。',
    ' 「思考和搜尋內容」是報告的使用量裡超出文字的部分：隨回覆一起帶回去的思考，和連網搜尋找到的內容。',
    ' “Reasoning and search” is the usage beyond the visible text: reasoning sent back with the answer, and what web searches found.'
  ],
  [
    ' 百分比是各部分占已用的比例。',
    ' 百分比是各部分佔已用的比例。',
    ' Percentages show each part’s share of the space used.'
  ],
  ['下一次请求之后会显示。', '下一次請求之後會顯示。', 'Available after the next request.'],
  [
    '不知道这个模型的上下文长度，所以算不出占了多少。',
    '不知道這個模型的上下文長度，所以算不出佔了多少。',
    'The model’s context length is unknown, so the percentage used cannot be calculated.'
  ],
  ['修改', '修改', 'Change'],
  ['填写', '填寫', 'Enter'],
  ['清除', '清除', 'Clear'],
  ['例如 128K', '例如 128K', 'e.g. 128K'],
  ['这个模型的上下文长度', '這個模型的上下文長度', 'Context length for this model'],
  [
    '本地模型的上下文长度是在模型服务那边设置的，这里填它实际的数值。',
    '本地模型的上下文長度是在模型服務那邊設定的，這裡填它實際的數值。',
    'Local models have their context length set on the model service. Enter its actual value here.'
  ],
  ['立即压缩', '立即壓縮', 'Compact now'],
  ['会话统计：{0}', '對話統計：{0}', 'Conversation statistics: {0}'],
  ['Token 用量：{0}', 'Token 使用量：{0}', 'Token usage: {0}'],
  ['改动的行数', '變更的行數', 'Lines changed'],
  ['改动的行数：增加 {0}，删除 {1}', '變更的行數：增加 {0}，刪除 {1}', 'Lines changed: {0} added, {1} removed'],
  [
    '只算模型写入和编辑的文件，不含命令、插件和 MCP 改的。',
    '只算模型寫入和編輯的檔案，不含命令、外掛程式和 MCP 改的。',
    'Counts files the model wrote or edited, not changes made by commands, plugins, or MCP tools.'
  ],
  ['新文件', '新檔案', 'New file'],
  ['空文件。', '空檔案。', 'Empty file.'],
  ['现在没有改动。', '目前沒有變更。', 'No changes right now.'],
  ['复制删掉的行', '複製刪除的行', 'Copy removed lines'],
  [
    '+{0} −{1} 只有行数，没有留下内容：这个文件改动太多。',
    '+{0} −{1} 只有行數，沒有留下內容：這個檔案變更太多。',
    '+{0} −{1} counted, lines not kept: too much of this file changed.'
  ],
  [
    '+{0} −{1} 只有行数，没有留下内容：这个对话的改动太多。',
    '+{0} −{1} 只有行數，沒有留下內容：這個對話的變更太多。',
    '+{0} −{1} counted, lines not kept: too much changed in this conversation.'
  ],
  [
    '+{0} −{1} 只有行数，没有留下内容：写入前的文件不是 UTF-8 文字。',
    '+{0} −{1} 只有行數，沒有留下內容：寫入前的檔案不是 UTF-8 文字。',
    '+{0} −{1} counted, lines not kept: the file was not UTF-8 text before it was written.'
  ],
  ['+{0} −{1} 只有行数：存下来的内容坏了，读不出来。', '+{0} −{1} 只有行數：存下來的內容壞了，讀不出來。', '+{0} −{1} counted: the saved lines are damaged and cannot be read.'],
  [
    '写入前的文件太大或读不到，下面整份都算新的。',
    '寫入前的檔案太大或讀不到，下面整份都算新的。',
    'The file was too large or could not be read before it was written, so all of it counts as new.'
  ],
  [
    '这中间文件还有别的改动，比如命令或你自己改的，不算在内。下面是对话之后的改动。',
    '這中間檔案還有其他變更，例如命令或你自己改的，不算在內。下面是對話之後的變更。',
    'In between, the file also changed in other ways, such as by a command or by you. That is not counted. Below is what the conversation changed after that.'
  ],
  ['下面是再往后的改动。', '下面是再往後的變更。', 'Later changes are below.'],
  ['（前面还有 {0} 个字符）…', '（前面還有 {0} 個字元）…', '({0} characters before this) …'],
  ['…（后面还有 {0} 个字符）', '…（後面還有 {0} 個字元）', '… ({0} more characters)'],
  ['再显示 {0} 行，还有 {1} 行', '再顯示 {0} 行，還有 {1} 行', 'Show {0} more lines of {1} left'],
  [
    ' 被盖掉的旧内容也在这里，随对话保存，删掉对话才没有。',
    ' 被覆蓋的舊內容也在這裡，隨對話儲存，刪除對話才會消失。',
    ' Old content that was overwritten is here too. It is saved with the conversation until you delete the conversation.'
  ],
  [' 这个对话更早的改动没有算进来。', ' 這個對話更早的變更沒有算進來。', ' Earlier changes in this conversation are not included.'],
  [' · 缓存命中 {0}', ' · 快取命中 {0}', ' · cache hits {0}'],
  ['上下文已用 {0}', '上下文已用 {0}', 'Context used: {0}'],
  ['上下文已用：{0}', '上下文已用：{0}', 'Context used: {0}'],
  ['今天', '今天', 'Today'],
  ['本月', '本月', 'This month'],
  ['近 30 天', '近 30 天', 'Last 30 days'],
  ['近半年每天的 token 用量', '近半年每天的 token 用量', 'Tokens per day, last six months'],
  ['{0} token · {1} 次请求', '{0} token · {1} 次請求', 'Tokens: {0} · Requests: {1}'],
  ['没有用量', '沒有用量', 'No usage'],
  ['少', '少', 'Less'],
  ['多', '多', 'More'],
  ['活跃天数', '活躍天數', 'Active days'],
  ['有用量的天数', '有用量的天數', 'Days with usage'],
  ['活跃日平均', '活躍日平均', 'Average per active day'],
  ['平均 token', '平均 token', 'Average tokens'],
  ['用得最多的一天', '用得最多的一天', 'Busiest day'],
  ['连续使用天数', '連續使用天數', 'Current streak (days)'],
  ['最长 {0} 天', '最長 {0} 天', 'Longest: {0}'],
  ['填一个大于 0 的金额，例如 5 或 10.5。', '填一個大於 0 的金額，例如 5 或 10.5。', 'Enter an amount above 0, such as 5 or 10.5.'],
  ['充值 {0}', '儲值 {0}', 'Topped up: {0}'],
  ['赠送 {0}', '贈送 {0}', 'Promotional: {0}'],
  [
    '余额不足：DeepSeek 已经不接受调用，充值之后才能继续。',
    '餘額不足：DeepSeek 已經不接受呼叫，儲值之後才能繼續。',
    'Insufficient balance. DeepSeek will not accept requests until you top up.'
  ],
  ['低于你设的提醒线 {0}。', '低於你設的提醒線 {0}。', 'Below your alert threshold of {0}.'],
  ['账单', '帳單', 'Billing'],
  ['余额低于', '餘額低於', 'Balance below'],
  ['不提醒', '不提醒', 'No alert'],
  ['余额低于多少时提醒，单位 {0}', '餘額低於多少時提醒，單位 {0}', 'Balance alert threshold in {0}'],
  ['时提醒一次', '時提醒一次', '— notify once'],
  ['不再提醒', '不再提醒', 'Turn off alerts'],
  [
    '其中 {0} 次服务没有报告用量，没有算进 token 数。',
    '其中 {0} 次服務沒有報告使用量，沒有算進 token 數。',
    'Requests without a usage report: {0}. Tokens from such requests are excluded.'
  ],
  ['其中思考 {0}', '其中思考 {0}', 'Of which reasoning: {0}'],
  ['查看用量', '查看使用量', 'View usage'],
  [
    '以前的用量记录现在读不到，下面只有这次启动后的用量。读到后会自动合并，在那之前不能改这里的设置，也不能清空。',
    '以前的使用量紀錄現在讀不到，下面只有這次啟動後的使用量。讀到後會自動合併，在那之前不能改這裡的設定，也不能清除。',
    'Older usage records cannot be read right now. Only usage since startup is shown below. It will be merged automatically when readable. Until then, you cannot change these settings or clear the records.'
  ],
  ['查询 DeepSeek 余额', '查詢 DeepSeek 餘額', 'Check DeepSeek balance'],
  [
    '用「模型」中的 API Key 向 DeepSeek 查询余额。打开这一页和每轮 DeepSeek 对话结束后会自动查询（每分钟最多一次），也可手动刷新。',
    '使用「模型」中的 API Key 向 DeepSeek 查詢餘額。開啟此頁面時和每輪 DeepSeek 對話結束後會自動查詢（每分鐘最多一次），也可手動重新整理。',
    'Use the API key in Models to check your DeepSeek balance. Checks run automatically when you open this page and after each DeepSeek conversation turn, at most once a minute. You can also refresh manually.'
  ],
  [
    '“通用”里的“统计用量和上下文”关着，现在不会记下新的用量。打开它之后，从那时起的请求才会算进来。',
    '「一般」裡的「統計使用量和上下文」關著，現在不會記下新的使用量。開啟它之後，從那時起的請求才會算進來。',
    '“Track usage and context” is off under General, so new usage is not recorded. When you turn it on, requests will count from that point forward.'
  ],
  ['统计的时间段', '統計的時間段', 'Usage period'],
  ['服务 · 模型', '服務 · 模型', 'Service · Model'],
  ['请求', '請求', 'Requests'],
  ['输入（缓存命中）', '輸入（快取命中）', 'Input (cache hits)'],
  ['服务自己的用量页面', '服務自己的使用量頁面', 'Service’s usage page'],
  ['这段时间还没有记录。', '這段時間還沒有紀錄。', 'No records for this period.'],
  [
    'ChatGPT 套餐的 token 用量仅供参考，不代表套餐额度。',
    'ChatGPT 方案的 token 使用量僅供參考，不代表方案額度。',
    'ChatGPT token counts are for reference only. They do not indicate your plan allowance.'
  ],
  [
    '记录保留 12 个月，最早一条为 {0}。',
    '紀錄保留 12 個月，最早一筆為 {0}。',
    'Records are kept for 12 months. The earliest record is from {0}.'
  ],
  ['记录保留 12 个月。', '紀錄保留 12 個月。', 'Records are kept for 12 months.'],
  [
    '只统计 StarBench 的请求（含起标题和压缩），不折算费用。{0}',
    '只統計 StarBench 的請求（含產生標題和壓縮），不換算費用。{0}',
    'Only StarBench requests are counted, including title generation and compaction. Costs are not estimated. {0}'
  ],
  ['再按一次清空', '再按一次清除', 'Click again to clear'],
  ['清空记录', '清除紀錄', 'Clear records'],
  ['0 秒', '0 秒', '0 s'],
  ['{0} 毫秒', '{0} 毫秒', '{0} ms'],
  ['{0} 分 {1} 秒', '{0} 分 {1} 秒', '{0} min {1} s'],
  ['{0} 小时 {1} 分', '{0} 小時 {1} 分', '{0} h {1} min'],
  ['{0}月{1}日', '{0}月{1}日', '{0}/{1}'],
  ['{0}年{1}', '{0}年{1}', '{1}/{0}'],
  ['刚刚', '剛剛', 'Just now'],
  ['{0} 分钟前', '{0} 分鐘前', '{0} minutes ago'],
  ['今天 {0}', '今天 {0}', 'Today {0}'],
  ['昨天 {0}', '昨天 {0}', 'Yesterday {0}'],
  ['{0} 天前', '{0} 天前', '{0} days ago']
] as const
