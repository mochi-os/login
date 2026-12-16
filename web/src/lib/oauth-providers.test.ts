// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { i18n } from '@lingui/core'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthMethodsResponse } from '@/api/types/auth'
import {
  forget,
  hold,
  oauthEnabled,
  oauthProviderKeys,
  oauthProviders,
  providerAsks,
  remember,
  remembered,
  startOauth,
} from './oauth-providers'

const oauthBegin = vi.fn()

// startOauth's refusal is a translated message; main.tsx activates the
// locale in the app, so do the same here with an empty catalog (the source
// text is what comes back).
beforeAll(() => {
  i18n.load('en', {})
  i18n.activate('en')
})

// The real provider names, redirect rule and network sign-in storage, without
// the rest of the @mochi/web barrel.
vi.mock('@mochi/web', async () => {
  const names = await vi.importActual<
    typeof import('../../../../../lib/web/src/lib/provider-name')
  >('../../../../../lib/web/src/lib/provider-name')
  const { safeRedirectPath } = await vi.importActual<
    typeof import('../../../../../lib/web/src/lib/safe-navigation')
  >('../../../../../lib/web/src/lib/safe-navigation')
  const networkSignIn = await vi.importActual<
    typeof import('../../../../../lib/web/src/lib/network-sign-in')
  >('../../../../../lib/web/src/lib/network-sign-in')
  return {
    ...names,
    safeRedirectPath,
    networkSignIn,
    getRouterBasepath: () => '/',
  }
})
vi.mock('@/api/auth', () => ({
  authApi: { oauthBegin: (...args: unknown[]) => oauthBegin(...args) },
}))
vi.mock('@/features/auth/components/brand-icons', () => ({
  BlueskyIcon: () => null,
  FacebookIcon: () => null,
  GoogleIcon: () => null,
  MastodonIcon: () => null,
  MicrosoftIcon: () => null,
  XIcon: () => null,
}))

const methods = (
  oauth?: AuthMethodsResponse['oauth']
): AuthMethodsResponse => ({
  email: true,
  passkey: false,
  recovery: true,
  signup: true,
  ...(oauth ? { oauth } : {}),
})

describe('oauthProviders', () => {
  it('lists the seven providers alphabetically with their brand names', () => {
    expect(oauthProviders.map((p) => p.key)).toEqual([...oauthProviderKeys])
    expect(oauthProviders.map((p) => p.label)).toEqual([
      'Bluesky',
      'Facebook',
      'GitHub',
      'Google',
      'Mastodon',
      'Microsoft',
      'X',
    ])
  })

  it('keeps only the providers the operator turned on', () => {
    const on = {
      facebook: false,
      github: true,
      google: true,
      microsoft: false,
      x: false,
    }
    expect([...oauthEnabled(methods(on))]).toEqual(['github', 'google'])
    expect(oauthEnabled(methods()).size).toBe(0)
  })
})

describe('startOauth', () => {
  beforeEach(() => {
    oauthBegin.mockReset()
    // jsdom reports the navigation it cannot perform on console.error.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('refuses a URL that would execute rather than navigate', async () => {
    oauthBegin.mockResolvedValue({ url: 'javascript:fetch("/_/token")' })
    await expect(startOauth('github')).rejects.toThrow(
      'Could not start sign-in'
    )
    oauthBegin.mockResolvedValue({ url: '' })
    await expect(startOauth('github')).rejects.toThrow(
      'Could not start sign-in'
    )
  })

  it('sends the validated target and the typed email, then navigates', async () => {
    oauthBegin.mockResolvedValue({
      url: 'https://github.com/login/oauth/authorize?x=1',
    })
    await expect(
      startOauth('github', {
        redirect: 'https://evil.example/steal',
        email: 'a@example.com',
      })
    ).resolves.toBeUndefined()
    expect(oauthBegin).toHaveBeenLastCalledWith('github', {
      target: '/',
      email: 'a@example.com',
    })

    await startOauth('google', { redirect: '/feeds/' })
    expect(oauthBegin).toHaveBeenLastCalledWith('google', {
      target: '/feeds/',
      email: undefined,
    })
  })

  it('offers the two networks when the server lists them', () => {
    const methods: AuthMethodsResponse = {
      email: true,
      passkey: false,
      recovery: false,
      signup: true,
      oauth: {
        bluesky: true,
        facebook: false,
        github: false,
        google: false,
        mastodon: true,
        microsoft: false,
        x: false,
      },
    }
    expect([...oauthEnabled(methods)].sort()).toEqual(['bluesky', 'mastodon'])
    expect(oauthProviders.map((p) => p.key)).toEqual([...oauthProviderKeys])
  })

  it('asks a network provider for its server or handle, and no other', () => {
    expect(providerAsks('mastodon')).toBe('server')
    expect(providerAsks('bluesky')).toBe('handle')
    expect(providerAsks('google')).toBeNull()
  })

  it('passes the server or handle to begin', async () => {
    oauthBegin.mockResolvedValue({ url: 'https://mastodon.example/oauth/authorize?x' })
    await startOauth('mastodon', { server: 'mastodon.example' })
    expect(oauthBegin).toHaveBeenCalledWith('mastodon', {
      target: '/',
      email: undefined,
      server: 'mastodon.example',
      handle: undefined,
    })
    oauthBegin.mockResolvedValue({ url: 'https://pds.example/oauth/authorize?y' })
    await startOauth('bluesky', { handle: 'alice.example', redirect: '/feeds/' })
    expect(oauthBegin).toHaveBeenLastCalledWith('bluesky', {
      target: '/feeds/',
      email: undefined,
      server: undefined,
      handle: 'alice.example',
    })
  })
})

describe('forget', () => {
  it("drops every server or handle remembered, and nothing else of the browser's", () => {
    remember('mastodon', 'mastodon.social')
    remember('bluesky', 'alice.bsky.social')
    localStorage.setItem('mochi:language', 'de')
    forget()
    expect(remembered('mastodon')).toBe('')
    expect(remembered('bluesky')).toBe('')
    expect(localStorage.getItem('mochi:language')).toBe('de')
    localStorage.clear()
  })

  it('drops the network sign-in the tab held for a login it never finished', () => {
    hold('mastodon')
    forget()
    expect(sessionStorage.getItem('mochi:network')).toBeNull()
  })
})
