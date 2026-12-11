// A pipe that tells how often something went to it. In a test, a link to it stands for one to
// another computer, as the system goes there as well. No network is asked for anything.

import { randomUUID } from 'node:crypto'
import net from 'node:net'
import type { TestContext } from 'node:test'

export interface Pipe {
  /** What a link has to name: the pipe itself, or the folder that it is in. */
  place: string
  /** How often something went to the pipe since this was last asked. */
  looked(): Promise<number>
}

/**
 * Listens at a pipe on Windows until the test has ended. With a `name`, it is called so in the
 * folder that `place` is.
 *
 * Whatever comes to it is told how many have come by then. So `looked` goes there itself, and
 * knows how many came before. No set time is waited for: they are told in the order that they come in.
 */
export async function listen(t: TestContext, name = ''): Promise<Pipe> {
  const place = `\\\\.\\pipe\\starbench-test-${randomUUID()}`
  const at = name ? `${place}\\${name}` : place
  let came = 0
  const server = net.createServer((socket) => {
    socket.on('error', () => {})
    socket.end(`${++came}`)
  })
  await new Promise<void>((resolve, reject) => server.on('error', reject).listen(at, () => resolve()))
  t.after(() => server.close())
  let known = 0
  const looked = async (): Promise<number> => {
    const told = await new Promise<string>((resolve, reject) => {
      let text = ''
      const socket = net.connect(at).setEncoding('utf8')
      socket.on('error', reject).on('data', (part: string) => (text += part)).on('end', () => resolve(text))
    })
    const before = Number(told) - 1
    if (!(before >= known)) throw new Error(`told ${JSON.stringify(told)}, after ${known}`)
    const since = before - known
    known = before + 1
    return since
  }
  return { place, looked }
}
