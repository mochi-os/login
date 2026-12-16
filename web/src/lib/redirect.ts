// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { getRouterBasepath, safeRedirectPath } from '@mochi/web'

/** Absolute URL inside this app for full-page navigations. When served at the root (anonymous
 * default app) use the canonical /login/ prefix: a bare '/identity' would
 * derive 'identity' as
 * the app prefix. */
export const appUrl = (path: string): string => {
  const base = getRouterBasepath()
  return (base === '/' ? '/login/' : base) + path
}

/** The second factor page's address for a full-page navigation: where to go
 * once the login completes, and code, the server's reason for emailing no
 * code where the email factor remains and it sent none, as its own sign-in
 * redirect carries it. */
export const further = (redirect?: string, code?: string): string => {
  const query = new URLSearchParams()
  if (code) query.set('code', code)
  if (redirect && redirect !== '/') query.set('redirect', redirect)
  const search = query.toString()
  return appUrl(search ? `codes?${search}` : 'codes')
}

/** Whether a URL may be handed to a full-page navigation. Off-origin is fine —
 * an OAuth provider is the point — but the scheme must be one that navigates.
 * `javascript:` assigned to window.location.href executes, and this app is the
 * one core exempts from the shell sandbox, so that runs in the top window with
 * the session cookie. */
export function navigable(url: string): boolean {
  try {
    // Parsed with no base, so a relative or empty value is refused rather than
    // resolving against our own origin - what this guards is an absolute URL
    // the server handed back, and nothing else belongs here.
    const scheme = new URL(url).protocol
    return scheme === 'https:' || scheme === 'http:'
  } catch {
    return false
  }
}

// The schemes a browser runs or reads locally rather than leaves for, refused
// as core refuses them when a client registers its redirects.
const local = new Set([
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
  'blob:',
  'about:',
  'filesystem:',
])

/** Whether a client's redirect, as core answers it on a sign-in, may be
 * followed: an absolute URL in any scheme a browser leaves for, a native app's
 * own (`tusky://oauth`) included, never one it runs or reads locally. */
export function returnable(url: string): boolean {
  try {
    return !local.has(new URL(url).protocol)
  } catch {
    return false
  }
}

/** A redirect URL as a same-origin path, not an open redirect: the library's
 * rule, which also refuses a path that resolves to `//host`, such as
 * `/.//evil.example`. */
export function safeRedirect(
  url: string | undefined,
  fallback?: string
): string {
  return safeRedirectPath(
    url,
    fallback || import.meta.env.VITE_DEFAULT_APP_URL || '/'
  )
}
