// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { queryOptions } from '@tanstack/react-query'
import { requestHelpers } from '@mochi/web'
import endpoints from '@/api/endpoints'
import {
  type AuthMethodsResponse,
  type AuthUser,
  type MfaRequest,
  type MfaResponse,
  type OAuthBeginRequest,
  type OAuthBeginResponse,
  type OAuthProvider,
  type PasskeyLoginBeginResponse,
  type PasskeyLoginFinishResponse,
  type RecoveryLoginRequest,
  type RecoveryLoginResponse,
  type RequestCodeRequest,
  type RequestCodeResponse,
  type VerifyCodeRequest,
  type VerifyCodeResponse,
} from '@/api/types/auth'

// Login flow
interface BeginLoginRequest {
  email: string
}

export interface BeginLoginResponse {
  // The factors AND-ed at login (empty = any one allowed factor suffices).
  methods: string[]
  // The factors the user may use as a sign-in proof after entering their
  // email — email code, passkey, authenticator — with disabled ones removed.
  allowed?: string[]
  has_passkey?: boolean
  // Offer "Continue with <provider>" in the verification step: OAuth can verify
  // this identified account (usable, and required or nothing-else-required).
  oauth?: boolean
  new?: boolean
}

interface TotpLoginRequest {
  email: string
  code: string
  join?: boolean
}

export interface TotpLoginResponse {
  // No token field: the server sets a session cookie and returns none.
  name?: string
  joined?: boolean
  network?: string
  mfa?: boolean
  partial?: string
  remaining?: string[]
  // Why no code was emailed, where the email factor remains and the server
  // sent none.
  code?: string
}

const beginLogin = (payload: BeginLoginRequest) =>
  requestHelpers.post<BeginLoginResponse>(endpoints.auth.begin, payload)

const totpLogin = (payload: TotpLoginRequest) =>
  requestHelpers.post<TotpLoginResponse>(endpoints.auth.totpLogin, payload)

// Email auth
const requestCode = (payload: RequestCodeRequest) =>
  requestHelpers.post<RequestCodeResponse>(endpoints.auth.code, payload)

const verifyCode = (payload: VerifyCodeRequest) =>
  requestHelpers.post<VerifyCodeResponse>(endpoints.auth.verify, payload)

const getMethods = () =>
  requestHelpers.get<AuthMethodsResponse>(endpoints.auth.methods)

/**
 * The sign-in methods the server offers: public, the same for every visitor,
 * and fixed for the life of the page. The route starts it before it asks who
 * the visitor is, and the page and the sign-in dialog both read this one
 * answer rather than asking again on each mount.
 */
export const methodsQuery = queryOptions({
  queryKey: ['auth', 'methods'],
  queryFn: getMethods,
  staleTime: Infinity,
})

// MFA
const completeMfa = (payload: MfaRequest) =>
  requestHelpers.post<MfaResponse>(endpoints.auth.methods, payload)

// Pending login partial — lets /codes resume after a full-page navigation or
// refresh (the client store has no MFA state then). The server reads its
// login_partial cookie, set by every MFA-continuation flow; partial is "" when
// none is live.
interface PartialResponse {
  partial: string
  remaining: string[]
}

const getPartial = () =>
  requestHelpers.get<PartialResponse>(endpoints.auth.partial)

// Passkey login (unauthenticated)
const passkeyLoginBegin = () =>
  requestHelpers.post<PasskeyLoginBeginResponse>(
    endpoints.auth.passkey.loginBegin,
    {}
  )

const passkeyLoginFinish = (
  ceremony: string,
  credential: unknown,
  extra: { join?: boolean } = {}
) =>
  requestHelpers.post<PasskeyLoginFinishResponse>(
    endpoints.auth.passkey.loginFinish,
    { ceremony, ...(credential as object), ...extra }
  )

// Recovery login
const recoveryLogin = (payload: RecoveryLoginRequest) =>
  requestHelpers.post<RecoveryLoginResponse>(
    endpoints.auth.recovery.login,
    payload
  )

// OAuth login / linking
const oauthBegin = (provider: OAuthProvider, payload: OAuthBeginRequest = {}) =>
  requestHelpers.post<OAuthBeginResponse>(
    endpoints.auth.oauth.begin(provider),
    payload
  )

export const authApi = {
  // Login flow
  beginLogin,
  totpLogin,
  // Email auth
  requestCode,
  verifyCode,
  getMethods,
  // MFA
  completeMfa,
  getPartial,
  // Passkey login
  passkeyLoginBegin,
  passkeyLoginFinish,
  // Recovery login
  recoveryLogin,
  // OAuth
  oauthBegin,
}

export type {
  AuthUser,
  MfaRequest,
  MfaResponse,
  RequestCodeResponse,
  VerifyCodeResponse,
}
