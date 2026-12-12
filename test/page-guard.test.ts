// Run with: node --test test/page-guard.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guardSession, mayGrant, mayNavigate } from '../src/main/page-guard.ts'
import type { PermissionSession } from '../src/main/page-guard.ts'

test('the packaged page goes nowhere, whatever the address', () => {
  // To a page that is a file, each of these has the same origin as itself.
  for (const target of [
    'file:///C:/Users/someone/Downloads/evil.html',
    'file:///C:/Program%20Files/StarBench/resources/app.asar/out/renderer/index.html',
    'data:text/html,<script>alert(1)</script>',
    'starbench-plugin://ui/debug/index.js',
    'https://example.com/',
    'not an address'
  ]) {
    assert.equal(mayNavigate(target, undefined), false, target)
  }
})

test('while developing, the page reloads from the development server and goes nowhere else', () => {
  const dev = 'http://localhost:5173'
  assert.equal(mayNavigate('http://localhost:5173/', dev), true)
  assert.equal(mayNavigate('http://localhost:5173/src/main.tsx?t=1', dev), true)
  for (const target of ['http://localhost:5174/', 'https://localhost:5173/', 'http://127.0.0.1:5173/', 'file:///C:/page.html', 'data:text/html,x', 'not an address']) {
    assert.equal(mayNavigate(target, dev), false, target)
  }
  assert.equal(mayNavigate('file:///C:/other.html', 'file:///C:/page.html'), false, 'a page that is a file has no origin to go by')
})

test('of what a browser asks permission for, the page has the clipboard and nothing else', () => {
  assert.equal(mayGrant('clipboard-sanitized-write'), true)
  for (const permission of ['clipboard-read', 'media', 'display-capture', 'geolocation', 'notifications', 'openExternal', 'fullscreen', 'pointerLock', 'unknown']) {
    assert.equal(mayGrant(permission), false, permission)
  }
})

test('a guarded session answers checks as it answers requests: the clipboard for the copy buttons, nothing else (E10)', () => {
  let request: Parameters<PermissionSession['setPermissionRequestHandler']>[0] | undefined
  let check: Parameters<PermissionSession['setPermissionCheckHandler']>[0] | undefined
  guardSession({
    setPermissionRequestHandler: (handler) => (request = handler),
    setPermissionCheckHandler: (handler) => (check = handler)
  })
  assert.ok(request && check, 'both handlers are set')
  const granted = (permission: string): boolean => {
    let answer: boolean | undefined
    request?.(null, permission, (given) => (answer = given))
    return answer === true
  }
  assert.equal(check(null, 'clipboard-sanitized-write'), true)
  assert.equal(granted('clipboard-sanitized-write'), true)
  // Fonts are listed after a check alone; devices are asked for after one.
  for (const permission of ['local-fonts', 'hid', 'serial', 'usb', 'clipboard-read', 'media', 'geolocation', 'notifications', 'openExternal', 'fullscreen', 'window-management', 'unknown']) {
    assert.equal(check(null, permission), false, permission)
    assert.equal(granted(permission), false, permission)
  }
})
