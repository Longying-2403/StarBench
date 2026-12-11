import { ui } from '../../shared/ui-text.ts'
import { forInterface } from '../interface-language.ts'
import { ProviderFailure } from './types.ts'

/** Name only the destination origin. Paths, query strings and credentials can belong to the service. */
export function redirectNotice(status: number, location: string | null, url: string): { message: string; page: string } {
  let to = ''
  try {
    if (location) to = new URL(location, url).origin
  } catch {
    to = ''
  }
  const named = to && to !== 'null'
  const where = named ? ` to ${to}` : ' elsewhere'
  const page = forInterface(() => named
    ? ui('The service sent the request on to {0} (HTTP {1}). StarBench does not follow it there with the API key; if that is the right address, enter it in Settings.', to, status)
    : ui('The service sent the request on elsewhere (HTTP {0}). StarBench does not follow it there with the API key; if that is the right address, enter it in Settings.', status))
  const message = `The service sent the request on${where} (HTTP ${status}). StarBench does not follow it there with the API key; if that is the right address, enter it in Settings.`
  return { message, page }
}

/** Both SDKs attach the status and response headers when manual redirect handling returns a 3xx. */
export function modelRequestError(err: unknown, url: string): unknown {
  if (!err || typeof err !== 'object' || err instanceof ProviderFailure) return err
  const { status, headers } = err as { status?: number; headers?: Headers }
  if (typeof status !== 'number' || status < 300 || status >= 400 || status === 304 || !(headers instanceof Headers)) return err
  const { message, page } = redirectNotice(status, headers.get('location'), url)
  return new ProviderFailure(message, page)
}
