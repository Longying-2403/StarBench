// Interface copy in Simplified Chinese, Traditional Chinese (Taiwan), and English.
export const plugins = [
  ['没有保存', '沒有儲存', 'Not saved'],
  ['打开所在文件夹', '開啟所在資料夾', 'Open containing folder'],
  ['暂时读不到设置', '暫時讀不到設定', 'Settings are temporarily unreadable'],
  [
    'StarBench 会一直重试，读到后自动继续。在那之前，不会用默认设置代替。',
    'StarBench 會一直重試，讀到後自動繼續。在那之前，不會用預設設定代替。',
    'StarBench will keep trying and resume automatically when it can read them. Until then, it will not substitute default settings.'
  ],
  ['再试一次', '重試一次', 'Try again'],
  ['{0}（数值）', '{0}（數值）', '{0} (number)'],
  ['的界面没有加载成功', '的介面沒有載入成功', '’s interface failed to load'],
  ['的界面出错了', '的介面出錯了', '’s interface encountered an error'],
  ['插件“{0}”{1}', '外掛程式「{0}」{1}', 'Plugin “{0}”{1}'],
  ['插件“{0}”的界面出错了', '外掛程式「{0}」的介面出錯了', 'Plugin “{0}” encountered an interface error'],
  ['{0}插件“{1}”的面板：{2}', '{0}外掛程式「{1}」的面板：{2}', '{0} panel for plugin “{1}”: {2}'],
  ['收起', '收起', 'Collapse'],
  ['插件面板：{0}', '外掛程式面板：{0}', 'Plugin panel: {0}'],
  ['来自插件“{0}”', '來自外掛程式「{0}」', 'From plugin “{0}”'],
  ['收起面板', '收起面板', 'Collapse panel'],
  ['等待中', '等待中', 'Waiting'],
  ['出错', '出錯', 'Error'],
  ['本次未加载', '本次未載入', 'Not loaded this time'],
  ['{0} 次，最近：{1}', '{0} 次，最近：{1}', '{0} occurrences, latest: {1}'],
  ['在后台出错', '在背景出錯', 'Background error'],
  [
    '没有在运行，却还在出错，重启 StarBench 就会停',
    '沒有在執行，卻還在出錯，重新啟動 StarBench 就會停',
    'Still reporting errors after stopping. Restart StarBench to stop them'
  ],
  ['界面没有加载成功：{0}', '介面沒有載入成功：{0}', 'Interface failed to load: {0}'],
  [
    '界面的一个组件出错了：{0}',
    '介面的一個元件出錯了：{0}',
    'An interface component encountered an error: {0}'
  ],
  ['插件', '外掛程式', 'Plugins'],
  [
    '插件在应用内以完整权限运行：可以读写文件、执行命令，也能访问你的 API Key 和 ChatGPT 登录。只启用你信任的插件。',
    '外掛程式會在應用程式內以完整權限執行，可以讀寫檔案、執行指令，也能存取你的 API Key 和 ChatGPT 登入資訊。請只啟用你信任的外掛程式。',
    'Plugins run inside the app with full permissions. They can read and write files, run commands, and access your API keys and ChatGPT sign-in. Only enable plugins you trust.'
  ],
  [
    '这次启动没有加载任何插件（应用是带着 --no-plugins 启动的）。在这里改动的开关会保存下来，下次正常启动时生效。',
    '這次啟動沒有載入任何外掛程式（應用程式是帶著 --no-plugins 啟動的）。在這裡改動的開關會儲存下來，下次正常啟動時生效。',
    'No plugins were loaded at startup because StarBench was launched with --no-plugins. Your changes here are saved and will apply at the next normal startup.'
  ],
  [
    '插件的开关和设置现在读不到，所以还没有启动插件。读到后会自动启动，在那之前不能改。',
    '外掛程式的開關和設定現在讀不到，所以還沒有啟動外掛程式。讀到後會自動啟動，在那之前不能改。',
    'Plugin switches and settings cannot be read right now, so plugins have not started. They will start automatically when the settings can be read. Until then you cannot change them.'
  ],
  ['打开插件文件夹', '開啟外掛程式資料夾', 'Open plugins folder'],
  [
    '还没有插件。把插件文件夹放进插件目录，然后点“刷新”。修改插件的文件后点它的“重新加载”。',
    '還沒有外掛程式。把外掛程式資料夾放進外掛程式目錄，然後點「重新整理」。修改外掛程式的檔案後點它的「重新載入」。',
    'No plugins yet. Place a plugin folder in the plugins directory, then select “Refresh”. After editing its files, select “Reload” on that plugin.'
  ],
  ['随应用一起安装的插件', '隨應用程式一起安裝的外掛程式', 'Plugins installed with the app'],
  ['内置插件', '內建外掛程式', 'Built-in plugin'],
  [
    '对话：能看到对话里说的话，也能用自己起的名字往对话里写消息',
    '對話：能看到對話裡說的話，也能用自己起的名稱往對話裡寫訊息',
    'Conversations: can read what is said and post messages under a name the plugin chooses'
  ],
  ['已加载到窗口里', '已載入到視窗裡', 'Loaded in the window'],
  ['正在加载…', '正在載入…', 'Loading…'],
  ['界面：{0}', '介面：{0}', 'Interface: {0}'],
  ['上一次的运行还没有完全停下来：', '上一次的執行還沒有完全停下來：', 'The previous run has not fully stopped: '],
  ['还没有完全停下来：', '還沒有完全停下來：', 'Not fully stopped: '],
  ['{0}插件 {1} 的面板', '{0}外掛程式 {1} 的面板', '{0} panel for plugin {1}'],
  ['打开面板', '開啟面板', 'Open panel'],
  [
    '停掉再启动这个插件，读入它文件夹里改动过的内容',
    '停掉再啟動這個外掛程式，讀入它資料夾裡改動過的內容',
    'Stop and restart this plugin to load changes from its folder'
  ],
  ['重新加载插件 {0}', '重新載入外掛程式 {0}', 'Reload plugin {0}'],
  ['重新加载', '重新載入', 'Reload'],
  ['启用插件 {0}', '啟用外掛程式 {0}', 'Enable plugin {0}'],
  ['已停用插件“{0}”', '已停用外掛程式「{0}」', 'Disabled plugin “{0}”'],
  ['需要时可以在插件页里重新打开。', '需要時可以在外掛程式頁裡重新開啟。', 'You can enable it again on the Plugins page.'],
  ['没有停用插件“{0}”', '沒有停用外掛程式「{0}」', 'Could not disable plugin “{0}”'],
  [
    '应用还在运行。如果有功能不正常，请重启应用。{0}\n{1}',
    '應用程式還在執行。如果有功能不正常，請重新啟動應用程式。{0}\n{1}',
    'The app is still running. If a feature stops working, restart StarBench.{0}\n{1}'
  ],
  ['也可能是某个插件引起的。', '也可能是某個外掛程式引起的。', ' A plugin may also have caused this.'],
  ['到 GitHub 反馈', '到 GitHub 意見回饋', 'Report on GitHub'],
  ['插件“{0}”在后台出错了', '外掛程式「{0}」在背景出錯了', 'Plugin “{0}” encountered a background error'],
  [
    'StarBench 照常运行，但这个插件可能不正常了。\n{0}',
    'StarBench 照常執行，但這個外掛程式可能不正常了。\n{0}',
    'StarBench is still running, but this plugin may no longer work properly.\n{0}'
  ],
  ['停用这个插件', '停用這個外掛程式', 'Disable this plugin'],
  [
    '插件“{0}”没有在运行，却还在出错',
    '外掛程式「{0}」沒有在執行，卻還在出錯',
    'Plugin “{0}” is still reporting errors after it stopped'
  ],
  [
    '它之前启动的东西没有全部停下来，重启 StarBench 就会停。\n{0}',
    '它之前啟動的東西沒有全部停下來，重新啟動 StarBench 就會停。\n{0}',
    'Some work it started is still running. Restart StarBench to stop it.\n{0}'
  ],
  [
    '它可能还在和这一次同时运行，一般重启 StarBench 后就只剩这一次。',
    '它可能還在和這一次同時執行，一般重新啟動 StarBench 後就只剩這一次。',
    'The previous run may still be running alongside this one. Restarting StarBench usually leaves only the current run.'
  ],
  [
    '可能还有东西在运行，一般重启 StarBench 就会停。',
    '可能還有東西在執行，一般重新啟動 StarBench 就會停。',
    'Something may still be running. Restarting StarBench usually stops it.'
  ],
  [
    '插件“{0}”上一次的运行还没有完全停下来',
    '外掛程式「{0}」上一次的執行還沒有完全停下來',
    'The previous run of plugin “{0}” has not fully stopped'
  ],
  [
    '已停用插件“{0}”，但它还没有完全停下来',
    '已停用外掛程式「{0}」，但它還沒有完全停下來',
    'Plugin “{0}” was disabled but has not fully stopped'
  ],
  // The tabs of the plugins page, and the MCP servers in one of them (McpPanel.tsx, main/mcp.ts).
  ['分类', '分類', 'Sections'],
  ['已停用，工具不会发给模型', '已停用，工具不會傳給模型', 'Off. Its tools are not sent to the model'],
  ['正在连接…', '正在連線…', 'Connecting…'],
  ['没有连上', '沒有連上', 'Not connected'],
  ['启动 {0} 秒', '啟動 {0} 秒', 'Started in {0} s'],
  [
    '工具的名称、说明和参数格式加起来，按字数估算。每发一条消息，这些都会一起发给模型：会占上下文，也会多花一点钱。用不到的服务器停用就能省下来。',
    '工具的名稱、說明和參數格式加起來，依字數估算。每傳一則訊息，這些都會一起傳給模型：會佔用上下文，也會多花一點錢。用不到的伺服器停用就能省下來。',
    'Estimated from the length of the tools’ names, descriptions, and parameter formats. All of this is sent to the model with every message, so it takes up context and costs a little more. Turn off servers you don’t need to save it.'
  ],
  ['约 {0} Token', '約 {0} Token', 'about {0} tokens'],
  ['{0} 个工具', '{0} 個工具', '{0} tools'],
  ['1 个工具', '1 個工具', '1 tool'],
  ['{0} 个服务器', '{0} 個伺服器', '{0} servers'],
  ['1 个服务器', '1 個伺服器', '1 server'],
  ['现在没有 MCP 工具会发给模型。', '現在沒有 MCP 工具會傳給模型。', 'No MCP tools are sent to the model right now.'],
  ['现在每条消息都会带上 {0}的 {1}，约 {2} Token。', '現在每則訊息都會帶上 {0}的 {1}，約 {2} Token。', 'Every message now carries {1} from {0}, about {2} tokens.'],
  ['添加 MCP 服务器', '新增 MCP 伺服器', 'Add MCP server'],
  ['用一条命令在这台电脑上启动', '用一行命令在這台電腦上啟動', 'Started by a command on this computer'],
  ['填网址，连到别处的服务器', '填寫網址，連到其他地方的伺服器', 'A server elsewhere, reached by its URL'],
  ['粘贴 JSON 配置', '貼上 JSON 設定', 'Paste JSON configuration'],
  ['从别的应用复制来的 mcpServers', '從其他應用程式複製來的 mcpServers', 'mcpServers copied from another app'],
  ['直接编辑 mcp.json', '直接編輯 mcp.json', 'Edit mcp.json directly'],
  ['高级', '進階', 'Advanced'],
  ['名称（模型看到的工具名会带上它）', '名稱（模型看到的工具名稱會帶上它）', 'Name (part of the tool names the model sees)'],
  ['例如 filesystem', '例如 filesystem', 'e.g. filesystem'],
  ['命令', '命令', 'Command'],
  ['例如 npx', '例如 npx', 'e.g. npx'],
  ['参数（一行一个）', '參數（一行一個）', 'Arguments (one per line)'],
  ['工作文件夹（可以不填）', '工作資料夾（可以不填）', 'Working folder (optional)'],
  ['网址', '網址', 'URL'],
  ['环境变量', '環境變數', 'Environment variables'],
  ['请求头', '請求標頭', 'Request headers'],
  ['没有。', '沒有。', 'None.'],
  ['变量名', '變數名稱', 'Variable name'],
  ['请求头名', '標頭名稱', 'Header name'],
  ['已加密保存', '已加密儲存', 'Saved encrypted'],
  ['值不显示', '值不顯示', 'Value hidden'],
  ['更换', '更換', 'Replace'],
  ['值（会加密保存）', '值（會加密儲存）', 'Value (saved encrypted)'],
  ['删掉这一项', '刪除這一項', 'Remove this entry'],
  ['＋ 添加变量', '＋ 新增變數', '+ Add variable'],
  ['＋ 添加请求头', '＋ 新增請求標頭', '+ Add header'],
  [
    '环境变量的值会用系统凭据加密后保存在本机，表单里不显示；换电脑或换 Windows 账户后要重新填。',
    '環境變數的值會用系統認證資訊加密後儲存在本機，表單裡不顯示；更換電腦或 Windows 帳戶後要重新填寫。',
    'Environment variable values are encrypted with your system credentials and saved on this computer. They are not shown here. Re-enter them after changing computers or Windows accounts.'
  ],
  [
    '请求头的值会用系统凭据加密后保存在本机，表单里不显示；换电脑或换 Windows 账户后要重新填。',
    '請求標頭的值會用系統認證資訊加密後儲存在本機，表單裡不顯示；更換電腦或 Windows 帳戶後要重新填寫。',
    'Request header values are encrypted with your system credentials and saved on this computer. They are not shown here. Re-enter them after changing computers or Windows accounts.'
  ],
  [
    '删除 {0}？它会从 mcp.json 里拿掉，它的工具也不再发给模型。',
    '刪除 {0}？它會從 mcp.json 中移除，它的工具也不再傳給模型。',
    'Delete {0}? It is removed from mcp.json, and its tools are no longer sent to the model.'
  ],
  ['先不删', '先不刪', 'Keep it'],
  ['删除这个服务器', '刪除這個伺服器', 'Delete this server'],
  ['添加并连接', '新增並連線', 'Add and connect'],
  ['从粘贴的配置里找到 {0}', '從貼上的設定裡找到 {0}', 'Found {0} in the pasted configuration'],
  ['已经有同名的，会替换它', '已經有同名的，會取代它', 'Replaces the server of the same name'],
  ['{0} 个值会加密保存', '{0} 個值會加密儲存', '{0} values will be saved encrypted'],
  ['1 个值会加密保存', '1 個值會加密儲存', '1 value will be saved encrypted'],
  ['返回修改', '返回修改', 'Back'],
  ['添加勾选的', '新增勾選的', 'Add selected'],
  [
    '其他应用（Claude Desktop、Cursor、VS Code 等）的 mcpServers 配置可以直接贴进来，先列出会加哪些，再由你勾选添加。贴进来的密钥会加密保存。',
    '其他應用程式（Claude Desktop、Cursor、VS Code 等）的 mcpServers 設定可以直接貼上，會先列出要新增哪些，再由你勾選新增。貼上的金鑰會加密儲存。',
    'Paste an mcpServers configuration from another app, such as Claude Desktop, Cursor, or VS Code. You will see which servers it adds and choose them. Pasted secrets are saved encrypted.'
  ],
  ['JSON 配置', 'JSON 設定', 'JSON configuration'],
  ['识别', '辨識', 'Read'],
  ['直接编辑 mcp.json（高级）', '直接編輯 mcp.json（進階）', 'Edit mcp.json directly (advanced)'],
  [
    '格式和其他应用通用。加密保存的值写作 {0}：留着它就是不改；要换值就填新的，或在列表里点那一行的编辑按钮。',
    '格式和其他應用程式通用。加密儲存的值寫作 {0}：保留它就是不變更；要換值就填新的，或在清單裡點那一列的編輯按鈕。',
    'The format is shared with other apps. Encrypted values appear as {0}: leave it to keep the value, or type a new one, or use the edit button on its row in the list.'
  ],
  ['<已加密>', '<已加密>', '<encrypted>'],
  [
    '写作 {0} 的值写法不对，所以没有显示：值要是一段带引号的文字。换成真正的值才能保存；想看原来写了什么，用别的编辑器打开 mcp.json。',
    '寫作 {0} 的值寫法不對，所以沒有顯示：值要是一段帶引號的文字。換成真正的值才能儲存；想看原來寫了什麼，用別的編輯器開啟 mcp.json。',
    'A value that appears as {0} is not written the way mcp.json takes it, so it is not shown: a value has to be text in quotes. Replace it with the real value to save. To see what was written, open mcp.json in another editor.'
  ],
  ['<已隐藏>', '<已隱藏>', '<hidden>'],
  [
    '“{0}”还写着 {1}，没有保存。请换成真正的值，要写成一段带引号的文字。',
    '「{0}」還寫著 {1}，沒有儲存。請換成真正的值，要寫成一段帶引號的文字。',
    '“{0}” still says {1}, so nothing was saved. Replace it with the real value, as text in quotes.'
  ],
  ['搜索 MCP 服务器或工具', '搜尋 MCP 伺服器或工具', 'Search MCP servers or tools'],
  ['服务器', '伺服器', 'Servers'],
  ['还没有 MCP 服务器。点右上的“添加”开始。', '還沒有 MCP 伺服器。點右上的「新增」開始。', 'No MCP servers yet. Use “Add” at the upper right to start.'],
  ['没有名字或工具里带“{0}”的服务器。', '沒有名稱或工具裡含「{0}」的伺服器。', 'No server has “{0}” in its name or tools.'],
  ['{0}：收起工具', '{0}：收合工具', '{0}: hide tools'],
  ['{0}：展开工具', '{0}：展開工具', '{0}: show tools'],
  ['重试', '重試', 'Retry'],
  ['启用 MCP 服务器 {0}', '啟用 MCP 伺服器 {0}', 'Enable MCP server {0}'],
  ['停用中。打开开关、连上以后才看得到它的工具。', '已停用。開啟開關並連上以後，才看得到它的工具。', 'Off. Turn it on and connect to see its tools.'],
  ['连上以后才看得到它的工具。', '連上以後才看得到它的工具。', 'Its tools show once it is connected.'],
  ['这个服务器没有工具。', '這個伺服器沒有工具。', 'This server has no tools.'],
  ['模型看到的名字前面还有 {0}：', '模型看到的名稱前面還有 {0}：', 'The model sees each name with {0} in front:'],
  ['请填写名称。', '請填寫名稱。', 'Enter a name.'],
  ['请填写命令或网址，两样只填一样。', '請填寫命令或網址，兩者只填一個。', 'Enter a command or a URL, not both.'],
  ['环境变量和请求头的名称不能是空的。', '環境變數和請求標頭的名稱不能是空的。', 'Names of environment variables and request headers cannot be empty.'],
  ['“{0}”写了两次。', '「{0}」寫了兩次。', '“{0}” is listed twice.'],
  ['粘贴的内容里没有 mcpServers（或 VS Code 用的 servers）。', '貼上的內容裡沒有 mcpServers（或 VS Code 用的 servers）。', 'The pasted text has no mcpServers (or servers, as VS Code writes it).'],
  ['粘贴的配置里一个服务器也没有。', '貼上的設定裡一個伺服器也沒有。', 'The pasted configuration has no servers.'],
  [
    '服务器“{0}”里的“{1}”写着 {2}，可之前没有保存过它的值。请直接填写这个值。',
    '伺服器「{0}」的「{1}」寫著 {2}，但之前沒有儲存過它的值。請直接填寫這個值。',
    'In server “{0}”, “{1}” says {2}, but no value was saved for it before. Enter the value itself.'
  ],
  [
    'mcp.json 现在不是有效的配置，没有改动。请先用“直接编辑 mcp.json”改好。',
    'mcp.json 現在不是有效的設定，沒有變更。請先用「直接編輯 mcp.json」修正。',
    'mcp.json is not a valid configuration right now, so nothing was changed. Fix it first with “Edit mcp.json directly”.'
  ],
  ['JSON 格式无效：第 {0} 行第 {1} 列附近有错。', 'JSON 格式無效：第 {0} 行第 {1} 列附近有錯。', 'Not valid JSON: something is wrong near line {0}, column {1}.'],
  ['JSON 格式无效。', 'JSON 格式無效。', 'Not valid JSON.'],
  [
    '这些工具太大，没有提供给模型（说明和参数超过 {0} Token）：{1}',
    '這些工具太大，沒有提供給模型（說明和參數超過 {0} Token）：{1}',
    'These tools are too large and were not offered to the model (description and parameters over {0} tokens): {1}'
  ],
  [
    '有 {0} 个工具没有提供给模型：这个服务器的工具加起来超过了 {1} Token。',
    '有 {0} 個工具沒有提供給模型：這個伺服器的工具加起來超過了 {1} Token。',
    'Tools not offered to the model: {0}. This server’s tools together would take more than {1} tokens.'
  ],
  [
    '有 {0} 个工具没有提供给模型：所有 MCP 服务器的工具加起来超过了 {1} Token。',
    '有 {0} 個工具沒有提供給模型：所有 MCP 伺服器的工具加起來超過了 {1} Token。',
    'Tools not offered to the model: {0}. The tools of all MCP servers together would take more than {1} tokens.'
  ],
  [
    'mcp.json 现在不是有效的 JSON，没有改动。请先用别的编辑器把它改好。',
    'mcp.json 現在不是有效的 JSON，沒有變更。請先用別的編輯器把它修正。',
    'mcp.json is not valid JSON right now, so nothing was changed. Fix it in another editor first.'
  ],
  [
    'mcp.json 现在不是有效的 JSON，所以这里不显示它的内容，也不能从这里保存。请用别的编辑器把它改好；保存之后，这一页会自己读到。',
    'mcp.json 現在不是有效的 JSON，所以這裡不顯示它的內容，也不能從這裡儲存。請用別的編輯器把它修正；儲存之後，這一頁會自己讀到。',
    'mcp.json is not valid JSON right now, so its contents are not shown here and it cannot be saved from here. Fix it in another editor; once it is saved, this page reads it by itself.'
  ],
  ['mcp.json 里没有叫“{0}”的服务器。', 'mcp.json 裡沒有叫「{0}」的伺服器。', 'mcp.json has no server named “{0}”.'],
  ['已经有叫“{0}”的服务器了。', '已經有叫「{0}」的伺服器了。', 'A server named “{0}” already exists.'],
  ['“{0}”还没有保存过值，请填写。', '「{0}」還沒有儲存過值，請填寫。', '“{0}” has no saved value yet. Enter one.'],
  ['没有选中要添加的服务器。', '沒有選取要新增的伺服器。', 'No servers were selected.'],
  ['搜索 Skills', '搜尋 Skills', 'Search Skills'],
  ['没有名字或说明里带“{0}”的 Skill。', '沒有名稱或說明裡含「{0}」的 Skill。', 'No Skill has “{0}” in its name or description.'],
  ['服务器不能叫 __proto__。', '伺服器不能叫 __proto__。', 'A server cannot be named __proto__.'],
  [
    '网址换到了别的地方，已保存的请求头“{0}”不会发过去，请重新填写。',
    '網址換到了別的地方，已儲存的請求標頭「{0}」不會傳過去，請重新填寫。',
    'The URL now points somewhere else, so the saved header “{0}” is not sent there. Enter it again.'
  ],
  [
    '网址换到了别的地方：已保存的请求头不会发过去，请重新填写。',
    '網址換到了別的地方：已儲存的請求標頭不會傳過去，請重新填寫。',
    'The URL now points somewhere else: the saved headers are not sent there. Enter them again.'
  ],
  [
    '服务器“{0}”的网址换到了别的地方，请求头“{1}”写着 {2}，已保存的值不会发过去。请直接填写这个值。',
    '伺服器「{0}」的網址換到了別的地方，請求標頭「{1}」寫著 {2}，已儲存的值不會傳過去。請直接填寫這個值。',
    'The URL of server “{0}” now points somewhere else, and header “{1}” says {2}: the saved value is not sent there. Enter the value itself.'
  ],
  [
    '“{0}”写着 {1}：这是“直接编辑 mcp.json”里代替值的占位符，不是真正的值。请换成真正的值。',
    '「{0}」寫著 {1}：這是「直接編輯 mcp.json」裡代替值的預留位置，不是真正的值。請換成真正的值。',
    '“{0}” says {1}: that is the placeholder for a value in “Edit mcp.json directly”, not the value itself. Put the real value in its place.'
  ],
  ['参数不加密，会照原样写进 mcp.json：令牌之类请放进环境变量。', '參數不加密，會照原樣寫進 mcp.json：令牌之類請放進環境變數。', 'Arguments are not encrypted and are written to mcp.json as they are: put tokens in environment variables.'],
  ['网址不加密，会照原样写进 mcp.json：令牌之类请放进请求头。', '網址不加密，會照原樣寫進 mcp.json：令牌之類請放進請求標頭。', 'The URL is not encrypted and is written to mcp.json as it is: put tokens in request headers.']
] as const
