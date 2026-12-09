// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { i18n } from '@lingui/core'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { oauthErrorMessage } from './oauth-errors'
import { oauthProviderKeys } from './oauth-providers'

// The messages are translated; main.tsx activates the locale in the app, so
// do the same here with an empty catalog (the source text is what comes back).
beforeAll(() => {
  i18n.load('en', {})
  i18n.activate('en')
})

// The real provider names and redirect rule, without the rest of the
// @mochi/web barrel.
vi.mock('@mochi/web', async () => {
  const names = await vi.importActual<
    typeof import('../../../../../lib/web/src/lib/provider-name')
  >('../../../../../lib/web/src/lib/provider-name')
  const { safeRedirectPath } = await vi.importActual<
    typeof import('../../../../../lib/web/src/lib/safe-navigation')
  >('../../../../../lib/web/src/lib/safe-navigation')
  return { ...names, safeRedirectPath, getRouterBasepath: () => '/' }
})
vi.mock('@/api/auth', () => ({ authApi: { oauthBegin: vi.fn() } }))
vi.mock('@/features/auth/components/brand-icons', () => ({
  BlueskyIcon: () => null,
  FacebookIcon: () => null,
  GoogleIcon: () => null,
  MastodonIcon: () => null,
  MicrosoftIcon: () => null,
  XIcon: () => null,
}))

// The three refusals that name the provider the sign-in was with.
const naming = ['email_exists', 'email_unverified', 'already_linked']

// Each code the callback sends, and one it does not.
const codes = [
  'access_denied',
  'signup_disabled',
  ...naming,
  'oauth_disallowed',
  'state_invalid',
  'suspended',
  'unknown_provider',
  'provider_error',
  'server_error',
]

// Providers a message must not name: none, an empty parameter, a brand this
// app does not offer, a known key in the wrong case, and attacker text.
const unnamed = [
  undefined,
  '',
  'apple',
  'Google',
  'Evil Corp <script>alert(1)</script>',
]

describe('oauthErrorMessage', () => {
  it('names a provider the app offers in each refusal that names one', () => {
    expect(oauthErrorMessage('email_exists', 'google')).toBe(
      'An account with that email already exists. Sign in first, then link Google from your auth settings.'
    )
    expect(oauthErrorMessage('email_unverified', 'github')).toBe(
      'Your GitHub email is not verified'
    )
    expect(oauthErrorMessage('already_linked', 'mastodon')).toBe(
      'That Mastodon account is already linked to another user'
    )
  })

  it('names every provider the app offers', () => {
    const brands: Record<string, string> = {
      bluesky: 'Bluesky',
      facebook: 'Facebook',
      github: 'GitHub',
      google: 'Google',
      mastodon: 'Mastodon',
      microsoft: 'Microsoft',
      x: 'X',
    }
    expect([...oauthProviderKeys].sort()).toEqual(Object.keys(brands).sort())
    for (const key of oauthProviderKeys) {
      for (const code of naming) {
        expect(oauthErrorMessage(code, key)).toContain(` ${brands[key]} `)
      }
    }
  })

  it('says each refusal without a provider where it has none it may name', () => {
    for (const provider of unnamed) {
      expect(oauthErrorMessage('email_exists', provider)).toBe(
        'An account with that email already exists. Sign in first, then link the account you used from your auth settings.'
      )
      expect(oauthErrorMessage('email_unverified', provider)).toBe(
        'The email on that account is not verified'
      )
      expect(oauthErrorMessage('already_linked', provider)).toBe(
        'That account is already linked to another user'
      )
    }
  })

  it('never says "the provider", nor the text of a provider it does not offer', () => {
    for (const code of codes) {
      for (const provider of [...unnamed, ...oauthProviderKeys]) {
        const message = oauthErrorMessage(code, provider)
        expect(message).not.toMatch(/the provider/i)
        expect(message).not.toMatch(/undefined|Evil|script|Apple/)
      }
    }
  })
})
