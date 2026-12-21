// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { describe, expect, it } from 'vitest'
import { further, navigable, returnable, safeRedirect } from './redirect'

describe('further', () => {
  it("carries the server's reason for emailing no code, and the destination", () => {
    expect(further()).toBe('/login/codes')
    expect(further('/')).toBe('/login/codes')
    expect(further('/feeds/a b')).toBe('/login/codes?redirect=%2Ffeeds%2Fa+b')
    expect(further(undefined, 'too_many_codes')).toBe(
      '/login/codes?code=too_many_codes'
    )
    expect(further('/feeds/', 'unable_to_send')).toBe(
      '/login/codes?code=unable_to_send&redirect=%2Ffeeds%2F'
    )
  })
})

describe('navigable', () => {
  it('accepts the provider URLs an OAuth begin legitimately returns', () => {
    expect(navigable('https://accounts.google.com/o/oauth2/v2/auth?x=1')).toBe(
      true
    )
    expect(
      navigable('http://localhost:8081/_/auth/oauth/github/callback')
    ).toBe(true)
  })

  it('refuses schemes that execute rather than navigate', () => {
    // The whole point: login runs in the top window with the session cookie,
    // so window.location.href = 'javascript:...' would run script there.
    expect(navigable('javascript:fetch("/_/token")')).toBe(false)
    expect(navigable('JavaScript:alert(1)')).toBe(false)
    expect(navigable('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(navigable('blob:https://example.com/abc')).toBe(false)
    expect(navigable('vbscript:msgbox')).toBe(false)
  })

  it('refuses an empty, relative or unparseable value', () => {
    // Not resolved against our origin: '' would otherwise read as the current
    // page and reload it, and a relative path is never what a begin returns.
    expect(navigable('')).toBe(false)
    expect(navigable('   ')).toBe(false)
    expect(navigable('/login/')).toBe(false)
    expect(navigable('//accounts.google.com/x')).toBe(false)
  })
})

describe('returnable', () => {
  it("follows a client's redirect in any scheme a browser leaves for", () => {
    expect(returnable('https://tusky.example/cb?code=1')).toBe(true)
    expect(returnable('http://127.0.0.1:8080/cb?code=1')).toBe(true)
    expect(returnable('tusky://oauth?code=1')).toBe(true)
    expect(returnable('org.example.app:/cb?code=1')).toBe(true)
  })

  it('refuses a scheme the browser runs or reads locally', () => {
    expect(returnable('javascript:fetch("/_/token")')).toBe(false)
    expect(returnable('JavaScript:alert(1)')).toBe(false)
    expect(returnable('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(returnable('vbscript:msgbox')).toBe(false)
    expect(returnable('file:///etc/passwd')).toBe(false)
    expect(returnable('blob:https://example.com/abc')).toBe(false)
    expect(returnable('about:blank')).toBe(false)
  })

  it('refuses an empty or relative value', () => {
    expect(returnable('')).toBe(false)
    expect(returnable('/login/')).toBe(false)
  })
})

describe('safeRedirect', () => {
  it('keeps a same-origin path', () => {
    expect(safeRedirect('/feeds/')).toBe('/feeds/')
    expect(safeRedirect('/wikis/x?a=1#b')).toBe('/wikis/x?a=1#b')
  })

  it('falls back for off-origin and protocol-relative values', () => {
    expect(safeRedirect('https://evil.example/x', '/')).toBe('/')
    expect(safeRedirect('//evil.example/x', '/')).toBe('/')
    expect(safeRedirect('/\\evil.example', '/')).toBe('/')
  })

  it('falls back for a path that resolves to another host', () => {
    // Each resolves on this origin to the pathname '//evil.example/...',
    // which a location reads as protocol-relative.
    for (const value of [
      '/.//evil.example/x',
      '/a/..//evil.example/x',
      '/%2e//evil.example/',
      '/login/../..//evil.example',
    ]) {
      expect(safeRedirect(value, '/')).toBe('/')
    }
  })
})
