import { spawn } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'

if (process.platform !== 'win32') throw new Error('The document reader requires Windows.')
const folder = path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'StarBench-Documents-Dev')
const child = spawn(process.execPath, ['node_modules/electron-vite/bin/electron-vite.js', 'dev'], {
  stdio: 'inherit',
  env: { ...process.env, STARBENCH_DOCUMENTS: '1', STARBENCH_USER_DATA: folder }
})
child.on('exit', (code) => { process.exitCode = code ?? 1 })
