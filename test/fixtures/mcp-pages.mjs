// An MCP server for tests whose list of tools comes in pages, for better or worse. The first argument says how:
//   three    three pages of two tools each, and no more
//   same     every page names the same next page
//   endless  every page names a new next page, and holds no tool
//   growing  every page names a new next page, and holds 50 new tools
//   many     one page with 1001 tools
//   slow     as "endless", each page 100 ms after it was asked for
// It speaks JSON-RPC by itself: a server made with the SDK would be one that behaves.
import readline from 'node:readline'

const mode = process.argv[2]
let page = 0

const tools = (count, from = 0) => Array.from({ length: count }, (_, i) => ({ name: `tool-${from + i + 1}`, inputSchema: { type: 'object' } }))

function list() {
  page++
  const next = `page-${page + 1}`
  if (mode === 'three') return page < 3 ? { tools: tools(2, (page - 1) * 2), nextCursor: next } : { tools: tools(2, 4) }
  if (mode === 'same') return { tools: tools(1), nextCursor: 'again' }
  if (mode === 'growing') return { tools: tools(50, page * 50), nextCursor: next }
  if (mode === 'many') return { tools: tools(1001) }
  return { tools: [], nextCursor: next }
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  const reply = (result) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`)
  if (method === 'initialize') {
    reply({ protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'pages', version: '1.0.0' } })
  } else if (method === 'tools/list') {
    setTimeout(() => reply(list()), mode === 'slow' ? 100 : 0)
  }
})
