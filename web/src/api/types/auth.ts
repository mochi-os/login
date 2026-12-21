// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.

export interface AuthUser {
  email?: string
  name?: string
}

export interface RequestCodeRequest {
  email: string
}

export interface RequestCodeResponse {
  status: string
  message?: string
}

// join, on every request that may complete a login, asks the server to join
// the browser's pending Mastodon or Bluesky account to it (joining).
export interface VerifyCodeRequest {
  code: string
  join?: boolean
}

export interface VerifyCodeResponse {
  // No success field: /_/auth/verify answers with either the MFA object or a
  // completed login; a refusal is an HTTP error, which throws in the caller.
  user?: AuthUser
  name?: string
  message?: string
  // Whether a completed login added the network account a pending Mastodon
  // or Bluesky sign-in carried; absent when it carried none. The same on
  // every completed login. network names the network of the account it
  // carried, where the server still knew it.
  joined?: boolean
  network?: string
  // MFA fields
  mfa?: boolean
  partial?: string
  remaining?: string[]
}

export type OAuthProvider =
  | 'bluesky'
  | 'facebook'
  | 'github'
  | 'google'
  | 'mastodon'
  | 'microsoft'
  | 'x'

interface OAuthProvidersEnabled {
  bluesky?: boolean
  facebook: boolean
  github: boolean
  google: boolean
  mastodon?: boolean
  microsoft: boolean
  x: boolean
}

export interface AuthMethodsResponse {
  email: boolean
  passkey: boolean
  recovery: boolean
  signup: boolean
  oauth?: OAuthProvidersEnabled
}

export interface OAuthBeginRequest {
  target?: string
  link?: boolean
  // Set on the email-login verification step: binds the OAuth sign-in to the
  // typed account so the callback rejects a different one.
  email?: string
  // A Mastodon sign-in names the account's server; a Bluesky one its handle.
  server?: string
  handle?: string
  join?: boolean
}

export interface OAuthBeginResponse {
  url: string
}

// MFA types
export interface MfaRequest {
  partial: string
  method?: string
  code?: string
  email_code?: string
  totp_code?: string
  join?: boolean
}

export interface MfaResponse {
  name?: string
  joined?: boolean
  network?: string
  mfa?: boolean
  partial?: string
  remaining?: string[]
}

// Passkey login (unauthenticated)
export interface PasskeyLoginBeginResponse {
  // Using unknown since the exact type from @simplewebauthn/browser has strict requirements
  options: unknown
  ceremony: string
}

export interface PasskeyLoginFinishResponse {
  name?: string
  joined?: boolean
  network?: string
  mfa?: boolean
  partial?: string
  remaining?: string[]
  // Why no code was emailed, where the email factor remains and the server
  // sent none (too_many_codes, unable_to_send, email_disabled,
  // signup_disabled, invalid_email).
  code?: string
}

// Recovery login
export interface RecoveryLoginRequest {
  username: string
  code: string
  join?: boolean
}

export interface RecoveryLoginResponse {
  name?: string
  joined?: boolean
  network?: string
}
