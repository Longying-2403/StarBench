// Interface copy in Simplified Chinese, Traditional Chinese (Taiwan), and English.
export const memory = [
  ['原来的记忆设置文件找不到了。请逐个选择可以使用记忆的服务，其余服务会保持「不用」。', '原來的記憶設定檔找不到了。請逐一選擇可以使用記憶的服務，其餘服務會保持「不用」。', 'The previous memory settings file was missing. Choose which services may use memory. The rest will stay off.'],
  ['记住', '記住', 'Remember'],
  ['删除记忆', '刪除記憶', 'Delete memory'],
  ['查记忆', '查詢記憶', 'Recall memories'],
  ['未写入', '未寫入', 'Not saved'],
  ['全局', '全域', 'Global'],
  ['本工作区', '本工作區', 'This workspace'],
  ['敏感资料确认', '敏感資料確認', 'Confirm sensitive information'],
  [
    '这条记忆里可能有敏感资料，要写入吗？',
    '這條記憶裡可能有敏感資料，要寫入嗎？',
    'This memory may contain sensitive information. Save it?'
  ],
  [
    '这条是全局的，所有工作区的对话都会带上。',
    '這條是全域的，所有工作區的對話都會帶上。',
    'This is a global memory. Conversations in every workspace will include it.'
  ],
  [
    '这条只在这个工作区的对话里用。',
    '這條只在這個工作區的對話裡用。',
    'Only conversations in this workspace use this memory.'
  ],
  [
    '写入后，它会随每个请求发给模型服务；{0}',
    '寫入後，它會隨每個請求傳送給模型服務；{0}',
    'Once saved, it will be sent to the model service with every request. {0}'
  ],
  ['认出的：{0}（红框）', '認出的：{0}（紅框）', 'Detected: {0} (outlined in red)'],
  [
    '和这条的细节、或这个对话里刚写下的记忆连起来，像是一串密钥。',
    '和這條的細節、或這個對話裡剛寫下的記憶連起來，像是一串金鑰。',
    'Together with this memory’s details or another memory just saved in this conversation, this looks like a secret key.'
  ],
  ['不写入', '不寫入', 'Don’t save'],
  ['写入', '寫入', 'Save'],
  ['这条是你在记忆页写的。', '這條是你在記憶頁寫的。', 'You wrote this memory on the Memory page. '],
  ['这条你在记忆页改过。', '你曾在記憶頁編輯這條記憶。', 'You edited this memory on the Memory page. '],
  [
    '删除后，从下一轮起不再发给模型。',
    '刪除後，從下一輪起不再傳送給模型。',
    'Once deleted, it will stop being sent to the model from the next turn.'
  ],
  [
    '改了以后，从下一个对话起{0}都按新的内容。',
    '改了以後，從下一個對話起{0}都按新的內容。',
    'The revised content applies starting with the next conversation{0}.'
  ],
  [
    '（全局的会带进所有工作区）',
    '（全域的會帶進所有工作區）',
    ' (global memories are included in every workspace)'
  ],
  ['模型要删除下面这条记忆，同意吗？', '模型要刪除下面這條記憶，同意嗎？', 'Allow the model to delete this memory?'],
  ['模型要这样修改这条记忆，同意吗？', '模型要這樣修改這條記憶，同意嗎？', 'Allow the model to change this memory as shown?'],
  [
    '改成的内容里可能有敏感资料。',
    '改成的內容裡可能有敏感資料。',
    'The proposed text may contain sensitive information.'
  ],
  ['原来：', '原本：', 'Before: '],
  ['改成：', '改成：', 'After: '],
  ['不删', '不刪', 'Keep memory'],
  ['不改', '不改', 'Keep original'],
  ['同意删除', '同意刪除', 'Allow deletion'],
  ['同意修改', '同意修改', 'Allow change'],
  ['这一轮改了 {0} 条记忆', '這一輪改了 {0} 條記憶', 'Memory changes this turn: {0}'],
  ['已写入记忆，先只用在这个工作区', '已寫入記憶，目前僅在這個工作區使用', 'Memory saved for this workspace only for now'],
  ['已更新记忆，先只用在这个工作区', '已更新記憶，目前僅在這個工作區使用', 'Memory updated for this workspace only for now'],
  ['本工作区的', '本工作區的', 'workspace'],
  ['已写入{0}记忆', '已寫入{0}記憶', 'Saved {0} memory'],
  ['已更新{0}记忆', '已更新{0}記憶', 'Updated {0} memory'],
  ['已删除一条{0}记忆', '已刪除一條{0}記憶', 'Deleted one {0} memory'],
  [
    '标着“设为全局”的先只用在这个工作区，点了才进入所有工作区。',
    '標示為「設為全域」的先只用在這個工作區，點了才進入所有工作區。',
    ' Memories marked “Make global” stay in this workspace until you click that button to use them across all workspaces.'
  ],
  [
    '新写入和改过的从下一个对话起进入清单，删掉的从下一轮起不再发给模型。{0}',
    '新寫入和修改過的記憶會從下一個對話起列入清單。已刪除的記憶從下一輪起不再傳送給模型。{0}',
    'New and edited memories appear in the list starting with the next conversation. Deleted memories stop going to the model from the next turn.{0}'
  ],
  [
    '从下一轮起不再发给模型。',
    '從下一輪起不再傳送給模型。',
    'It will stop being sent to the model from the next turn.'
  ],
  [
    '点“设为全局”后，所有工作区的对话都会带上它，已经在进行的对话从下一轮起就带上。不点的话，它一直只在这个工作区里用。',
    '點「設為全域」後，所有工作區的對話都會帶上它，已經在進行的對話從下一輪起就帶上。不點的話，它一直只在這個工作區裡用。',
    'Select “Make global” to include this memory in conversations across all workspaces; conversations already under way take it in from their next turn. Until then it stays in this workspace.'
  ],
  [
    '这条记忆还在等你确认。按“全局”保存，就等于设为全局：所有工作区的对话从下一轮起都会带上它。',
    '這條記憶還在等你確認。按「全域」儲存，就等於設為全域：所有工作區的對話從下一輪起都會帶上它。',
    'This memory still waits for your confirmation. Saving it as global makes it global: conversations in every workspace take it in from their next turn.'
  ],
  [
    '全局记忆会带进所有工作区的对话，从下一个对话起进入清单。',
    '全域記憶會帶進所有工作區的對話，從下一個對話起進入清單。',
    'Global memories appear in conversations across all workspaces, starting with the next conversation.'
  ],
  [
    '只在这个工作区的对话里用，从下一个对话起进入清单。',
    '只在這個工作區的對話裡用，從下一個對話起進入清單。',
    'Only conversations in this workspace use this memory, starting with the next conversation.'
  ],
  [
    '撤销不了：它之后又被改过，可以先撤销后面那一步再试',
    '復原不了：它之後又被改過，可以先復原後來的變更，再試一次',
    'Cannot undo because this memory changed again. Undo the later change first, then try again'
  ],
  [
    '这次没有撤销成，可以再试一次。{0}',
    '這次沒有復原成，可以重試一次。{0}',
    'Could not undo this time. You can try again. {0}'
  ],
  ['已恢复', '已還原', 'Restored'],
  ['已撤销', '已復原', 'Undone'],
  ['恢复', '還原', 'Restore'],
  ['更新', '更新', 'Update'],
  ['设为全局', '設為全域', 'Make global'],
  ['已设为全局', '已設為全域', 'Made global'],
  ['记忆', '記憶', 'Memory'],
  ['应用自己的功能，不是插件', '應用程式本身的功能，不是外掛程式', 'A built-in app feature, not a plugin'],
  ['内置功能', '內建功能', 'Built-in'],
  ['暂时读不到', '暫時讀不到', 'Temporarily unreadable'],
  ['运行中', '執行中', 'Running'],
  ['未启用', '未啟用', 'Disabled'],
  [
    '让模型跨对话记住关于你和项目的事，存在本机。',
    '讓模型跨對話記住關於你和專案的事，存在本機。',
    'Let the model remember things about you and your projects across conversations. Memories are stored on this computer.'
  ],
  ['工具：{0}', '工具：{0}', 'Tools: {0}'],
  ['指令：{0}', '指令：{0}', 'Commands: {0}'],
  ['打开记忆页', '開啟記憶頁', 'Open Memory'],
  ['启用记忆', '啟用記憶', 'Enable memory'],
  ['读写', '讀寫', 'Read and write'],
  ['模型看得到记忆，也能写入和删除', '模型看得到記憶，也能寫入和刪除', 'The model can see, write, and delete memories'],
  ['只读', '唯讀', 'Read only'],
  [
    '模型看得到记忆、能查细节，但不能写入或删除',
    '模型看得到記憶、能查細節，但不能寫入或刪除',
    'The model can see memories and look up details, but cannot write or delete them'
  ],
  ['不用', '不用', 'Off'],
  [
    '不把记忆发给这个服务，也不给它记忆的工具',
    '不將記憶傳送給這個服務，也不提供記憶工具',
    'Send no memories to this service and give it no memory tools'
  ],
  ['先写这条记忆的内容。', '先寫這條記憶的內容。', 'Enter the memory text first.'],
  ['内容（一句话，尽量短）{0}', '內容（一句話，盡量短）{0}', 'Content (one short sentence){0}'],
  ['细节（可选：为什么、怎么用）', '細節（可選：為什麼、怎麼用）', 'Details (optional: why or how to use it)'],
  [
    '看起来有{0}：写入后，它会随每个请求发给模型服务。',
    '看起來有{0}：寫入後，它會隨每個請求傳送給模型服務。',
    'This memory appears to contain {0}. Once you save it, it will be sent to the model service with every request.'
  ],
  ['类型', '類型', 'Type'],
  ['范围', '範圍', 'Scope'],
  ['工作区：{0}', '工作區：{0}', 'Workspace: {0}'],
  ['工作区（先选一个工作文件夹）', '工作區（先選一個工作資料夾）', 'Workspace (choose a working folder first)'],
  [
    '只发给本机或局域网里的模型',
    '僅傳送給本機或區域網路內的模型',
    'Send only to models on this computer or the local network'
  ],
  ['只给本机或局域网里的模型用', '僅供本機或區域網路模型使用', 'Only for models on this computer or the local network'],
  ['已移除的工作区：{0}', '已移除的工作區：{0}', 'Removed workspace: {0}'],
  ['这条已经恢复不了了。', '這條已經還原不了了。', 'This memory can no longer be restored.'],
  [
    '这次没有恢复成，可以再试一次。{0}',
    '這次沒有還原成，可以重試一次。{0}',
    'Could not restore this time. You can try again. {0}'
  ],
  ['你自己写的', '你自己寫的', 'Written by you'],
  ['来自「{0}」', '來自「{0}」', 'From “{0}”'],
  ['已删除的对话', '已刪除的對話', 'Deleted conversation'],
  ['{0}（本地）', '{0}（本地）', '{0} (local)'],
  ['你改过', '你改過', 'Edited by you'],
  [
    '常见长度的记忆约 {0} 条；每条都写满 {1} 字时约 {2} 条。上下文小于 {3} 的模型按上下文的 {4}% 算。',
    '常見長度的記憶約 {0} 條；每條都寫滿 {1} 字時約 {2} 條。上下文小於 {3} 的模型按上下文的 {4}% 算。',
    'Estimated memory capacity: {0} at typical length, or about {2} at the full {1} characters per memory. Models with context below {3} use {4}% of their context.'
  ],
  [
    '{0} 设成了不用记忆，新对话不带记忆。',
    '{0} 設成了不用記憶，新對話不帶記憶。',
    'Memory is off for {0}. New conversations will not include memories.'
  ],
  ['在这个工作区开新对话', '在這個工作區開新對話', 'Start a new conversation in this workspace'],
  ['开新对话', '開新對話', 'Start a new conversation'],
  [
    '；另有 {0} 条放不下，模型用 recall 仍查得到',
    '；另有 {0} 條放不下，模型用 recall 仍查得到',
    '. Left out for lack of space: {0}. The model can still look up additional memories with recall'
  ],
  [
    '{0}，{1} 会带上 {2} 条记忆，约 {3} / {4} token{5}{6}。',
    '{0}，{1} 會帶上 {2} 條記憶，約 {3} / {4} token{5}{6}。',
    '{0}: {1} will include {2} of your memories, using about {3} of {4} tokens{5}{6}.'
  ],
  ['（只读）', '（唯讀）', ' (read only)'],
  [
    '模型写下的全局记忆。设为全局之前，只在写下它的工作区里用',
    '模型寫下的全域記憶。設為全域之前，只在寫下它的工作區裡用',
    'The model wrote this as a global memory. Until you make it global, only the workspace where it was written uses it'
  ],
  ['待确认', '待確認', 'Pending confirmation'],
  ['认出的：{0}', '認出的：{0}', 'Detected: {0}'],
  ['可能是密钥', '可能是金鑰', 'Possible secret key'],
  ['可能有个人资料', '可能有個人資料', 'May contain personal information'],
  ['仅本地', '僅本地', 'Local only'],
  [
    '清单放不下：新对话的提示里没有它，模型用 recall 仍查得到',
    '清單放不下：新對話的提示裡沒有它，模型用 recall 仍查得到',
    'This memory does not fit in the list for new conversations. The model can still find it with recall'
  ],
  ['未放入清单', '未放入清單', 'Omitted from list'],
  ['点一下看全部', '點一下看全部', 'Click to see all'],
  [
    '全局（待确认，目前只在“{0}”里用）',
    '全域（待確認，目前只在「{0}」裡用）',
    'Global (pending confirmation, currently used only in “{0}”)'
  ],
  [
    ' · 记忆会随请求发给模型服务，{0}',
    ' · 記憶會隨請求傳送給模型服務，{0}',
    ' · Memories are sent to the model service with requests. {0}'
  ],
  [
    '建议删掉这条并更换 Key',
    '建議刪掉這條並更換 Key',
    'We recommend deleting this memory and replacing the key'
  ],
  ['建议删掉或改写这条', '建議刪掉或改寫這條', 'We recommend deleting or rewording this memory'],
  ['只留在本工作区', '只留在本工作區', 'Keep in this workspace only'],
  ['编辑', '編輯', 'Edit'],
  ['启用', '啟用', 'Enable'],
  [
    '记忆会随每个请求发给当前的模型服务。进行中的对话用的是它开始时的那一份，你在这里的改动从下一轮起生效。',
    '每個請求都會將記憶傳送給目前的模型服務。進行中的對話會使用對話開始時的那份記憶。你在這裡所做的變更從下一輪起生效。',
    'Memories are sent to the current model service with every request. Ongoing conversations use the copy they started with. Changes you make here take effect from the next turn.'
  ],
  [
    '记忆的设置现在读不到，所以先按关闭处理：不会发给模型，模型也不能写入或删除。读到后会自动恢复成你原来的设置，在那之前不能改。',
    '目前無法讀取記憶設定，因此暫時關閉記憶：不會將記憶傳送給模型，模型也無法寫入或刪除記憶。待設定可讀取後會自動恢復原本的設定，在此之前無法變更。',
    'Memory settings cannot be read right now, so memory is treated as off. Memories will not be sent to the model, and it cannot write or delete them. Your previous settings will return automatically when readable. Until then you cannot change them.'
  ],
  [
    '记忆已关闭：不会发给模型，模型也不能写入或删除。已有的记忆还留在这里。',
    '記憶已關閉：不會傳送給模型，模型也不能寫入或刪除。已有的記憶還留在這裡。',
    'Memory is off. Memories are not sent to the model, and it cannot write or delete them. Existing memories are kept here.'
  ],
  [
    '有些记忆的文件暂时打不开，所以下面没有列出来。它们还在，能打开后会自动显示。',
    '有些記憶的檔案暫時無法開啟，所以下面沒有列出來。它們還在，能開啟後會自動顯示。',
    'Some memory files cannot be opened right now and are missing from the list. They are still there and will appear automatically when readable.'
  ],
  ['看哪些记忆', '看哪些記憶', 'Memories to show'],
  ['全局 {0}', '全域 {0}', 'Global {0}'],
  ['全局 ', '全域 ', 'Global'],
  ['本工作区 · {0} {1}', '本工作區 · {0} {1}', 'This workspace · {0} {1}'],
  ['搜索记忆', '搜尋記憶', 'Search memories'],
  ['添加记忆', '新增記憶', 'Add memory'],
  ['已删除「{0}」', '已刪除「{0}」', 'Deleted “{0}”'],
  [
    '还没有记忆。模型会在对话里记下值得记住的事；你也可以点“添加记忆”自己写一条。',
    '還沒有記憶。模型會在對話裡記下值得記住的事；你也可以點「新增記憶」自己寫一條。',
    'No memories yet. The model will note things worth remembering during a conversation. You can also choose “Add memory” to write one yourself.'
  ],
  ['没有找到包含这些字的记忆。', '沒有找到包含這些字的記憶。', 'No memories contain this text.'],
  ['这里还没有记忆。', '這裡還沒有記憶。', 'No memories here yet.'],
  ['打开记忆文件夹', '開啟記憶資料夾', 'Open memory folder'],
  ['设置', '設定', 'Settings'],
  ['清单上限（token）', '清單上限（token）', 'List limit (tokens)'],
  ['各模型服务', '各模型服務', 'Model services'],
  ['本地', '本地', 'Local'],
  ['上下文 {0}：', '上下文 {0}：', 'Context {0}: '],
  ['不知道上下文多长：', '不知道上下文多長：', 'Unknown context size: '],
  ['{0}清单上限 {1} token，约 {2} 条', '{0}清單上限 {1} token，約 {2} 條', '{0}List limit: {1} tokens. Estimated memory count: {2}'],
  ['{0} 怎么用记忆', '{0} 怎麼用記憶', 'How {0} uses memory'],
  [
    '前面的对话可能用过只给本机或局域网里的模型用的记忆，不能发给云端模型。所以「{0}」只看得到这条消息和后面的内容，以后换别的云端模型也一样。前面的消息都还在。',
    '先前的對話可能用過僅供本機或區域網路模型使用的記憶，因此不能傳送給雲端模型。「{0}」只能看到這則訊息和之後的內容。之後即使改用其他雲端模型也一樣。先前的訊息仍然保留。',
    'Earlier messages may have used memories restricted to models on this computer or the local network and cannot be sent to cloud models. “{0}” can see only this message and what follows. The same applies if you switch to another cloud model. The earlier messages are still here.'
  ],
  [
    '「{0}」所在的服务设成了不用记忆，而前面的对话可能用过记忆，所以这次没有把前面的内容发给它，它从这条消息看起。以后云端模型也都只看得到这条消息和后面的内容。前面的消息都还在。',
    '「{0}」所屬的服務設為不使用記憶，而先前的對話可能用過記憶，因此這次沒有把先前的內容傳送給它。它只能從這則訊息開始讀取。之後雲端模型也都只能看到這則訊息和之後的內容。先前的訊息仍然保留。',
    'The service for “{0}” is set not to use memories. The earlier conversation may have used memories, so the earlier messages were not sent to this model. Its history starts with this message. Cloud models will also see only this message and what follows. The earlier messages are still here.'
  ],
  [
    '记忆的设置暂时读不到，看不出前面的对话能不能发给「{0}」，所以这条消息还没有发给它。消息已经留在对话里，再发一次会重复；之后发送时，它就算作前面的对话。',
    '目前無法讀取記憶設定，也就無法確認能否將先前的對話傳送給「{0}」，所以這則訊息還沒有傳送給它。訊息已經留在對話裡，再傳一次會重複；之後傳送時，它就算是先前的對話。',
    'Memory settings are temporarily unreadable, so StarBench could not tell whether it could send earlier messages to “{0}”. This message has not been sent to it yet. It is kept in the conversation, so sending it again would repeat it; from your next message on, it counts as one of the earlier messages.'
  ],
  [
    '哪些记忆改成了「仅本地」，这份记录暂时读不到，看不出前面的对话能不能发给「{0}」，所以这条消息还没有发给它。消息已经留在对话里，再发一次会重复；之后发送时，它就算作前面的对话。',
    '目前無法讀取哪些記憶改成了「僅本地」的記錄，也就無法確認能否將先前的對話傳送給「{0}」，所以這則訊息還沒有傳送給它。訊息已經留在對話裡，再傳一次會重複；之後傳送時，它就算是先前的對話。',
    'The record of which memories were changed to Local only is temporarily unreadable, so StarBench could not tell whether it could send earlier messages to “{0}”. This message has not been sent to it yet. It is kept in the conversation, so sending it again would repeat it; from your next message on, it counts as one of the earlier messages.'
  ],
  ['关于你', '關於你', 'About you'],
  ['反馈', '意見回饋', 'Feedback'],
  ['项目', '專案', 'Project'],
  ['参考', '參考', 'Reference'],
  ['私钥', '私鑰', 'Private key'],
  ['令牌', '令牌', 'Token'],
  ['密码', '密碼', 'Password'],
  ['密钥', '金鑰', 'Secret key'],
  ['电子邮箱', '電子郵件位址', 'Email address'],
  ['身份证号', '身分證字號', 'National ID number'],
  ['信用卡号', '信用卡號', 'Credit card number'],
  ['手机号', '手機號碼', 'Mobile number'],
  ['长串随机字符', '長串隨機字元', 'Long string of random characters']
] as const
