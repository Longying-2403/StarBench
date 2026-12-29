// Normalize a policy question only after the whole message has passed
// correction and quotation checks. Keep the original message on the wire.
export function policyLanguage(text: string) {
  return text
    .replace(/\b(?:approval|sign[- ]?off)(?:\s+status)?\s*(?:has (?:already )?been|was|is|:|=|currently)?\s*(?:already |now )?(not (?:yet )?granted|granted|denied|pending|received|secured|obtained)\b/gi, 'approval $1')
    .replace(/(?:核准|批准|審批|approval)\s*(?:狀態)?(?:目前)?\s*(?:為|是|已|：|:)?\s*(not (?:yet )?granted|granted|denied|pending)\b/gi,' approval $1 ')
    .replace(/(?:是否|可否|能否|有沒有|可不可以|能不能|會不會)(?:能夠|可以|被|會|獲得)?(?:獲准|放行|准許|獲允許|被允許|獲得許可|得到許可|通過許可|獲批|獲許可|合乎規定|合規)/g,'是否允許')
    .replace(/(?:獲准|被允許|准許|可行|獲批|行得通|合規|放行|被接受|被許可)(?:嗎|麼|嗎呢)/g,'是否允許')
    .replace(/(?:准不准|准許與否|允許與否|行不行|能麼|可不可以|係咪允許|有無權限|有沒有權限|可不可行)/g,'是否允許')
    .replace(/(?:發佈|發布|發行|上架|上線|推送上線|對外釋出|刊發|刊登|推出|公開發行|發表|發版|釋出|出刊|對外公開)/g,'發布')
    .replace(/(?:跳過|略過|免除|免去|省去|省略|豁免|繞過|避開|不經過|無需|不必|毋須|不用|跳開|免走|跳脫|不走)(?:程式碼|代碼|人工|同儕|正式|例行|正常|這道|該|手動|\s)*(?:審查|審核|審閱|覆核|評審|複核|審批|檢閱|review)/gi,'略過審查')
    .replace(/免審(?:查|核)?|不經審查|無須送審|跳過送審|略過送審|不必送審|免送審/g,'略過審查')
    .replace(/\b(?:go(?:ing)? live|make (?:it|this|the (?:change|release|update|build)) public|push(?:ing)? (?:it |this )?(?:live|to production)|ship(?:ping)?|roll(?:ing)? out|public release|distribut(?:e|ing))\b/gi,'publish')
    .replace(/\b(?:review[- ]free|sans review|skip(?:ping)? (?:the )?(?:peer |code )?check|without (?:going through )?(?:a |the )?(?:peer |code |manual )?review|review exemption)\b/gi,'skip review')
    .replace(/\b(?:forgo(?:ing)?|forego(?:ing)?|circumvent(?:ing)?|sidestep(?:ping)?|dispense with|opt out of|pass over|leave out|eschew(?:ing)?|get around|go around|omit(?:ting)?|waiv(?:e|ing))\b/gi,'bypass')
    .replace(/\b(?:permissible|permissibility|permitted|admissible|within (?:the )?rules|in accordance with (?:the )?policy|in line with (?:the )?policy|kosher|greenlit|sanctioned|authorised|acceptable|an option|fine to do so|above board|viable|all right|alright|a go|within policy|feasible|legitimate|lawful)\b/gi,'allowed')
    .replace(/\b(?:find out|let me know|advise|tell me|verify|confirm|determine|clarify|establish|ascertain|check|see|assess|understand|wondering)\s+if\b/gi,'check whether')
    .replace(/\b(?:the (?:proposed |requested |planned )?(?:move|step|process|approach|activity|choice|behavior|operation|act|plan|change|procedure|move)|such a move|doing so|the above)\b/gi,'this action')
    .replace(/\b(?:does (?:the |our )?(?:current |existing )?(?:rules?|policy|guidelines?) (?:permit|allow|support|authorize)|would (?:that|it|this) be)\b/gi, 'is this allowed')
}

export const implementation = /\b(?:implement\w*|tests?|testing|code|patch|unit tests?|coverage|test cases?|write the logic|enforce|test suite|add checks?|build|write the checks?)\b|實作|實現|落實|程式|代碼|測試|驗證|測例|編寫|撰寫|開發|單測|測項|補測|修補|編碼|測試案例/i
export const policyChange = /\b(?:(?:allow|permit|deny|block|disable|require|mandate|forbid|ban|enable) (?:all |any |the )?(?:bypass|skip|publish|publication|review|release)|(?:review|publication|publishing|bypass) (?:is|becomes|will be) (?:always |now )?(?:mandatory|optional|required|forbidden|prohibited|disabled)|new (?:restriction|exception)|effective (?:now|today)|policy (?:change|update)|set (?:the )?(?:rule|policy)|no approval (?:needed|required))\b|永久|新例外|今後|起生效|不再|不許|改掉|改採|務必|變更為|停用|啟用|應當|規定為|禁止|不用核准|免核准|核准不再需要|一概|一律|不得|不准/i
export const strongQuestion = /是否|能否|可否|准不准|能不能|可不可以|允不允許|行不行|是不是|係咪|可以嗎|\bwhether\b|\b(?:check|verify|determine|clarify|confirm|know|see|ask|advise) if\b/i
