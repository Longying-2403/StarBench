// What the app calls a local model is one whose address is on this computer or on the local network
// (isLocalAddress). The sentences that say which memories only such a model may use, and where what a
// connector reads goes with such a model, say both places, in every language of the interface.
import assert from 'node:assert/strict'
import test from 'node:test'
import { UI_LANGUAGES } from '../src/shared/ui-language.ts'
import { uiCopy } from '../src/shared/ui-text.ts'

/**
 * Each sentence as it was reviewed, in zh-CN, zh-Hant and English: the option of a memory, the line in a
 * conversation that tells why a cloud model starts later, the connectors' sentence on where content goes, and
 * the Models page's opening sentence on what can be connected.
 */
const REVIEWED: readonly (readonly [string, string, string])[] = [
  ['只给本机或局域网里的模型用', '僅供本機或區域網路模型使用', 'Only for models on this computer or the local network'],
  [
    '前面的对话可能用过只给本机或局域网里的模型用的记忆，不能发给云端模型。所以「{0}」只看得到这条消息和后面的内容，以后换别的云端模型也一样。前面的消息都还在。',
    '先前的對話可能用過僅供本機或區域網路模型使用的記憶，因此不能傳送給雲端模型。「{0}」只能看到這則訊息和之後的內容。之後即使改用其他雲端模型也一樣。先前的訊息仍然保留。',
    'Earlier messages may have used memories restricted to models on this computer or the local network and cannot be sent to cloud models. “{0}” can see only this message and what follows. The same applies if you switch to another cloud model. The earlier messages are still here.'
  ],
  [
    '模型读到的内容（包括私人仓库里的）会发给这个对话所用的模型服务；用本机或局域网里的模型时，会发到运行这个模型的机器：这台电脑，或者局域网里的另一台。',
    '模型讀到的內容（包括私人儲存庫中的）會傳給這個對話所使用的模型服務；使用本機或區域網路內的模型時，會傳到執行這個模型的電腦：這台電腦，或區域網路中的另一台。',
    'What the model reads, including the contents of private repositories, is sent to the model service that the conversation uses; with a model on this computer or the local network, it goes to the machine that runs the model: this computer, or another one on the local network.'
  ],
  [
    '可以添加多个模型服务，各用各的 API Key，也可以用 ChatGPT 套餐登录，或者连接本机或局域网里运行的本地模型。用哪个模型，在输入框右下角点模型名切换。',
    '可以新增多個模型服務，各用各的 API Key，也可以用 ChatGPT 方案登入，或者連線本機或區域網路內執行的本地模型。用哪個模型，在輸入框右下角點模型名切換。',
    'Add multiple model services with separate API keys, sign in with a ChatGPT plan, or connect a model running on this computer or the local network. Switch models at the lower right of the message box.'
  ]
]

/** Where each language stands in a row, how it names the two places, and the way of saying that only this computer is meant. */
const WORDS: Record<string, { at: number; places: readonly RegExp[]; alone: RegExp }> = {
  'zh-CN': { at: 0, places: [/本机|这台电脑/, /局域网/], alone: /模型[^。]*留在这台电脑/ },
  'zh-Hant': { at: 1, places: [/本機|這台電腦/, /區域網路/], alone: /模型[^。]*留在這台電腦/ },
  en: { at: 2, places: [/this computer/, /local network/], alone: /model[^.]*stays on this computer/i }
}

test('the memory option, its line in a conversation and the connectors sentence say in every language what was reviewed, naming both places', () => {
  for (const { id } of UI_LANGUAGES) {
    const words = WORDS[id]
    assert.ok(words, `no words for the places in ${id}`)
    for (const row of REVIEWED) {
      const text = uiCopy[id].get(row[0])
      assert.equal(text, row[words.at], `${id}: ${row[0].slice(0, 16)}`)
      for (const place of words.places) assert.match(text ?? '', place, `${id}: ${row[0].slice(0, 16)}`)
    }
  }
})

test('no sentence says that a model keeps what it reads on this computer', () => {
  for (const { id } of UI_LANGUAGES) {
    const { alone } = WORDS[id]
    for (const [key, text] of uiCopy[id]) assert.doesNotMatch(text, alone, `${id}: ${key.slice(0, 16)}`)
  }
})
