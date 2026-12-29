// Interface copy in Simplified Chinese, Traditional Chinese (Taiwan), and English.
export const settings = [
  ['先填写模型 ID。', '先填寫模型 ID。', 'Enter a model ID first.'],
  ['{0} 已经在列表里了。', '{0} 已經在清單裡了。', '{0} is already in the list.'],
  ['已添加并勾选 {0}。', '已新增並勾選 {0}。', 'Added and selected {0}.'],
  ['已移除 {0}。', '已移除 {0}。', 'Removed {0}.'],
  ['全部 {0}', '全部 {0}', 'All {0}'],
  ['全部 ', '全部 ', 'All'],
  ['已勾选 {0}', '已勾選 {0}', 'Selected {0}'],
  ['新 {0}', '新 {0}', 'New {0}'],
  ['返回', '返回', 'Back'],
  ['{0} 的可用模型', '{0} 的可用模型', 'Available models for {0}'],
  ['正在获取模型列表…', '正在取得模型清單…', 'Fetching model list…'],
  ['搜索 {0} 的模型', '搜尋 {0} 的模型', 'Search models from {0}'],
  ['搜索模型', '搜尋模型', 'Search models'],
  ['筛选', '篩選', 'Filter'],
  ['以后新出的也会显示', '以後新出的也會顯示', 'New models will appear here too'],
  ['显示 {0} / {1} 个模型', '顯示 {0} / {1} 個模型', 'Models shown: {0} of {1}'],
  ['显示 {0} 个模型', '顯示 {0} 個模型', 'Models shown: {0}'],
  ['勾选这 {0} 个', '勾選這 {0} 個', 'Select visible models ({0})'],
  ['全不选', '全不選', 'Deselect all'],
  ['取消这 {0} 个', '取消這 {0} 個', 'Deselect visible models ({0})'],
  [
    '下面是上次要到的。',
    '下面是上次要到的。',
    ' The list below is from the last successful request.'
  ],
  [
    '下面是勾过的和手动添加的。',
    '下面是勾過的和手動新增的。',
    ' The list below contains your selections and manually added models.'
  ],
  ['要不到模型列表：{0}。{1}', '要不到模型清單：{0}。{1}', 'Could not get the model list.{1} Reason: {0}'],
  ['{0} 的模型', '{0} 的模型', 'Models from {0}'],
  ['没有匹配的模型', '沒有相符的模型', 'No matching models'],
  [
    '一个都没勾，这个服务不会出现在模型列表里',
    '一個都沒勾，這個服務不會出現在模型清單裡',
    'No models selected. This service will not appear in the model picker'
  ],
  ['服务没有列出模型', '服務沒有列出模型', 'The service did not list any models'],
  ['还没有模型', '還沒有模型', 'No models yet'],
  ['使用中', '使用中', 'In use'],
  ['新', '新', 'New'],
  ['手动添加', '手動新增', 'Added manually'],
  ['要添加的模型 ID', '要新增的模型 ID', 'Model ID to add'],
  ['列表里没有的模型，填 ID 添加', '清單裡沒有的模型，填 ID 新增', 'Enter the ID of a model missing from the list'],
  ['添加', '新增', 'Add'],
  ['没有保存：{0}', '沒有儲存：{0}', 'Changes were not saved: {0}'],
  [
    'DeepSeek 不认这个 API key，或者还没有填。到“模型”里检查一下。',
    'DeepSeek 不認這個 API key，或者還沒有填。到「模型」裡檢查一下。',
    'DeepSeek did not recognize the API key, or none was entered. Check it under Models.'
  ],
  ['连不上 DeepSeek，稍后再试。', '連不上 DeepSeek，稍後重試。', 'Could not connect to DeepSeek. Try again later.'],
  [
    'DeepSeek 这次没有给出余额，稍后再试。',
    'DeepSeek 這次沒有給出餘額，稍後重試。',
    'DeepSeek did not return a balance. Try again later.'
  ],
  [
    '查得太频繁，DeepSeek 暂时不回答，稍后再试。',
    '查得太頻繁，DeepSeek 暫時不回答，稍後重試。',
    'The balance was checked too often, so DeepSeek is temporarily not responding. Try again later.'
  ],
  [
    '看不懂 DeepSeek 的回答，它可能改了格式。',
    '看不懂 DeepSeek 的回答，它可能改了格式。',
    'Could not read DeepSeek’s response. Its format may have changed.'
  ],
  ['这个服务不提供余额查询。', '這個服務不提供餘額查詢。', 'This service does not offer balance checks.'],
  ['余额查询没有打开。', '餘額查詢沒有開啟。', 'Balance checks are turned off.'],
  ['{0}更新', '{0}更新', 'Updated {0}'],
  ['{0} 余额', '{0} 餘額', '{0} balance'],
  ['充值余额', '儲值餘額', 'Topped-up balance'],
  ['赠送余额', '贈送餘額', 'Promotional balance'],
  ['状态', '狀態', 'Status'],
  ['可以调用', '可以呼叫', 'Requests available'],
  [
    '余额不足，DeepSeek 已不接受调用',
    '餘額不足，DeepSeek 已不接受呼叫',
    'Insufficient balance. DeepSeek is no longer accepting requests'
  ],
  ['提醒线', '提醒線', 'Alert threshold'],
  ['本月在 StarBench', '本月在 StarBench', 'This month in StarBench'],
  ['输入 {0} · 输出 {1}', '輸入 {0} · 輸出 {1}', 'Input {0} · Output {1}'],
  ['正在查询…', '正在查詢…', 'Checking…'],
  ['还没有查到', '還沒有查到', 'No balance available yet'],
  ['刷新', '重新整理', 'Refresh'],
  ['打开用量页', '開啟使用量頁', 'Open usage'],
  ['{0} 余额不足', '{0} 餘額不足', 'Insufficient {0} balance'],
  ['{0} 余额低于提醒线', '{0} 餘額低於提醒線', '{0} balance below alert threshold'],
  ['{0} 余额：{1}{2}', '{0} 餘額：{1}{2}', '{0} balance: {1}{2}'],
  ['，余额不足', '，餘額不足', ', insufficient balance'],
  ['，低于提醒线', '，低於提醒線', ', below alert threshold'],
  ['余额 {0}', '餘額 {0}', 'Balance {0}'],
  ['现在是 {0}，提醒线是 {1}。', '現在是 {0}，提醒線是 {1}。', 'Current balance: {0}. Alert threshold: {1}.'],
  ['去充值', '去儲值', 'Top up'],
  [
    '你在登录页面上选择了不授权，所以没有登录。',
    '你在登入頁面上選擇了不授權，所以沒有登入。',
    'You declined access on the sign-in page, so you were not signed in.'
  ],
  [
    '十分钟内没有等到登录完成，已经停止等待。可以重新开始。',
    '十分鐘內沒有等到登入完成，已經停止等待。可以重新開始。',
    'Sign-in did not finish within ten minutes, so StarBench stopped waiting. You can start again.'
  ],
  [
    '登录没有完成：OpenAI 没有接受这次登录（invalid_grant），自动再试一次之后仍然如此。请再点一次登录；如果还是不行，到 ChatGPT 的设置里断开 StarBench，然后重新登录。',
    '登入沒有完成：OpenAI 沒有接受這次登入（invalid_grant），自動重試一次之後仍然如此。請再點一次登入；如果還是不行，到 ChatGPT 的設定裡中斷與 StarBench 的連線，然後重新登入。',
    'OpenAI rejected this sign-in (invalid_grant), including one automatic retry. Select Sign in again. If it still fails, disconnect StarBench in ChatGPT settings, then sign in again.'
  ],
  ['登录没有完成：{0}', '登入沒有完成：{0}', 'Sign-in did not finish: {0}'],
  [
    '这个账号的这个工作空间已经在列表里了，没有重复添加，这次登录记在了它那一项上。下面显示的就是它。',
    '這個帳號的這個工作區已經在清單裡了，沒有重複新增，這次登入記在了它那一項上。下面顯示的就是它。',
    'This account and workspace are already listed. This sign-in updated the existing entry shown below.'
  ],
  ['已退出登录。', '已登出。', 'Signed out.'],
  [
    '已在这台电脑上退出登录，但没能通知 OpenAI 撤销授权。如果需要，可以到 ChatGPT 的设置里断开 StarBench。',
    '已在這台電腦上登出，但沒能通知 OpenAI 撤銷授權。如果需要，可以到 ChatGPT 的設定裡中斷與 StarBench 的連線。',
    'Signed out on this computer, but StarBench could not ask OpenAI to revoke access. You can disconnect StarBench in ChatGPT settings if needed.'
  ],
  ['正在用 ChatGPT 登录', '正在用 ChatGPT 登入', 'Signing in with ChatGPT'],
  ['正在打开浏览器…', '正在開啟瀏覽器…', 'Opening browser…'],
  [
    '登录页面已经在浏览器里打开。在那里登录并允许 StarBench 使用你的 ChatGPT 套餐，完成后会自动回到这里。',
    '登入頁面已經在瀏覽器裡開啟。在那裡登入並允許 StarBench 使用你的 ChatGPT 方案，完成後會自動回到這裡。',
    'The sign-in page is open in your browser. Sign in there and allow StarBench to use your ChatGPT plan. You will return here automatically when finished.'
  ],
  [
    '浏览器没有打开？复制这个链接，粘贴到浏览器的地址栏：',
    '瀏覽器沒有開啟？複製這個連結，貼上到瀏覽器的位址欄：',
    'Browser didn’t open? Copy this link into your browser’s address bar:'
  ],
  ['登录链接', '登入連結', 'Sign-in link'],
  ['取消', '取消', 'Cancel'],
  ['使用你的 ChatGPT 套餐', '使用你的 ChatGPT 方案', 'Use your ChatGPT plan'],
  [
    '用 ChatGPT 账号登录后，在这里使用 OpenAI 的模型会计入你 ChatGPT 套餐里的额度，不需要 API Key。登录在浏览器里完成，StarBench 不会看到你的密码。',
    '用 ChatGPT 帳號登入後，在這裡使用 OpenAI 的模型會計入你 ChatGPT 方案裡的額度，不需要 API Key。登入在瀏覽器裡完成，StarBench 不會看到你的密碼。',
    'Sign in with ChatGPT to use OpenAI models here against your ChatGPT plan allowance. No API key is needed. You sign in through your browser, so StarBench never sees your password.'
  ],
  ['上次登录的账号：{0}', '上次登入的帳號：{0}', 'Last account used: {0}'],
  [
    '已经登录了 {0} 个账号，它们不受影响。这里可以登录另一个账号，也可以登录同一个账号的另一个工作空间（比如个人套餐和 Team），在 OpenAI 的登录页面上选。',
    '已經登入了 {0} 個帳號，它們不受影響。這裡可以登入另一個帳號，也可以登入同一個帳號的另一個工作區（比如個人方案和 Team），在 OpenAI 的登入頁面上選。',
    'Accounts already signed in: {0}. Each will be unaffected. On the OpenAI sign-in page, you can sign in to another account or choose another workspace for the same account (such as Personal or Team).'
  ],
  ['换一个账号', '換一個帳號', 'Switch account'],
  ['了解更多', '瞭解更多', 'Learn more'],
  ['确认删除？', '確認刪除？', 'Confirm deletion?'],
  ['删除', '刪除', 'Delete'],
  ['ChatGPT 账号', 'ChatGPT 帳號', 'ChatGPT account'],
  ['未启用套餐额度', '未啟用方案額度', 'Plan allowance disabled'],
  [
    '用这个账号发出的请求会计入你的 ChatGPT 套餐额度。{0}',
    '用這個帳號發出的請求會計入你的 ChatGPT 方案額度。{0}',
    'Requests from this account count toward your ChatGPT plan allowance. {0}'
  ],
  [
    '这个账号已经登录，但还没有允许 StarBench 使用它的 ChatGPT 套餐，所以暂时不能用它发消息。',
    '這個帳號已經登入，但還沒有允許 StarBench 使用它的 ChatGPT 方案，所以暫時不能用它發訊息。',
    'This account is signed in, but you have not allowed StarBench to use its ChatGPT plan. It cannot send messages yet.'
  ],
  ['启用套餐额度', '啟用方案額度', 'Enable plan allowance'],
  ['名称', '名稱', 'Name'],
  [
    '显示在模型列表里。同一个邮箱下的个人套餐和 Team 工作空间各是一项，邮箱一样，起个名字方便区分。',
    '顯示在模型清單裡。同一個電子郵件地址下的個人方案和 Team 工作區各是一項，電子郵件地址一樣，起個名稱方便區分。',
    'Shown in the model list. Personal and Team workspaces with the same email have separate entries. Give them names to tell them apart.'
  ],
  ['模型', '模型', 'Model'],
  ['可以留空', '可以留空', 'Optional'],
  [
    '也可以在输入框右下角点模型名，从这个账号可用的模型里选。',
    '也可以在輸入框右下角點模型名，從這個帳號可用的模型裡選。',
    'You can also click the model name at the lower right of the message box to choose a model available to this account.'
  ],
  ['退出登录', '登出', 'Sign out'],
  ['保存', '儲存', 'Save'],
  ['添加文件或 Skill', '新增檔案或 Skill', 'Add files or a Skill'],
  ['添加文件…', '新增檔案…', 'Add files…'],
  [
    '只由你选用的 Skill，模型自己不会调用',
    '只由你選用的 Skill，模型自己不會呼叫',
    'Only you can select this Skill. The model cannot invoke it on its own'
  ],
  [
    '这里写的内容每条消息都会发给“{0}”的模型。它跟着模型服务走：换用别的服务时，用的是那个服务自己的提示词。',
    '這裡寫的內容每條訊息都會傳送給「{0}」的模型。它跟著模型服務走：換用別的服務時，用的是那個服務自己的提示詞。',
    'The text here is sent with every message to models from “{0}”. Each model service has its own prompt. Switching services also switches prompts.'
  ],
  ['自定义系统提示', '自訂系統提示', 'Custom system prompt'],
  [
    '可以留空。写给这个服务的模型的固定要求，例如回答用的语言、代码风格，或者微调模型训练时用的那段系统提示。',
    '可以留空。寫給這個服務的模型的固定要求，例如回答用的語言、程式碼風格，或者微調模型訓練時用的那段系統提示。',
    'Optional. Set instructions for this service’s models, such as response language, coding style, or the system prompt used in fine-tuning.'
  ],
  ['用它替换内置提示', '用它替換內建提示', 'Replace built-in instructions'],
  [
    '模型只会看到你写的内容，后面附上应用补充的几行环境信息（工作文件夹、系统、日期）和 Skill 清单。内置提示里的工作守则、模型名和“用你的语言思考”的要求都不再发送。',
    '模型只會看到你寫的內容，後面附上應用程式補充的幾行環境資訊（工作資料夾、系統、日期）和 Skill 清單。內建提示裡的工作守則、模型名和「用你的語言思考」的要求都不再傳送。',
    'The model sees only what you write, followed by a few environment details (working folder, system, date) and the Skills list. StarBench no longer sends the built-in work rules, model name, or instruction to reason in your language.'
  ],
  [
    '不勾选时，你写的内容加在内置提示后面，两者模型都会看到。',
    '不勾選時，你寫的內容加在內建提示後面，兩者模型都會看到。',
    'When unchecked, your text follows the built-in instructions. The model sees both.'
  ],
  ['{0}从下一条消息开始生效。', '{0}從下一條訊息開始生效。', '{0} Applies from the next message.'],
  ['查看内置提示', '查看內建提示', 'View built-in instructions'],
  ['正在读取…', '正在讀取…', 'Reading…'],
  [
    '尖括号里的内容按每个对话填入。最后一行只在你用中文、日文或韩文提问时发送，让模型用同一种语言写思考过程。',
    '尖括號裡的內容按每個對話填入。最後一行只在你用中文、日文或韓文提問時傳送，讓模型用同一種語言寫思考過程。',
    'Angle brackets mark values filled in for each conversation. The last line is sent only when you ask in Chinese, Japanese, or Korean, so the model writes its reasoning in the same language.'
  ],
  ['{0} 秒', '{0} 秒', '{0} s'],
  ['原话：{0}', '原文：{0}', 'Original: {0}'],
  ['正在测试…', '正在測試…', 'Testing…'],
  ['要不到模型列表', '要不到模型清單', 'Could not fetch model list'],
  ['连上了，要到了模型列表（{0} 个）', '連上了，要到了模型清單（{0} 個）', 'Connected and received the model list ({0})'],
  ['填上模型再测一次，才知道能不能用', '填上模型再測一次，才知道能不能用', 'Enter a model and test again to see if it works'],
  [
    '没有填模型，所以没有测模型能不能回答',
    '沒有填模型，所以沒有測模型能不能回答',
    'No model was entered, so its ability to answer was not tested'
  ],
  ['正在等 {0} 回答…', '正在等 {0} 回答…', 'Waiting for {0} to answer…'],
  ['{0} 没有回答', '{0} 沒有回答', '{0} did not answer'],
  ['{0} 有回应，但没有正常答完', '{0} 有回應，但沒有正常答完', '{0} responded but did not finish normally'],
  ['{0} 有回应，但没有写出文字', '{0} 有回應，但沒有寫出文字', '{0} responded without writing any text'],
  ['{0} 能回答，用了 {1}', '{0} 能回答，用了 {1}', '{0} can answer. Time: {1}'],
  ['测试结果', '測試結果', 'Test result'],
  ['OpenAI 兼容（Chat Completions）', 'OpenAI 相容（Chat Completions）', 'OpenAI compatible (Chat Completions)'],
  [
    'DeepSeek 和大多数兼容 OpenAI 格式的服务都用这种。',
    'DeepSeek 和大多數相容 OpenAI 格式的服務都用這種。',
    'Used by DeepSeek and most OpenAI-compatible services.'
  ],
  [
    'OpenAI 自己的新接口，能返回思考摘要。xAI 也推荐用这种，要联网搜索也得用它。',
    'OpenAI 自己的新介面，能傳回思考摘要。xAI 也建議用這種，要連網搜尋也得用它。',
    'OpenAI’s newer API. It can return reasoning summaries. xAI recommends it too, and web search with xAI requires it.'
  ],
  ['Claude 的接口。', 'Claude 的介面。', 'The API for Claude.'],
  [
    'Google 自己的接口，能用 Google 搜索，能返回思考摘要。',
    'Google 自己的介面，能用 Google 搜尋，能傳回思考摘要。',
    'Google’s native API. It supports Google Search and reasoning summaries.'
  ],
  ['显示在模型列表里的名字', '顯示在模型清單裡的名稱', 'Name shown in the model list'],
  ['接口类型', '介面類型', 'API type'],
  ['接口地址', 'API 位址', 'Endpoint URL'],
  ['常用地址：', '常用位址：', 'Common addresses:'],
  [
    '模型跑在另一台电脑上时，把 localhost 换成那台电脑的地址。模型需要支持工具调用，并且把上下文长度调到 16K 以上（Ollama 默认只有 4K），否则读不了几个文件就会忘记前面的内容。',
    '模型跑在另一台電腦上時，把 localhost 換成那台電腦的位址。模型需要支援工具呼叫，並且把上下文長度調到 16K 以上（Ollama 預設只有 4K），否則讀不了幾個檔案就會忘記前面的內容。',
    'If the model runs on another computer, replace localhost with its address. The model needs tool calling and a context of at least 16K (Ollama defaults to 4K). Otherwise, it may forget earlier content after reading only a few files.'
  ],
  ['地址换了主机，请重新填写', '位址換了主機，請重新填寫', 'The host changed. Enter the key again'],
  ['已保存，留空则不修改', '已儲存，留空則不修改', 'Saved. Leave blank to keep it'],
  ['本地服务一般不用填', '本地服務一般不用填', 'Usually unnecessary for local services'],
  [
    '本机或局域网里的模型服务一般不需要 API Key，可以留空。',
    '本機或區域網路裡的模型服務一般不需要 API Key，可以留空。',
    'Model services on this computer or your local network usually do not need an API key. You can leave this blank.'
  ],
  [
    '使用系统凭据加密后保存在本机，不会写入项目文件。',
    '使用系統認證資訊加密後儲存在本機，不會寫入專案檔案。',
    'Encrypted with your system credentials and saved on this computer, outside project files.'
  ],
  [
    '没有 API Key？点“返回”，可以改用 ChatGPT 套餐登录。',
    '沒有 API Key？點「返回」，可以改用 ChatGPT 方案登入。',
    ' No API key? Select “Back” to sign in with your ChatGPT plan instead.'
  ],
  [
    '这个地址用的是 http://，又不是本机或局域网的 IP 地址，所以不能带着 API Key 保存：Key 会明文经过网络，按名字找到的电脑也可能被同一网络里的其他电脑冒充。请改用 https://；局域网里的服务器可以改填它的 IP 地址。',
    '這個位址使用 http://，又不是本機或區域網路的 IP 位址，因此無法連同 API Key 一起儲存：否則金鑰會以明文經過網路，同一網路上的其他電腦也可能冒充透過名稱找到的主機。請改用 https://。區域網路內的伺服器也可以填入 IP 位址。',
    'This address uses http:// and does not point to this computer or to a local network IP address, so it cannot be saved with an API key. The key would travel in plain text, and another computer on the same network could impersonate a host reached by name. Use https://, or enter the server’s IP address if it is on your local network.'
  ],
  [
    '地址换到了另一个主机。之前保存的 Key 只会发往原来的主机，保存后会被清除；要继续使用，请在上面重新填写。',
    '位址換到了另一個主機。之前儲存的 Key 只會發往原本的主機，儲存後會被清除；要繼續使用，請在上面重新填寫。',
    'The address now uses another host. The saved key can only be sent to the original host and will be cleared when you save. Re-enter it above to continue using it.'
  ],
  [
    '可以先留空：保存之后，在输入框右下角点模型名，就能从这个服务的模型列表里选。',
    '可以先留空：儲存之後，在輸入框右下角點模型名，就能從這個服務的模型清單裡選。',
    'You can leave this blank for now. After saving, click the model name at the lower right of the message box to choose from this service’s model list.'
  ],
  [
    '这个地址不能带着 API Key 测试，原因见上面的说明。',
    '這個位址不能帶著 API Key 測試，原因見上面的說明。',
    'This address cannot be tested with an API key. See the explanation above.'
  ],
  [
    '用现在填的内容测试，不用先保存。填了模型时会发一句很短的话，用掉一点 token。',
    '用現在填的內容測試，不用先儲存。填了模型時會發一句很短的話，用掉一點 token。',
    'Test the values entered here without saving. If you entered a model, the test sends a short message and uses a few tokens.'
  ],
  ['测试中…', '測試中…', 'Testing…'],
  ['测试', '測試', 'Test'],
  [
    '这个地址不能带着 API Key 保存，原因见上面的说明。',
    '這個位址不能帶著 API Key 儲存，原因見上面的說明。',
    'This address cannot be saved with an API key. See the explanation above.'
  ],
  ['编辑 {0}', '編輯 {0}', 'Edit {0}'],
  ['添加 {0}', '新增 {0}', 'Add {0}'],
  ['添加本地模型', '新增本地模型', 'Add local model'],
  ['添加其他服务', '新增其他服務', 'Add another service'],
  ['未填 API Key', '未填 API Key', 'No API key'],
  ['未登录', '未登入', 'Not signed in'],
  [
    '可以添加多个模型服务，各用各的 API Key，也可以用 ChatGPT 套餐登录，或者连接本机或局域网里运行的本地模型。用哪个模型，在输入框右下角点模型名切换。',
    '可以新增多個模型服務，各用各的 API Key，也可以用 ChatGPT 方案登入，或者連線本機或區域網路內執行的本地模型。用哪個模型，在輸入框右下角點模型名切換。',
    'Add multiple model services with separate API keys, sign in with a ChatGPT plan, or connect a model running on this computer or the local network. Switch models at the lower right of the message box.'
  ],
  ['{0} 个新模型', '{0} 個新模型', 'New models: {0}'],
  ['尚未选择模型', '尚未選擇模型', 'No model selected'],
  ['ChatGPT 套餐', 'ChatGPT 方案', 'ChatGPT plan'],
  ['要不到模型列表：{0}', '要不到模型清單：{0}', 'Could not fetch model list: {0}'],
  ['可用模型', '可用模型', 'Available models'],
  ['管理', '管理', 'Manage'],
  [
    '用 ChatGPT 账号登录后，在这里使用 OpenAI 的模型会计入你 ChatGPT 套餐里的额度，不需要 API Key。{0}',
    '用 ChatGPT 帳號登入後，在這裡使用 OpenAI 的模型會計入你 ChatGPT 方案裡的額度，不需要 API Key。{0}',
    'Sign in with ChatGPT to use OpenAI models here against your ChatGPT plan allowance, without an API key. {0}'
  ],
  [
    'Skill 是一个文件夹加一份 SKILL.md，用来教模型按某种流程或规范做事。模型平时只看到名字和说明，用得上时才读正文；你也可以在输入框里输入 / 手动选择。',
    'Skill 是一個資料夾加一份 SKILL.md，用來教模型按某種流程或規範做事。模型平時只看到名稱和說明，用得上時才讀正文；你也可以在輸入框裡輸入 / 手動選擇。',
    'A Skill is a folder with a SKILL.md file that teaches the model a workflow or set of rules. Normally the model sees only its name and description. It reads the instructions when needed. You can also type / in the message box to select a Skill.'
  ],
  ['打开 Skills 文件夹', '開啟 Skills 資料夾', 'Open Skills folder'],
  [
    '还没有 Skill。把 Skill 文件夹放进去就能用，不需要重启。',
    '還沒有 Skill。把 Skill 資料夾放進去就能用，不需要重新啟動。',
    'No Skills yet. Add a Skill folder to use it immediately.'
  ],
  ['随应用一起安装的 Skill', '隨應用程式一起安裝的 Skill', 'Skill installed with the app'],
  ['内置', '內建', 'Built-in'],
  ['我的 Skill', '我的 Skill', 'My Skill'],
  ['来自记忆（内置功能）', '來自記憶（內建功能）', 'From Memory (built-in)'],
  ['来自插件 {0}', '來自外掛程式 {0}', 'From plugin {0}'],
  [
    '只由你选用：在输入框里输入 / 或从 + 的“指令”里选，不放进发给模型的 Skills 清单',
    '只由你選用：在輸入框裡輸入 / 或從 + 的「指令」裡選，不放進傳送給模型的 Skills 清單',
    'Only you can select this Skill. Type / in the message box or choose it under + → Instructions. It is omitted from the Skills list sent to the model'
  ],
  [
    '（没有填写说明，模型无法判断何时使用它）',
    '（沒有填寫說明，模型無法判斷何時使用它）',
    '(No description. The model cannot tell when to use this Skill)'
  ],
  ['已停用', '已停用', 'Disabled'],
  ['连接中', '連線中', 'Connecting'],
  [
    'mcp.json 无法加载，文件里的内容没有生效：{0}',
    'mcp.json 無法載入，檔案裡的內容沒有生效：{0}',
    'Could not load mcp.json. Its contents did not take effect: {0}'
  ],
  [
    'MCP 服务器给模型提供现成的工具。配置使用通用的 mcpServers 格式，可以直接粘贴其他应用里的配置。在“每次询问”和“工作区内修改”模式下，每次调用 MCP 工具前都会先问你；在确认框里选了“本次会话不再询问”的那个工具，在那个对话里不再问，重启应用后恢复。在“完全权限”模式下直接执行，不再询问；在“仅可查看”模式下不执行。环境变量和请求头里的值会用系统凭据加密后保存在本机的 mcp.json 里，换电脑或换 Windows 账户后需要重新填写。',
    'MCP 伺服器提供模型可使用的工具。設定採用通用的 mcpServers 格式，可以直接貼上其他應用程式的設定。在「每次詢問」和「工作區內修改」模式下，每次呼叫 MCP 工具前都會先問你；在確認對話方塊中選了「本次對話不再詢問」的那個工具，在那個對話裡不會再問，重新啟動應用程式後恢復。在「完全權限」模式下直接執行，不再詢問；在「僅可查看」模式下不執行。環境變數和請求標頭中的值會用系統認證資訊加密，再儲存在本機的 mcp.json 中。更換電腦或 Windows 帳戶後，必須重新填寫。',
    'MCP servers provide tools to the model. Configuration uses the standard mcpServers format, so you can paste configurations from other apps. In Ask every time and Workspace write, StarBench asks you before each MCP tool call; a tool for which you chose “Don’t ask again” in the approval dialog is not asked about again in that conversation until the app restarts. In Full access MCP tools run without asking; in View only they do not run. Values in environment variables and request headers are encrypted with your system credentials and saved in mcp.json on this computer. Re-enter them if you change computers or Windows accounts.'
  ],
  ['本地进程', '本機處理程序', 'Local process'],
  ['远程服务', '遠端服務', 'Remote service'],
  ['保存并连接', '儲存並連線', 'Save and connect'],
  ['按 Enter 键', '按 Enter 鍵', 'Enter key'],
  ['按 {0} 换行。', '按 {0} 換行。', 'Press {0} for a new line.'],
  ['按 {0} 或点击发送按钮发送。', '按 {0} 或點選「傳送」按鈕來傳送訊息。', 'Press {0} or click Send to send your message.'],
  ['发送消息', '傳送訊息', 'Send message'],
  ['换行', '換行', 'New line'],
  ['统计用量和上下文', '統計使用量和上下文', 'Track usage and context'],
  [
    '在输入框下方显示请求次数、耗时、token 用量、上下文占用和改动的行数。',
    '在輸入框下方顯示請求次數、耗時、token 使用量、上下文使用量和變更的行數。',
    'Show request count, elapsed time, token usage, context usage, and lines changed below the message box.'
  ],
  [
    '统计随对话保存，也会按天汇总到「用量」页。改动的内容也存在对话里，包括被盖掉的旧内容：关掉统计、修改或重新发送消息时仍会留着，删掉对话才没有。',
    '統計資料會隨對話儲存，「使用量」頁也會依日彙整。變更的內容也存在對話裡，包括被覆蓋的舊內容：關掉統計、修改或重新傳送訊息時仍會留著，刪除對話才會消失。',
    'Stats are saved with the conversation and summarized by day on the Usage page. Changed lines are saved with the conversation too, including old content that was overwritten. They stay when you turn this off, edit a message, or send it again, and are gone once you delete the conversation.'
  ],
  ['自动给对话起标题', '自動給對話起標題', 'Automatically title conversations'],
  [
    '首轮结束后，会向当前模型多发一次请求，用首条消息和回复开头生成标题。',
    '第一輪對話結束後，會向目前的模型多送一次請求，根據第一則訊息和回覆的開頭產生標題。',
    'After the first turn, StarBench sends one extra request to the current model to generate a title from your first message and the start of the reply.'
  ],
  ['手动改过的标题会保留。', '手動改過的標題會保留。', 'Titles you edit are kept.'],
  ['压缩模式', '壓縮模式', 'Compaction mode'],
  ['沿用启动设置', '沿用啟動設定', 'Use launch settings'],
  ['决策保真', '決策保真', 'Preserve decisions'],
  ['传统压缩', '傳統壓縮', 'Classic compaction'],
  ['无效的压缩模式。', '無效的壓縮模式。', 'Invalid compaction mode.'],
  ['决策保真会在摘要中保留决策来源和适用条件。选择传统压缩可停用增强功能。', '決策保真會在摘要中保留決策來源和適用條件。選擇傳統壓縮可停用增強功能。', 'Preserve decisions keeps sources and conditions in summaries. Choose Classic compaction to disable enhancements.'],
  ['适用于随后开始的对话轮次和手动压缩，不会重写已有摘要。沿用启动设置时，默认使用传统压缩，环境变量可覆盖。', '適用於隨後開始的對話輪次和手動壓縮，不會重寫已有摘要。沿用啟動設定時，預設使用傳統壓縮，環境變數可覆寫。', 'Applies to subsequent turns and manual compactions. Existing summaries stay unchanged. Launch settings use classic compaction unless overridden by the environment.'],
  ['自动压缩上下文', '自動壓縮上下文', 'Automatically compact context'],
  [
    '上下文快满时，先清理发给模型的旧工具结果，必要时再把较早的对话压成摘要。',
    '上下文快滿時，先從傳給模型的內容中移除舊的工具結果，必要時再將較早的對話整理成摘要。',
    'When context is nearly full, StarBench omits older tool results from requests, then summarizes older messages if needed.'
  ],
  [
    '屏幕上的记录完整保留。关闭后仍可手动压缩，模型服务提示对话过长时也会压缩。',
    '螢幕上的紀錄會完整保留。關閉後仍可手動壓縮，模型服務回報對話過長時也會壓縮。',
    'The full history stays on screen. With this off, you can still compact manually. StarBench also compacts if the model service reports that the conversation is too long.'
  ],
  ['压缩时机', '壓縮時機', 'When to compact'],
  [
    '上下文占用达到此比例时压缩，可设为 {0}% 至 {1}%。',
    '上下文使用量達到這個比例時壓縮，可設為 {0}% 至 {1}%。',
    'Compact when context usage reaches this percentage. Choose a value from {0}% to {1}%.'
  ],
  ['占用达到上下文长度的百分之几时压缩', '佔用達到上下文長度的百分之幾時壓縮', 'Context usage percentage at which to compact'],
  ['填 {0} 到 {1} 之间的数字。', '填 {0} 到 {1} 之間的數字。', 'Enter a number between {0} and {1}.'],
  ['token 上限', 'token 上限', 'Token limit'],
  [
    '超过此 token 数也会压缩。可填 200K，留空不设上限。',
    '超過這個 token 數也會壓縮。可填 200K，留空表示不設上限。',
    'Also compact above this token count. Enter a value such as 200K, or leave blank for no limit.'
  ],
  ['占用超过多少 token 就压缩', '佔用超過多少 token 就壓縮', 'Token usage at which to compact'],
  ['不设', '不設', 'No limit'],
  [
    '写成 200K、1M 这样的数字，最少 {0}。',
    '寫成 200K、1M 這樣的數字，最少 {0}。',
    'Enter a number such as 200K or 1M, at least {0}.'
  ],
  ['不再询问的网站', '不再詢問的網站', 'Websites that open without asking'],
  ['点击回答中指向这些网站的链接，会直接在浏览器中打开。', '點選回覆中連到這些網站的連結，會直接在瀏覽器中開啟。', 'Links to these sites open directly in your browser when you click them in a reply.'],
  ['移除后会恢复询问。', '移除網站後，開啟前會再次詢問。', 'Remove a site to be asked again.'],
  ['还没有。', '還沒有。', 'None yet.'],
  // 详细 ends the line in sight of a hint in 设置 → 通用, and opens the rest of it there (收起 shuts it again).
  ['详细', '詳細', 'Details'],
  ['可以运行 git 的仓库', '可以執行 git 的儲存庫', 'Repositories allowed to run Git'],
  [
    '首次启用 Worktree 时，StarBench 会询问是否允许在该仓库运行 git 来创建、合并和删除 worktree。',
    '第一次為儲存庫啟用 Worktree 時，StarBench 會詢問是否允許在該儲存庫執行 git，以建立、合併和刪除 worktree。',
    'The first time you enable Worktree for a repository, StarBench asks for permission to run Git there to create, merge, and delete worktrees.'
  ],
  [
    '每次运行前都会检查 .git，遇到未知或不安全的内容就不运行。检查无法排除所有风险，请只保留你清楚来源且别人无法修改的仓库。',
    '每次執行前都會檢查 .git，發現無法辨識或不安全的內容就不執行 git。檢查無法排除所有風險，請只保留你清楚來源且其他人無法修改的儲存庫。',
    'Before each run, StarBench checks .git. If it finds anything unrecognized or unsafe, it does not run Git. These checks cannot rule out every risk. Keep only repositories whose origins you know and that others cannot modify.'
  ],
  [
    '移除后，StarBench 不再在该仓库运行 git。已有 worktree 会保留，重新允许后才能查看状态、合并或删除。',
    '移除後，StarBench 就不會在該儲存庫執行 git。現有的 worktree 會保留，必須重新授權才能查看狀態、合併或刪除。',
    'Removing a repository stops StarBench from running Git there. Existing worktrees remain. Allow Git again to check their status, merge them, or delete them.'
  ],
  ['跟随系统', '跟隨系統', 'Follow system'],
  ['浅色', '淺色', 'Light'],
  ['深色', '深色', 'Dark'],
  ['主题', '佈景主題', 'Theme'],
  [
    '侧栏里显示每个对话的更新时间',
    '側邊欄裡顯示每個對話的更新時間',
    'Show each conversation’s update time in the sidebar'
  ],
  ['软件版本', '軟體版本', 'App version'],
  ['GitHub 仓库', 'GitHub 儲存庫', 'GitHub repository'],
  ['问题提交', '問題提交', 'Report an issue'],
  // What is new in this build (shared/news.ts): the row of the About page, and the blue dots.
  ['本次更新', '本次更新', 'This update'],
  ['完整的更新说明', '完整的更新說明', 'Full release notes'],
  ['有新功能', '有新功能', 'New features'],
  ['{0}（有新功能）', '{0}（有新功能）', '{0} (new features)'],
  [
    '更新以后，有新功能的页面会标一个蓝点。修复和其他改动列在这里。',
    '更新以後，有新功能的頁面會標一個藍點。修正和其他改動列在這裡。',
    'After an update, a blue dot marks the pages with new features. Fixes and other changes are listed here.'
  ],
  [
    '插件页新增“连接器”：连上 GitHub 后，模型可以读你的仓库、Issue 和 Pull Request。',
    '外掛程式頁新增「連接器」：連上 GitHub 後，模型可以讀取你的儲存庫、Issue 和 Pull Request。',
    'The plugins page has a new Connectors tab: once GitHub is connected, the model can read your repositories, issues and pull requests.'
  ],
  ['回答里看不见的字符会标出来。', '回答裡看不見的字元會標出來。', 'Invisible characters in replies are marked.'],
  ['回答里带行号的文件链接能打开了。', '回答裡帶行號的檔案連結能開啟了。', 'File links with a line number in replies now open.'],
  [
    '合并或撤回时有文件被别的程序占用，会照实告诉你。',
    '合併或復原時有檔案被別的程式佔用，會照實告訴你。',
    'If another program is using a file during a merge or an undo, StarBench tells you.'
  ],
  ['Git for Windows 太旧时，会提醒你更新。', 'Git for Windows 太舊時，會提醒你更新。', 'StarBench suggests updating Git for Windows when it is too old.'],
  [
    '简体界面里还是英文的提示，补上了简体。',
    '簡體介面裡還是英文的提示，補上了簡體。',
    'Messages that were still in English in the Simplified Chinese interface are now in Simplified Chinese.'
  ],
  [
    '模型工作时也能发消息：它做完这一步就会看到；等不了可以点“立即发送”。',
    '模型工作時也能傳送訊息：它做完這一步就會看到；等不及可以點「立即傳送」。',
    'You can send messages while the model is working: it reads them after its current step, or at once with Send now.'
  ],
  [
    'GitHub 连接器可以写入了：要另外开启，每一次写入都会先问你。',
    'GitHub 連接器可以寫入了：要另外開啟，每一次寫入都會先問你。',
    'The GitHub connector can now write. Writing is turned on separately, and you are asked before every write.'
  ],
  [
    '再另外允许以后，模型还可以用连接器合并 Pull Request，每一次合并也都会先问你。',
    '再另外允許以後，模型還可以用連接器合併 Pull Request，每一次合併也都會先問你。',
    'Once you also allow merging, the model can merge pull requests through the connector, and you are asked before every merge.'
  ],
  [
    '选“完全权限”的确认框开着时换了对话，不会再把另一个对话设成完全权限。',
    '選「完全權限」的確認對話方塊開著時換了對話，不會再把另一個對話設成完全權限。',
    'Switching conversations while the Full access confirmation is open no longer turns on Full access for the other conversation.'
  ],
  [
    '合并 worktree 或撤回时，主文件夹被别的程序动过，会先停下来告诉你。',
    '合併 worktree 或復原時，主資料夾被別的程式動過，會先停下來告訴你。',
    'If another program changed the main folder during a merge or an undo, StarBench stops and tells you.'
  ],
  [
    'DeepSeek 开着联网搜索时，模型以前常常只用搜索；现在应用会告诉它，连接器和别的工具也都能用。',
    'DeepSeek 開著連網搜尋時，模型以前常常只用搜尋；現在應用程式會告訴它，連接器和別的工具也都能用。',
    'With DeepSeek’s web search on, the model often used search alone; StarBench now tells it that connectors and other tools can be used as well.'
  ],
  [
    '消息在发出前就被拒（例如模型服务用不了）时，写的字和附件会放回输入框，不会再丢。',
    '訊息在傳送前就被拒絕（例如模型服務無法使用）時，寫的字和附件會放回輸入框，不會再遺失。',
    'If a message is refused before it is sent (for example, the model service is unavailable), your text and attachments go back to the message box instead of being lost.'
  ],
  [
    '粘贴或拖进来的文件还没添加好就发送时，消息先不发，不会再丢下文件先发出去。',
    '貼上或拖進來的檔案還沒新增好就傳送時，訊息會先不傳送，不會再丟下檔案先送出去。',
    'If you send before pasted or dropped files have been added, the message is not sent yet, so it no longer goes out without them.'
  ],
  [
    'Claude 联网搜索的回答会标出来源，点开能看到是哪些网页。',
    'Claude 連網搜尋的回答會標出來源，點開能看到是哪些網頁。',
    'After a web search, Claude’s replies now show their sources, listed below the reply.'
  ],
  [
    '输入框下面会显示这个对话改动了多少行，点开能看改了哪几行。',
    '輸入框下面會顯示這個對話變更了多少行，點開能看變更了哪幾行。',
    'A new meter below the message box shows how many lines the conversation changed. Open it to see which ones.'
  ],
  [
    '模型反复做同一件事、结果也一样时，会提醒它换个做法；读写文件还是一样就停下来，写明卡在哪里。',
    '模型反覆做同一件事、結果也一樣時，會提醒它換個做法；讀寫檔案還是一樣就停下來，寫明卡在哪裡。',
    'A model that repeats the same call with the same result is told to try something else. If it keeps reading or writing files that way, StarBench stops it and says where it got stuck.'
  ],
  [
    '第一次打开时，界面跟着系统的语言；已经在用的不变。',
    '第一次開啟時，介面跟著系統的語言；已經在用的不變。',
    'The first start now follows your system’s language. Existing setups do not change.'
  ],
  [
    '一个对话里图片太多时，会少发较早的图片，自动再试，不再每发一句都报错。',
    '一個對話裡圖片太多時，會少傳較早的圖片，自動再試，不再每傳一句都出錯。',
    'When a conversation holds too many images, StarBench leaves out older ones and tries again, so messages no longer keep failing.'
  ],
  [
    'Claude 搜索网页很久时，回答不再停在一半：会自动接着写，还写不完就写明原因。',
    'Claude 搜尋網頁很久時，回答不再停在一半：會自動接著寫，還寫不完就寫明原因。',
    'Claude’s replies no longer stop halfway after long web searches: they go on by themselves, or say why they end there.'
  ],
  [
    '界面用英文或繁体的，打开窗口时不会再先闪一下简体。',
    '介面用英文或繁體的，開啟視窗時不會再先閃一下簡體。',
    'If you use English or Traditional Chinese, the window no longer shows Simplified Chinese for a moment when it opens.'
  ],
  [
    'Claude 和 Grok 联网搜索以后，上下文占用不再算得太高，对话不会太早被压缩。',
    'Claude 和 Grok 連網搜尋以後，上下文使用量不再算得太高，對話不會太早被壓縮。',
    'After Claude or Grok searches the web, context usage is no longer counted far too high, so conversations are not compacted too early.'
  ],
  [
    '回答里直接写出的网址，后面紧跟中文时很少再连错。',
    '回答裡直接寫出的網址，後面緊跟中文時很少再連錯。',
    'A URL written out in a reply now rarely runs into Chinese text that follows it.'
  ],
  [
    'Opus 5.6 和 Sonnet 5.6 拒绝回答时，也可以由别的 Claude 模型接着答。',
    'Opus 5.6 和 Sonnet 5.6 拒絕回答時，也可以由別的 Claude 模型接著答。',
    'When Opus 5.6 or Sonnet 5.6 declines a request, another Claude model can now answer instead.'
  ],
  [
    '遇到问题或者有建议，可以在这里提出。',
    '遇到問題或者有建議，可以在這裡提出。',
    'Report a problem or suggest an improvement here.'
  ],
  ['没能检查：连不上 GitHub。', '沒能檢查：連不上 GitHub。', 'Could not check. GitHub is unreachable.'],
  [
    '没能检查：GitHub 暂时不再回答这台电脑的请求，过一个小时再试。',
    '沒能檢查：GitHub 暫時不再回答這台電腦的請求，過一個小時重試。',
    'GitHub is temporarily refusing requests from this computer. Try again in an hour.'
  ],
  [
    '没能检查：GitHub 没有给出发布列表。',
    '沒能檢查：GitHub 沒有給出發佈清單。',
    'Could not check. GitHub did not return a list of releases.'
  ],
  ['没能检查：读不懂 GitHub 的回答。', '沒能檢查：讀不懂 GitHub 的回答。', 'Could not read GitHub’s response.'],
  ['正在检查…', '正在檢查…', 'Checking…'],
  ['检查更新', '檢查更新', 'Check for updates'],
  ['检查于 {0}', '檢查於 {0}', 'Checked at {0}'],
  ['上次检查：{0}', '上次檢查：{0}', 'Last checked: {0}'],
  ['正在向 GitHub 查询…', '正在向 GitHub 查詢…', 'Checking GitHub…'],
  ['{0} 发布', '{0} 發佈', 'Released {0}'],
  ['前往下载页面', '前往下載頁面', 'Open download page'],
  ['已是最新版本', '已是最新版本', 'You have the latest version'],
  ['GitHub 上还没有已发布的版本', 'GitHub 上還沒有已發佈的版本', 'There are no published releases on GitHub yet'],
  ['还没有检查过。', '還沒有檢查過。', 'No checks yet.'],
  ['自动检查更新', '自動檢查更新', 'Check for updates automatically'],
  [
    '启动时检查 GitHub 上的新版本，每天最多一次。检查时只向 GitHub 查询已发布的版本，GitHub 会看到这台电脑的网络地址。更新需手动下载和安装。',
    '啟動時檢查 GitHub 上的新版本，每天最多一次。檢查時只向 GitHub 查詢已發布的版本，GitHub 會看到這台電腦的網路位址。更新需手動下載並安裝。',
    'Checks GitHub for updates on startup, at most once a day. Each check only looks up published releases on GitHub, which sees this computer’s network address. Download and install updates manually.'
  ],
  ['你现在用的是 {0}。', '你現在用的是 {0}。', 'You are using {0}.'],
  [
    '一个桌面端的 AI 编程助手：选一个工作文件夹，用对话让模型读写文件、搜索代码、执行命令。',
    '一個桌面端的 AI 程式設計助手：選一個工作資料夾，用對話讓模型讀寫檔案、搜尋程式碼、執行指令。',
    'A desktop AI coding assistant. Choose a working folder and ask the model to read and write files, search code, or run commands.'
  ],
  ['作者', '作者', 'Author'],
  ['参与测试的团队', '參與測試的團隊', 'Testing team'],
  ['文字设置没有保存：收到的内容不对。', '文字設定沒有儲存：收到的內容不正確。', 'The text settings were not saved: what arrived was not valid.'],
  ['文字设置没有保存：没有这个文字大小。', '文字設定沒有儲存：沒有這個文字大小。', 'The text settings were not saved: there is no such text size.'],
  ['文字设置没有保存：字体名称不对。', '文字設定沒有儲存：字型名稱不正確。', 'The text settings were not saved: the font name is not valid.'],
  ['文字大小', '文字大小', 'Text size'],
  [
    '对话里的消息、回答、代码和输入框的文字大小。侧栏和设置页不变。',
    '對話裡的訊息、回答、程式碼和輸入框的文字大小。側欄和設定頁不變。',
    'The size of messages, answers, code and the message box in conversations. The sidebar and the settings stay as they are.'
  ],
  ['{0} px（默认）', '{0} px（預設）', '{0} px (default)'],
  ['{0} px', '{0} px', '{0} px'],
  ['字体', '字型', 'Font'],
  [
    '整个应用的文字用的字体，列出的是这台电脑上装了的字体。没有中文的字体，中文还是用默认字体显示。',
    '整個應用程式的文字使用的字型，列出的是這台電腦上安裝的字型。沒有中文的字型，中文仍以預設字型顯示。',
    'The font of the whole app, from the fonts installed on this computer. With a font that has no Chinese characters, Chinese is still shown in the default font.'
  ],
  ['代码字体', '程式碼字型', 'Code font'],
  ['代码、命令和文件路径用的等宽字体。', '程式碼、指令和檔案路徑使用的等寬字型。', 'The monospaced font for code, commands and file paths.'],
  ['{0}（这台电脑上没有找到）', '{0}（這台電腦上找不到）', '{0} (not found on this computer)'],
  ['预览', '預覽', 'Preview'],
  ['把这个函数改成异步的。', '把這個函式改成非同步的。', 'Make this function async.'],
  ['好的，改成 {0} 函数，调用的地方加上 {1}：', '好的，改成 {0} 函式，呼叫的地方加上 {1}：', 'Sure. It becomes an {0} function, and the calls get {1}:']
] as const
