// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
// Maps an oauth_error query code from the server-side callback to a toast
// message. Defined in one place so the login page, auth settings page, and any
// future caller all render the same strings.
import { i18n } from '@lingui/core'
import { msg } from '@lingui/core/macro'
import { providerName } from '@mochi/web'
import { oauthProviderKeys } from '@/lib/oauth-providers'

// Whether `provider` is one this app offers, the only kind a message names:
// it comes from a query parameter, so naming anything else would put
// attacker-written text in the page's own error. Any other, or none, takes
// the message's sentence that names no provider.
const offered = (provider?: string): provider is string =>
  provider !== undefined &&
  (oauthProviderKeys as readonly string[]).includes(provider)

export function oauthErrorMessage(code: string, provider?: string): string {
  switch (code) {
    case 'access_denied':
      return i18n._(msg`Sign-in cancelled`)
    case 'signup_disabled':
      return i18n._(msg`New accounts are disabled on this server`)
    case 'email_exists':
      return offered(provider)
        ? i18n._(
            msg`An account with that email already exists. Sign in first, then link ${providerName(provider)} from your auth settings.`
          )
        : i18n._(
            msg`An account with that email already exists. Sign in first, then link the account you used from your auth settings.`
          )
    case 'email_unverified':
      return offered(provider)
        ? i18n._(msg`Your ${providerName(provider)} email is not verified`)
        : i18n._(msg`The email on that account is not verified`)
    case 'oauth_disallowed':
      return i18n._(msg`Your account requires a passkey to sign in`)
    case 'already_linked':
      return offered(provider)
        ? i18n._(
            msg`That ${providerName(provider)} account is already linked to another user`
          )
        : i18n._(msg`That account is already linked to another user`)
    case 'state_invalid':
      return i18n._(msg`Login session expired, please try again`)
    case 'suspended':
      return i18n._(msg`Your account has been suspended`)
    case 'unknown_provider':
      return i18n._(msg`That sign-in provider is not available`)
    case 'provider_error':
    default:
      return i18n._(msg`Sign-in failed, please try again`)
  }
}
