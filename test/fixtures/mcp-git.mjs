// An MCP server for the test of what a local server is started with for git (test/mcp-git.test.ts).
// It tells the value of a variable it was started with, and how git ends and what it reads as the
// server asks it for a setting. The git to start is its one argument.
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { spawnSync } from 'node:child_process'

const server = new Server({ name: 'git-fixture', version: '1.0.0' }, { capabilities: { tools: {} } })

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    { name: 'variable', description: 'The value of a variable the server was started with', inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
    { name: 'setting', description: 'How git ends as it is asked for a setting, and what it reads', inputSchema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] } }
  ]
}))

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params
  if (name === 'variable') return { content: [{ type: 'text', text: process.env[String(args.name)] ?? '(unset)' }] }
  const read = spawnSync(process.argv[2], ['config', '--get', String(args.key)], { encoding: 'utf8', windowsHide: true })
  return { content: [{ type: 'text', text: `${read.status}: ${read.stdout.trim()}` }] }
})

await server.connect(new StdioServerTransport())
