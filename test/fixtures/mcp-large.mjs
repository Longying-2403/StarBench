// An MCP server for tests whose tools are large. The first argument says how:
//   one    six tools. One has nearly as much to it as a tool may have, and three have more: one by
//          a little, one by far, and one with a name of 5000 letters as well
//   half   eight tools of about 15,000 tokens each by the app's guess, which one server may have
//   total  twelve such tools, which is more than one server may have
// It speaks JSON-RPC by itself: a server made with the SDK would be one that behaves.
import readline from 'node:readline'

const mode = process.argv[2]

/** Parameters of about so many tokens by the app's guess, which is a quarter of their length. */
const sized = (tokens) => ({ type: 'object', properties: { text: { type: 'string', description: 'x'.repeat(tokens * 4) } } })
const small = { type: 'object' }
const large = (count) => Array.from({ length: count }, (_, i) => ({ name: `large-${i + 1}`, inputSchema: sized(15_000) }))

function list() {
  if (mode === 'one') {
    return {
      tools: [
        { name: 'before', inputSchema: small },
        { name: 'nearly', inputSchema: sized(15_900) },
        { name: 'huge', inputSchema: sized(15_980) },
        { name: 'enormous', inputSchema: sized(400_000) },
        { name: 'n'.repeat(5000), description: 'd'.repeat(100_000), inputSchema: sized(16_100) },
        { name: 'after', inputSchema: small }
      ]
    }
  }
  return { tools: large(mode === 'total' ? 12 : 8) }
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  const reply = (result) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`)
  if (method === 'initialize') {
    reply({ protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'large', version: '1.0.0' } })
  } else if (method === 'tools/list') {
    reply(list())
  }
})
